-- Lo que usa la vista del CRM. Leer: funciones que corren con la sesión de quien pregunta (manda RLS).
-- Escribir: funciones que primero comprueban que la persona es miembro de la cuenta.
-- Van en `public` para no tener que exponer el esquema `crm` en la API.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- ---------- reloj: despierta a las Edge Functions ----------
-- Necesita dos valores en Vault: project_url e interno_secreto. Sin ellos no hace nada.
create function privado.secreto_interno() returns text
language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'interno_secreto'
$$;

create function privado.despertar(p_funcion text, p_cuerpo jsonb default '{}'::jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_url text; v_secreto text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
  v_secreto := privado.secreto_interno();
  if v_url is null or v_secreto is null then return; end if;
  perform net.http_post(
    url := v_url || '/functions/v1/crm/' || p_funcion,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-interno', v_secreto),
    body := p_cuerpo, timeout_milliseconds := 120000);
exception when others then
  raise warning 'crm: no se pudo despertar %: %', p_funcion, sqlerrm;
end $$;

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'interno_secreto') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'interno_secreto',
                                'Con esto la base se identifica ante las Edge Functions del CRM');
  end if;
end $$;

select cron.schedule('crm-tareas', '* * * * *', $$select privado.despertar('tareas')$$);
select cron.schedule('crm-figma', '*/30 * * * *', $$select privado.despertar('figma-sync')$$);

-- ---------- ayudas ----------
create function privado.exigir_miembro(p_cuenta uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_cuenta is null or not privado.es_miembro(p_cuenta) then
    raise exception 'sin permiso' using errcode = '42501';
  end if;
end $$;

-- ---------- leer ----------
create function public.crm_inicio() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('cuentas', coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'slug', c.slug, 'nombre', c.nombre, 'principal', c.principal, 'config', c.config,
    'rol', m.rol) order by c.principal desc, c.nombre), '[]'::jsonb))
  from crm.cuentas c join crm.cuenta_miembros m on m.cuenta_id = c.id and m.user_id = (select auth.uid())
$$;

create function public.crm_tablero(p_cuenta uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'oportunidades', coalesce((select jsonb_agg(jsonb_build_object(
        'id', o.id, 'titulo', o.titulo, 'etapa', o.etapa, 'etapa_desde', o.etapa_desde, 'creada_en', o.creada_en,
        'propuesta', o.propuesta_slug, 'monto', o.monto,
        'contacto', (select jsonb_build_object('id', k.id, 'nombre', k.nombre)
                     from crm.oportunidad_contactos oc join crm.contactos k on k.id = oc.contacto_id
                     where oc.oportunidad_id = o.id order by oc.principal desc limit 1),
        'ultima', (select jsonb_build_object('titulo', a.titulo, 'fecha', a.ocurrio_en)
                   from crm.actividades a where a.oportunidad_id = o.id order by a.ocurrio_en desc, a.id limit 1))
        order by o.etapa_desde desc)
      from crm.oportunidades o where o.cuenta_id = p_cuenta), '[]'::jsonb),
    'pendientes', (select count(*) from crm.aprobaciones a where a.cuenta_id = p_cuenta and a.estado = 'pendiente'),
    'por_atender', (select count(*) from crm.conversaciones v where v.cuenta_id = p_cuenta and v.estado = 'espera_persona'))
$$;

create function privado.crm_linea(p_filtro text, p_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id, 'tipo', a.tipo, 'origen', a.origen, 'titulo', a.titulo, 'detalle', a.detalle, 'fecha', a.ocurrio_en,
    'contacto', a.contacto_id, 'oportunidad', a.oportunidad_id, 'conversacion', a.conversacion_id)
    order by a.ocurrio_en desc, a.id), '[]'::jsonb)
  from (select * from crm.actividades x
        where (p_filtro = 'contacto' and x.contacto_id = p_id) or (p_filtro = 'oportunidad' and x.oportunidad_id = p_id)
        order by x.ocurrio_en desc limit 300) a
$$;
grant execute on function privado.crm_linea(text, uuid) to authenticated;

create function public.crm_oportunidad(p_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'oportunidad', jsonb_build_object('id', o.id, 'cuenta', o.cuenta_id, 'titulo', o.titulo, 'etapa', o.etapa,
      'etapa_desde', o.etapa_desde, 'creada_en', o.creada_en, 'cerrada_en', o.cerrada_en,
      'propuesta', o.propuesta_slug, 'monto', o.monto, 'moneda', o.moneda),
    'contactos', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'nombre', k.nombre, 'principal', oc.principal)
                                            order by oc.principal desc, k.nombre)
                           from crm.oportunidad_contactos oc join crm.contactos k on k.id = oc.contacto_id
                           where oc.oportunidad_id = o.id), '[]'::jsonb),
    'actividades', privado.crm_linea('oportunidad', o.id))
  from crm.oportunidades o where o.id = p_id
$$;

create function public.crm_contactos(p_cuenta uuid, p_buscar text default null) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(f order by f->>'ultima' desc nulls last, f->>'nombre'), '[]'::jsonb)
  from (select jsonb_build_object('id', k.id, 'nombre', k.nombre, 'baja', k.baja_en is not null,
          'canales', (select coalesce(jsonb_agg(distinct i.canal), '[]'::jsonb) from crm.identidades i where i.contacto_id = k.id),
          'ultima', (select max(a.ocurrio_en) from crm.actividades a where a.contacto_id = k.id)) f
        from crm.contactos k
        where k.cuenta_id = p_cuenta
          and (nullif(btrim(p_buscar), '') is null
               or k.nombre ilike '%' || btrim(p_buscar) || '%'
               or exists (select 1 from crm.identidades i where i.contacto_id = k.id
                          and (i.valor ilike '%' || btrim(p_buscar) || '%' or i.nombre_visible ilike '%' || btrim(p_buscar) || '%')))
        limit 500) t
$$;

create function public.crm_contacto(p_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'contacto', jsonb_build_object('id', k.id, 'cuenta', k.cuenta_id, 'nombre', k.nombre, 'notas', k.notas,
                                   'baja_en', k.baja_en, 'creado_en', k.creado_en),
    'identidades', coalesce((select jsonb_agg(jsonb_build_object('canal', i.canal, 'valor', i.valor, 'nombre', i.nombre_visible)
                                              order by i.canal) from crm.identidades i where i.contacto_id = k.id), '[]'::jsonb),
    'oportunidades', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'titulo', o.titulo, 'etapa', o.etapa,
                                                                   'propuesta', o.propuesta_slug) order by o.creada_en desc)
                               from crm.oportunidad_contactos oc join crm.oportunidades o on o.id = oc.oportunidad_id
                               where oc.contacto_id = k.id), '[]'::jsonb),
    'conversaciones', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'canal', v.canal, 'tipo', v.tipo,
                                                                    'estado', v.estado, 'fecha', v.ultimo_mensaje_en)
                                                 order by v.ultimo_mensaje_en desc nulls last)
                                from crm.conversaciones v where v.contacto_id = k.id), '[]'::jsonb),
    'actividades', privado.crm_linea('contacto', k.id))
  from crm.contactos k where k.id = p_id
$$;

create function public.crm_bandeja(p_cuenta uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', v.id, 'canal', v.canal, 'tipo', v.tipo, 'estado', v.estado, 'fecha', v.ultimo_mensaje_en,
    'ventana_hasta', v.ultimo_entrante_en + interval '24 hours',
    'contacto', jsonb_build_object('id', k.id, 'nombre', k.nombre, 'baja', k.baja_en is not null),
    'ultimo', (select jsonb_build_object('texto', left(m.texto, 160), 'direccion', m.direccion, 'estado', m.estado)
               from crm.mensajes m where m.conversacion_id = v.id and m.estado <> 'descartado'
               order by m.creado_en desc limit 1),
    'pendientes', (select count(*) from crm.aprobaciones a join crm.mensajes m on m.id = a.mensaje_id
                   where m.conversacion_id = v.id and a.estado = 'pendiente'))
    order by v.ultimo_mensaje_en desc nulls last), '[]'::jsonb)
  from (select * from crm.conversaciones where cuenta_id = p_cuenta order by ultimo_mensaje_en desc nulls last limit 200) v
  join crm.contactos k on k.id = v.contacto_id
$$;

create function public.crm_conversacion(p_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'conversacion', jsonb_build_object('id', v.id, 'cuenta', v.cuenta_id, 'canal', v.canal, 'tipo', v.tipo,
      'estado', v.estado, 'ficha', v.ficha_clave, 'seguimientos', v.seguimientos,
      'ventana_hasta', v.ultimo_entrante_en + interval '24 hours',
      'ventana_abierta', coalesce(v.ultimo_entrante_en + interval '24 hours' > now(), false)),
    'contacto', jsonb_build_object('id', k.id, 'nombre', k.nombre, 'baja', k.baja_en is not null),
    'mensajes', coalesce((select jsonb_agg(jsonb_build_object(
        'id', m.id, 'direccion', m.direccion, 'autor', m.autor, 'texto', m.texto, 'adjuntos', m.adjuntos,
        'estado', m.estado, 'error', m.error, 'fecha', m.creado_en, 'enviado_en', m.enviado_en,
        'aprobacion', (select jsonb_build_object('id', a.id, 'motivo', a.motivo, 'vence_en', a.vence_en)
                       from crm.aprobaciones a where a.mensaje_id = m.id and a.estado = 'pendiente'))
        order by m.creado_en, m.id)
      from crm.mensajes m where m.conversacion_id = v.id), '[]'::jsonb))
  from crm.conversaciones v join crm.contactos k on k.id = v.contacto_id where v.id = p_id
$$;

create function public.crm_aprobaciones(p_cuenta uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id, 'tipo', a.tipo, 'resumen', a.resumen, 'motivo', a.motivo, 'vence_en', a.vence_en, 'creada_en', a.creada_en,
    'mensaje', (select jsonb_build_object('id', m.id, 'texto', m.texto, 'conversacion', m.conversacion_id,
                  'canal', v.canal, 'contacto', k.nombre,
                  'pregunta', (select e.texto from crm.mensajes e where e.conversacion_id = v.id and e.direccion = 'entrante'
                               order by e.creado_en desc limit 1))
                from crm.mensajes m join crm.conversaciones v on v.id = m.conversacion_id
                join crm.contactos k on k.id = v.contacto_id where m.id = a.mensaje_id),
    'pieza', (select jsonb_build_object('id', p.id, 'nombre', p.nombre, 'fecha', p.fecha, 'redes', p.redes,
                'tema', p.tema, 'ruta', p.ruta, 'texto', coalesce(p.texto, p.texto_propuesto), 'aviso', p.aviso)
              from crm.piezas p where p.id = a.pieza_id))
    order by a.vence_en nulls last, a.creada_en), '[]'::jsonb)
  from crm.aprobaciones a where a.cuenta_id = p_cuenta and a.estado = 'pendiente'
$$;

create function public.crm_piezas(p_cuenta uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'nombre', p.nombre, 'fecha', p.fecha, 'redes', p.redes, 'tema', p.tema, 'ruta', p.ruta,
    'estado', p.estado, 'texto', coalesce(p.texto, p.texto_propuesto), 'aviso', p.aviso, 'sincronizada_en', p.sincronizada_en,
    'aprobacion', (select a.id from crm.aprobaciones a where a.pieza_id = p.id and a.estado = 'pendiente' limit 1),
    'publicaciones', coalesce((select jsonb_agg(jsonb_build_object('red', u.red, 'estado', u.estado, 'enlace', u.enlace,
                                 'error', u.error, 'programada_para', u.programada_para, 'publicada_en', u.publicada_en) order by u.red)
                               from crm.publicaciones u where u.pieza_id = p.id), '[]'::jsonb))
    order by p.fecha desc nulls last, p.creada_en desc), '[]'::jsonb)
  from (select * from crm.piezas where cuenta_id = p_cuenta order by fecha desc nulls last, creada_en desc limit 200) p
$$;

create function public.crm_canales(p_cuenta uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'tipo', c.tipo, 'id_externo', c.id_externo, 'nombre', c.nombre,
    'estado', c.estado, 'expira_en', c.expira_en, 'config', c.config, 'error', c.ultimo_error, 'conectado_en', c.conectado_en)
    order by c.tipo, c.nombre), '[]'::jsonb)
  from crm.canales c where c.cuenta_id = p_cuenta
$$;

create function public.crm_fichas(p_cuenta uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(f) - 'cuenta_id' order by f.nombre), '[]'::jsonb)
  from crm.fichas f where f.cuenta_id = p_cuenta
$$;

-- ---------- escribir ----------
create function public.crm_mover_etapa(p_oportunidad uuid, p_etapa text) returns void
language plpgsql security definer set search_path = '' as $$
declare o crm.oportunidades;
begin
  select * into o from crm.oportunidades where id = p_oportunidad;
  perform privado.exigir_miembro(o.cuenta_id);
  if o.etapa = p_etapa then return; end if;
  update crm.oportunidades set etapa = p_etapa, etapa_desde = now(),
    cerrada_en = case when p_etapa in ('ganada', 'perdida') then now() end where id = o.id;
  insert into crm.actividades (cuenta_id, tipo, origen, titulo, detalle, oportunidad_id)
  values (o.cuenta_id, 'etapa', 'manual', 'Etapa: ' || replace(o.etapa, '_', ' ') || ' → ' || replace(p_etapa, '_', ' '),
          jsonb_build_object('de', o.etapa, 'a', p_etapa), o.id);
end $$;

-- Reabre una propuesta ya respondida: borra la respuesta para que el cliente pueda volver a contestar.
create function public.crm_reabrir(p_oportunidad uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare o crm.oportunidades;
begin
  select * into o from crm.oportunidades where id = p_oportunidad;
  perform privado.exigir_miembro(o.cuenta_id);
  delete from public.propuesta_eventos where slug = o.propuesta_slug and tipo in ('aceptada', 'rechazada');
  update crm.oportunidades set etapa = 'en_conversacion', etapa_desde = now(), cerrada_en = null where id = o.id;
  insert into crm.actividades (cuenta_id, tipo, origen, titulo, oportunidad_id)
  values (o.cuenta_id, 'reabierta', 'manual', 'Propuesta reabierta', o.id);
end $$;

create function public.crm_nota(p_contacto uuid, p_texto text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_cuenta uuid;
begin
  select cuenta_id into v_cuenta from crm.contactos where id = p_contacto;
  perform privado.exigir_miembro(v_cuenta);
  if btrim(coalesce(p_texto, '')) = '' then return; end if;
  insert into crm.actividades (cuenta_id, tipo, origen, titulo, detalle, contacto_id)
  values (v_cuenta, 'nota', 'manual', 'Nota', jsonb_build_object('texto', left(btrim(p_texto), 4000)), p_contacto);
end $$;

-- Aprueba o rechaza. Aprobar una respuesta la pone en la fila de salida; aprobar una pieza la programa.
create function public.crm_decidir(p_aprobacion uuid, p_aprobar boolean, p_texto text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a crm.aprobaciones; p crm.piezas; v_texto text := nullif(btrim(coalesce(p_texto, '')), '');
        v_hora text; v_cuando timestamptz; v_red text; v_baja boolean;
begin
  select * into a from crm.aprobaciones where id = p_aprobacion for update;
  perform privado.exigir_miembro(a.cuenta_id);
  if a.estado <> 'pendiente' then return jsonb_build_object('error', 'ya_decidida', 'estado', a.estado); end if;

  if a.tipo = 'respuesta' then
    select k.baja_en is not null into v_baja
    from crm.mensajes m join crm.conversaciones v on v.id = m.conversacion_id
    join crm.contactos k on k.id = v.contacto_id where m.id = a.mensaje_id;
    if p_aprobar and (v_baja or (a.vence_en is not null and a.vence_en <= now())) then
      update crm.aprobaciones set estado = 'vencida', motivo = case when v_baja then 'la persona pidió BAJA' else 'se cerró la ventana de 24 horas' end where id = a.id;
      update crm.mensajes set estado = 'descartado', error = 'no se envió: ' || case when v_baja then 'BAJA' else 'fuera de la ventana de 24 horas' end where id = a.mensaje_id;
      return jsonb_build_object('error', case when v_baja then 'baja' else 'vencida' end);
    end if;
    if p_aprobar then
      update crm.mensajes set estado = 'por_enviar',
        autor = case when v_texto is not null and v_texto <> texto then 'persona' else autor end,
        texto = coalesce(v_texto, texto) where id = a.mensaje_id;
    else
      update crm.mensajes set estado = 'descartado' where id = a.mensaje_id;
    end if;
  else
    select * into p from crm.piezas where id = a.pieza_id for update;
    if p_aprobar then
      v_texto := coalesce(v_texto, p.texto, p.texto_propuesto, '');
      select coalesce(config->>'hora_publicacion', '10:00') into v_hora from crm.cuentas where id = a.cuenta_id;
      v_cuando := greatest(now(), coalesce((p.fecha::text || ' ' || v_hora)::timestamp at time zone 'America/Mazatlan', now()));
      update crm.piezas set estado = 'aprobada', texto = v_texto where id = p.id;
      foreach v_red in array p.redes loop
        insert into crm.publicaciones (cuenta_id, pieza_id, canal_id, red, texto, programada_para, aprobacion_id)
        values (a.cuenta_id, p.id,
                (select id from crm.canales where cuenta_id = a.cuenta_id and tipo = v_red and estado = 'activo' order by conectado_en limit 1),
                v_red, v_texto, v_cuando, a.id)
        on conflict (pieza_id, red) do update
          set texto = excluded.texto, programada_para = excluded.programada_para, aprobacion_id = excluded.aprobacion_id,
              canal_id = excluded.canal_id, estado = 'programada', error = null, intentos = 0
          where crm.publicaciones.estado <> 'publicada';
      end loop;
    else
      update crm.piezas set estado = 'descartada' where id = p.id;
    end if;
  end if;

  update crm.aprobaciones set estado = case when p_aprobar then 'aprobada' else 'rechazada' end,
    decidida_por = (select auth.uid()), decidida_en = now() where id = a.id;
  if p_aprobar then perform privado.despertar('tareas'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- Respuesta escrita por una persona del equipo. Sale por la misma fila; la ventana se revisa al enviar.
create function public.crm_responder(p_conversacion uuid, p_texto text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v crm.conversaciones; v_baja boolean; v_ultimo text;
begin
  select * into v from crm.conversaciones where id = p_conversacion;
  perform privado.exigir_miembro(v.cuenta_id);
  if btrim(coalesce(p_texto, '')) = '' then return jsonb_build_object('error', 'texto'); end if;
  select baja_en is not null into v_baja from crm.contactos where id = v.contacto_id;
  if v_baja then return jsonb_build_object('error', 'baja'); end if;
  if v.ultimo_entrante_en is null or v.ultimo_entrante_en + interval '24 hours' <= now() then
    return jsonb_build_object('error', 'vencida');
  end if;
  select id_externo into v_ultimo from crm.mensajes
  where conversacion_id = v.id and direccion = 'entrante' order by creado_en desc limit 1;
  insert into crm.mensajes (cuenta_id, conversacion_id, direccion, autor, texto, estado, responde_a)
  values (v.cuenta_id, v.id, 'saliente', 'persona', left(btrim(p_texto), 1000), 'por_enviar', v_ultimo);
  update crm.conversaciones set estado = 'abierta' where id = v.id;
  perform privado.despertar('tareas');
  return jsonb_build_object('ok', true);
end $$;

create function public.crm_estado_conversacion(p_conversacion uuid, p_estado text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_cuenta uuid;
begin
  select cuenta_id into v_cuenta from crm.conversaciones where id = p_conversacion;
  perform privado.exigir_miembro(v_cuenta);
  update crm.conversaciones set estado = p_estado,
    siguiente_seguimiento_en = case when p_estado = 'abierta' then siguiente_seguimiento_en end
  where id = p_conversacion;
end $$;

create function public.crm_guardar_ficha(p_cuenta uuid, p_ficha jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform privado.exigir_miembro(p_cuenta);
  insert into crm.fichas (cuenta_id, clave, nombre, activa, segura, descripcion, hechos, precios, palabras, liga)
  values (p_cuenta, p_ficha->>'clave', p_ficha->>'nombre', coalesce((p_ficha->>'activa')::boolean, true),
          coalesce((p_ficha->>'segura')::boolean, false), coalesce(p_ficha->>'descripcion', ''),
          coalesce(p_ficha->'hechos', '[]'::jsonb), coalesce(p_ficha->'precios', '{}'::jsonb),
          coalesce((select array_agg(lower(x)) from jsonb_array_elements_text(p_ficha->'palabras') x), '{}'),
          nullif(p_ficha->>'liga', ''))
  on conflict (cuenta_id, clave) do update
    set nombre = excluded.nombre, activa = excluded.activa, segura = excluded.segura, descripcion = excluded.descripcion,
        hechos = excluded.hechos, precios = excluded.precios, palabras = excluded.palabras, liga = excluded.liga,
        actualizada_en = now()
  returning id into v_id;
  return v_id;
end $$;

create function public.crm_borrar_ficha(p_ficha uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_cuenta uuid;
begin
  select cuenta_id into v_cuenta from crm.fichas where id = p_ficha;
  perform privado.exigir_miembro(v_cuenta);
  delete from crm.fichas where id = p_ficha;
end $$;

-- Ajustes de la cuenta. Solo estas llaves; lo demás se ignora.
create function public.crm_ajustes(p_cuenta uuid, p_config jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  perform privado.exigir_miembro(p_cuenta);
  update crm.cuentas set config = config || (
    select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) from jsonb_each(p_config)
    where key in ('respuestas_automaticas', 'respondedor_activo', 'hora_publicacion', 'seguimiento_horas', 'presentacion'))
  where id = p_cuenta returning config into v;
  return v;
end $$;

-- Figma: el token entra aquí y va directo a Vault. No hay forma de leerlo de regreso desde la vista.
create function public.crm_conectar_figma(p_cuenta uuid, p_archivo text, p_token text,
                                          p_pagina text default 'Publicar', p_seccion text default 'Listo') returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_archivo text := coalesce(substring(p_archivo from 'figma\.com/(?:design|file)/([A-Za-z0-9]+)'), btrim(p_archivo));
begin
  perform privado.exigir_miembro(p_cuenta);
  if v_archivo !~ '^[A-Za-z0-9]{10,40}$' then raise exception 'liga de Figma no reconocida'; end if;
  insert into crm.canales (cuenta_id, tipo, id_externo, nombre, config, conectado_por)
  values (p_cuenta, 'figma', v_archivo, 'Figma', jsonb_build_object('pagina', p_pagina, 'seccion', p_seccion), (select auth.uid()))
  on conflict (tipo, id_externo) do update
    set config = excluded.config, estado = 'activo', ultimo_error = null, conectado_en = now()
    where crm.canales.cuenta_id = p_cuenta
  returning id into v_id;
  if v_id is null then raise exception 'ese archivo ya está conectado a otra cuenta'; end if;
  if nullif(btrim(coalesce(p_token, '')), '') is not null then
    perform privado.guardar_acceso(v_id, btrim(p_token));
  end if;
  perform privado.despertar('figma-sync', jsonb_build_object('cuenta', p_cuenta));
  return v_id;
end $$;

create function public.crm_sincronizar_figma(p_cuenta uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exigir_miembro(p_cuenta);
  perform privado.despertar('figma-sync', jsonb_build_object('cuenta', p_cuenta));
end $$;

create function public.crm_desconectar(p_canal uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_cuenta uuid;
begin
  select cuenta_id into v_cuenta from crm.canales where id = p_canal;
  perform privado.exigir_miembro(v_cuenta);
  perform privado.borrar_acceso(p_canal);
end $$;

-- Reintenta una publicación que falló. La aprobación original sigue valiendo.
create function public.crm_reintentar_publicacion(p_pieza uuid, p_red text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_cuenta uuid;
begin
  select cuenta_id into v_cuenta from crm.piezas where id = p_pieza;
  perform privado.exigir_miembro(v_cuenta);
  update crm.publicaciones set estado = 'programada', error = null, intentos = 0, programada_para = now()
  where pieza_id = p_pieza and red = p_red and estado = 'error';
  perform privado.despertar('tareas');
end $$;

-- ---------- permisos ----------
revoke all on all functions in schema privado from public, anon;
grant execute on function privado.estado(text), privado.es_miembro(uuid), privado.crm_linea(text, uuid) to authenticated;
grant execute on all functions in schema privado to service_role;
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as firma from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname like 'crm\_%' loop
    execute format('revoke all on function %s from public, anon', f.firma);
    execute format('grant execute on function %s to authenticated, service_role', f.firma);
  end loop;
end $$;
