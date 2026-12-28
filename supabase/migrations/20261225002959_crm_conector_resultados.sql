-- Conector de Claude (MCP) y resultados de lo publicado.
-- Solo agrega tablas y funciones nuevas; no cambia datos ni políticas de lo que ya existe.

-- ---------- accesos del conector ----------
-- La llave nunca se guarda: solo su huella. Sin políticas: nadie la lee con la llave pública.
create table crm.accesos_mcp (
  id              uuid primary key default gen_random_uuid(),
  cuenta_id       uuid not null references crm.cuentas(id) on delete cascade,
  user_id         uuid not null references auth.users(id) on delete cascade,
  nombre          text not null,
  huella          text not null unique,
  puede_programar boolean not null default false,  -- sin esto, Claude solo propone y tú apruebas en el portal
  creado_en       timestamptz not null default now(),
  usado_en        timestamptz,
  revocado_en     timestamptz
);
alter table crm.accesos_mcp enable row level security;

-- ---------- métricas ----------
create table crm.metricas (
  publicacion_id uuid primary key references crm.publicaciones(id) on delete cascade,
  cuenta_id      uuid not null references crm.cuentas(id) on delete cascade,
  alcance        integer,
  vistas         integer,
  me_gusta       integer,
  comentarios    integer,
  compartidos    integer,
  guardados      integer,
  completo       boolean not null default false,  -- falso: Meta no entregó alcance (falta permiso o aún no hay datos)
  aviso          text,
  tomada_en      timestamptz not null default now()
);
create table crm.metricas_canal (
  canal_id   uuid not null references crm.canales(id) on delete cascade,
  cuenta_id  uuid not null references crm.cuentas(id) on delete cascade,
  dia        date not null,
  seguidores integer not null,
  primary key (canal_id, dia)
);
alter table crm.metricas enable row level security;
alter table crm.metricas_canal enable row level security;

select cron.schedule('crm-metricas', '17 */6 * * *', $$select privado.despertar('metricas')$$);

-- ---------- llaves ----------
create function public.crm_mcp_crear(p_cuenta uuid, p_nombre text, p_programar boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_llave text := 'swm_' || encode(extensions.gen_random_bytes(24), 'hex'); v_id uuid;
begin
  perform privado.exigir_miembro(p_cuenta);
  insert into crm.accesos_mcp (cuenta_id, user_id, nombre, huella, puede_programar)
  values (p_cuenta, (select auth.uid()), coalesce(nullif(btrim(p_nombre), ''), 'Claude'),
          encode(sha256(convert_to(v_llave, 'utf8')), 'hex'), coalesce(p_programar, false))
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'llave', v_llave);  -- única vez que se ve
end $$;

create function public.crm_mcp_lista(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform privado.exigir_miembro(p_cuenta);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre, 'puede_programar', puede_programar,
            'creado_en', creado_en, 'usado_en', usado_en) order by creado_en desc), '[]'::jsonb)
          from crm.accesos_mcp where cuenta_id = p_cuenta and revocado_en is null);
end $$;

create function public.crm_mcp_revocar(p_acceso uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_cuenta uuid;
begin
  select cuenta_id into v_cuenta from crm.accesos_mcp where id = p_acceso;
  perform privado.exigir_miembro(v_cuenta);
  update crm.accesos_mcp set revocado_en = now() where id = p_acceso and revocado_en is null;
end $$;

-- Lo que usa la Edge Function. Vale mientras la llave no esté revocada y su dueño siga en la cuenta.
create function privado.mcp_acceso(p_llave text) returns jsonb
language sql security definer set search_path = '' as $$
  update crm.accesos_mcp a set usado_en = now()
  where a.huella = encode(sha256(convert_to(p_llave, 'utf8')), 'hex') and a.revocado_en is null
    and exists (select 1 from crm.cuenta_miembros m where m.cuenta_id = a.cuenta_id and m.user_id = a.user_id)
  returning jsonb_build_object('id', a.id, 'cuenta', a.cuenta_id, 'usuario', a.user_id, 'puede_programar', a.puede_programar)
$$;

create function privado.mcp_piezas(p_cuenta uuid, p_estado text default null, p_desde date default null, p_hasta date default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'pieza', p.id, 'nombre', p.nombre, 'tema', p.tema, 'fecha', p.fecha, 'redes', p.redes, 'estado', p.estado,
    'tiene_imagen', p.ruta is not null, 'texto', coalesce(p.texto, p.texto_propuesto), 'aviso', p.aviso,
    'publicaciones', coalesce((select jsonb_agg(jsonb_build_object('red', u.red, 'estado', u.estado,
        'sale_el', to_char(u.programada_para at time zone 'America/Mazatlan', 'YYYY-MM-DD HH24:MI'), 'enlace', u.enlace, 'error', u.error) order by u.red)
      from crm.publicaciones u where u.pieza_id = p.id), '[]'::jsonb)) order by p.fecha nulls last, p.creada_en), '[]'::jsonb)
  from (select * from crm.piezas where cuenta_id = p_cuenta and estado <> 'descartada'
          and (p_estado is null or estado = p_estado)
          and (p_desde is null or fecha >= p_desde) and (p_hasta is null or fecha <= p_hasta)
        order by fecha nulls last, creada_en limit 200) p
$$;

-- Guarda el texto y deja la pieza esperando tu aprobación en el portal. Nunca programa.
create function privado.mcp_proponer(p_acceso uuid, p_pieza uuid, p_texto text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a crm.accesos_mcp; p crm.piezas; v_texto text := nullif(btrim(coalesce(p_texto, '')), '');
begin
  select * into a from crm.accesos_mcp where id = p_acceso and revocado_en is null;
  select * into p from crm.piezas where id = p_pieza and cuenta_id = a.cuenta_id for update;
  if p.id is null then return jsonb_build_object('error', 'no_existe'); end if;
  if v_texto is null then return jsonb_build_object('error', 'falta_texto'); end if;
  if p.ruta is null or p.estado in ('nueva', 'descartada') then return jsonb_build_object('error', 'sin_imagen', 'detalle', p.aviso); end if;
  if p.estado in ('aprobada', 'publicada') then return jsonb_build_object('error', 'ya_' || p.estado); end if;
  update crm.piezas set texto_propuesto = v_texto, texto = null, estado = 'por_aprobar' where id = p.id;
  if not exists (select 1 from crm.aprobaciones where pieza_id = p.id and estado = 'pendiente') then
    insert into crm.aprobaciones (cuenta_id, tipo, pieza_id, resumen, motivo)
    values (a.cuenta_id, 'publicacion', p.id, 'Publicar: ' || coalesce(p.tema, p.nombre), 'texto propuesto desde Claude');
  end if;
  return jsonb_build_object('ok', true, 'estado', 'por_aprobar');
end $$;

-- Programa con texto y fecha. Solo con una llave que lo permita: esa llave es tu aprobación, y queda registrada a tu nombre.
create function privado.mcp_programar(p_acceso uuid, p_pieza uuid, p_texto text, p_cuando timestamptz, p_redes text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a crm.accesos_mcp; p crm.piezas; v_texto text; v_hora text; v_cuando timestamptz; v_redes text[]; v_red text; v_apr uuid;
begin
  select * into a from crm.accesos_mcp where id = p_acceso and revocado_en is null;
  if a.id is null or not a.puede_programar then return jsonb_build_object('error', 'sin_permiso'); end if;
  select * into p from crm.piezas where id = p_pieza and cuenta_id = a.cuenta_id for update;
  if p.id is null then return jsonb_build_object('error', 'no_existe'); end if;
  if p.ruta is null or p.estado in ('nueva', 'descartada') then return jsonb_build_object('error', 'sin_imagen', 'detalle', p.aviso); end if;
  if p.estado = 'publicada' then return jsonb_build_object('error', 'ya_publicada'); end if;

  v_texto := coalesce(nullif(btrim(coalesce(p_texto, '')), ''), p.texto, p.texto_propuesto);
  if v_texto is null then return jsonb_build_object('error', 'falta_texto'); end if;
  v_redes := coalesce(p_redes, p.redes);
  if cardinality(v_redes) = 0 or not (v_redes <@ array['instagram', 'facebook']) then return jsonb_build_object('error', 'redes'); end if;
  select coalesce(config->>'hora_publicacion', '10:00') into v_hora from crm.cuentas where id = a.cuenta_id;
  v_cuando := coalesce(p_cuando, (p.fecha::text || ' ' || v_hora)::timestamp at time zone 'America/Mazatlan');
  if v_cuando is null then return jsonb_build_object('error', 'falta_fecha'); end if;
  -- Nunca sale al instante: siempre queda tiempo para verla y cancelarla en el portal.
  if v_cuando < now() + interval '10 minutes' then return jsonb_build_object('error', 'fecha_pasada'); end if;

  update crm.aprobaciones set estado = 'aprobada', decidida_por = a.user_id, decidida_en = now(), motivo = 'aprobada desde Claude'
  where id = (select id from crm.aprobaciones where pieza_id = p.id and estado = 'pendiente' order by creada_en desc limit 1) returning id into v_apr;
  if v_apr is null then
    insert into crm.aprobaciones (cuenta_id, tipo, pieza_id, resumen, motivo, estado, decidida_por, decidida_en)
    values (a.cuenta_id, 'publicacion', p.id, 'Publicar: ' || coalesce(p.tema, p.nombre), 'aprobada desde Claude', 'aprobada', a.user_id, now())
    returning id into v_apr;
  end if;
  update crm.piezas set estado = 'aprobada', texto = v_texto where id = p.id;
  delete from crm.publicaciones where pieza_id = p.id and red <> all(v_redes) and estado in ('programada', 'error');
  foreach v_red in array v_redes loop
    insert into crm.publicaciones (cuenta_id, pieza_id, canal_id, red, texto, programada_para, aprobacion_id)
    values (a.cuenta_id, p.id,
            (select id from crm.canales where cuenta_id = a.cuenta_id and tipo = v_red and estado = 'activo' order by conectado_en limit 1),
            v_red, v_texto, v_cuando, v_apr)
    on conflict (pieza_id, red) do update
      set texto = excluded.texto, programada_para = excluded.programada_para, aprobacion_id = excluded.aprobacion_id,
          canal_id = excluded.canal_id, estado = 'programada', error = null, intentos = 0
      where crm.publicaciones.estado not in ('publicada', 'publicando');
  end loop;
  insert into crm.actividades (cuenta_id, tipo, origen, titulo, detalle)
  values (a.cuenta_id, 'publicacion', 'manual', 'Programado desde Claude: ' || coalesce(p.tema, p.nombre),
          jsonb_build_object('pieza', p.id, 'acceso', a.nombre, 'redes', v_redes, 'para', v_cuando));
  return jsonb_build_object('ok', true, 'redes', v_redes, 'sale_el', to_char(v_cuando at time zone 'America/Mazatlan', 'YYYY-MM-DD HH24:MI'),
    'sin_canal', (select coalesce(jsonb_agg(r), '[]'::jsonb) from unnest(v_redes) r
                  where not exists (select 1 from crm.canales c where c.cuenta_id = a.cuenta_id and c.tipo = r and c.estado = 'activo')));
end $$;

-- ---------- resultados ----------
create function privado.resultados(p_cuenta uuid, p_dias integer default 30) returns jsonb
language sql stable security definer set search_path = '' as $$
  with par as (select greatest(7, least(coalesce(p_dias, 30), 365)) as d),
  pub as (
    select u.id, u.red, u.publicada_en, u.enlace, coalesce(p.tema, p.nombre) as tema, m.alcance, m.vistas, m.me_gusta, m.comentarios,
           m.compartidos, m.guardados, m.completo, m.tomada_en,
           coalesce(m.me_gusta, 0) + coalesce(m.comentarios, 0) + coalesce(m.compartidos, 0) + coalesce(m.guardados, 0) as interacciones,
           u.publicada_en >= now() - make_interval(days => (select d from par)) as actual
    from crm.publicaciones u join crm.piezas p on p.id = u.pieza_id left join crm.metricas m on m.publicacion_id = u.id
    where u.cuenta_id = p_cuenta and u.estado = 'publicada' and u.publicada_en >= now() - make_interval(days => 2 * (select d from par))),
  tot as (
    select actual, count(*)::int publicadas, coalesce(sum(alcance), 0)::int alcance, coalesce(sum(vistas), 0)::int vistas,
           coalesce(sum(interacciones), 0)::int interacciones, count(tomada_en)::int con_datos, count(*) filter (where completo)::int con_alcance,
           coalesce(sum(interacciones) filter (where alcance > 0), 0)::int inter_alc
    from pub group by actual),
  uno as (select jsonb_build_object('publicadas', publicadas, 'alcance', alcance, 'vistas', vistas, 'interacciones', interacciones,
            'con_datos', con_datos, 'con_alcance', con_alcance,
            'tasa', case when alcance > 0 then round(100.0 * inter_alc / alcance, 1) end) j, actual from tot),
  cero as (select jsonb_build_object('publicadas', 0, 'alcance', 0, 'vistas', 0, 'interacciones', 0, 'con_datos', 0, 'con_alcance', 0, 'tasa', null) j)
  select jsonb_build_object(
    'dias', (select d from par),
    'actual', coalesce((select j from uno where actual), (select j from cero)),
    'anterior', coalesce((select j from uno where not actual), (select j from cero)),
    'programadas', (select count(*)::int from crm.publicaciones where cuenta_id = p_cuenta and estado = 'programada'),
    'con_error', (select count(*)::int from crm.publicaciones where cuenta_id = p_cuenta and estado = 'error'),
    'actualizado_en', (select max(tomada_en) from pub),
    'por_red', coalesce((select jsonb_agg(jsonb_build_object('red', red, 'publicadas', n, 'alcance', al, 'interacciones', it) order by red)
      from (select red, count(*)::int n, coalesce(sum(alcance), 0)::int al, coalesce(sum(interacciones), 0)::int it from pub where actual group by red) r), '[]'::jsonb),
    'por_semana', (select jsonb_agg(jsonb_build_object('semana', s::date, 'publicadas', coalesce(n, 0), 'interacciones', coalesce(it, 0), 'alcance', coalesce(al, 0)) order by s)
      from generate_series(date_trunc('week', (now() at time zone 'America/Mazatlan') - make_interval(days => (select d from par))),
                           date_trunc('week', now() at time zone 'America/Mazatlan'), interval '1 week') s
      left join (select date_trunc('week', publicada_en at time zone 'America/Mazatlan') w, count(*)::int n,
                        sum(interacciones)::int it, coalesce(sum(alcance), 0)::int al from pub group by 1) x on x.w = s),
    'piezas', coalesce((select jsonb_agg(jsonb_build_object('tema', tema, 'red', red, 'publicada_en', publicada_en, 'enlace', enlace,
        'alcance', alcance, 'vistas', vistas, 'me_gusta', me_gusta, 'comentarios', comentarios, 'compartidos', compartidos, 'guardados', guardados,
        'interacciones', interacciones, 'con_datos', tomada_en is not null) order by interacciones desc, publicada_en desc)
      from (select * from pub where actual order by interacciones desc, publicada_en desc limit 50) t), '[]'::jsonb),
    'seguidores', coalesce((select jsonb_agg(jsonb_build_object('red', c.tipo, 'nombre', c.nombre,
        'ahora', (select seguidores from crm.metricas_canal where canal_id = c.id order by dia desc limit 1),
        'antes', (select seguidores from crm.metricas_canal where canal_id = c.id and dia >= current_date - (select d from par) order by dia limit 1),
        'desde', (select min(dia) from crm.metricas_canal where canal_id = c.id and dia >= current_date - (select d from par))) order by c.tipo)
      from crm.canales c where c.cuenta_id = p_cuenta and c.tipo in ('instagram', 'facebook') and c.estado = 'activo'
        and exists (select 1 from crm.metricas_canal where canal_id = c.id)), '[]'::jsonb),
    'respuesta', jsonb_build_object(
      'conversaciones', (select count(*)::int from crm.conversaciones where cuenta_id = p_cuenta and creada_en >= now() - make_interval(days => (select d from par))),
      'mensajes', (select count(*)::int from crm.mensajes m join crm.conversaciones v on v.id = m.conversacion_id
                   where v.cuenta_id = p_cuenta and m.direccion = 'entrante' and m.creado_en >= now() - make_interval(days => (select d from par))),
      'oportunidades', (select count(*)::int from crm.oportunidades where cuenta_id = p_cuenta and creada_en >= now() - make_interval(days => (select d from par)))))
$$;

create function public.crm_resultados(p_cuenta uuid, p_dias integer default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform privado.exigir_miembro(p_cuenta);
  return privado.resultados(p_cuenta, p_dias);
end $$;

-- Botón «Actualizar» del portal: pide a la Edge Function que lea de Meta ahora.
create function public.crm_actualizar_resultados(p_cuenta uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exigir_miembro(p_cuenta);
  perform privado.despertar('metricas');
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as firma, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where (n.nspname = 'public' and p.proname in ('crm_mcp_crear', 'crm_mcp_lista', 'crm_mcp_revocar', 'crm_resultados', 'crm_actualizar_resultados'))
              or (n.nspname = 'privado' and p.proname in ('mcp_acceso', 'mcp_piezas', 'mcp_proponer', 'mcp_programar', 'resultados')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.firma);
    if f.nspname = 'public' then execute format('grant execute on function %s to authenticated, service_role', f.firma); end if;
  end loop;
end $$;
