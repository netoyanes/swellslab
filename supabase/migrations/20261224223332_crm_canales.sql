-- Fases 2 a 5: canales conectados por cuenta, eventos crudos de Meta, fichas del respondedor,
-- piezas de Figma y publicaciones. Los accesos nunca viven en una tabla: van cifrados en Vault.

create extension if not exists supabase_vault with schema vault;

-- ---------- canales: una fila por página de Facebook, cuenta de Instagram o archivo de Figma ----------
create table crm.canales (
  id           uuid primary key default gen_random_uuid(),
  cuenta_id    uuid not null references crm.cuentas(id) on delete cascade,
  tipo         text not null check (tipo in ('facebook', 'instagram', 'figma', 'whatsapp')),
  id_externo   text not null,            -- id de la página, de la cuenta de Instagram o del archivo de Figma
  nombre       text,
  estado       text not null default 'activo' check (estado in ('activo', 'vencido', 'error', 'desconectado')),
  secreto_id   uuid,                     -- apunta a vault.secrets; el acceso no se guarda aquí
  expira_en    timestamptz,
  config       jsonb not null default '{}'::jsonb,
  ultimo_error text,
  conectado_por uuid references auth.users(id) on delete set null,
  conectado_en timestamptz not null default now(),
  unique (tipo, id_externo)              -- un canal pertenece a una sola cuenta: así se enruta el webhook
);
create index canales_cuenta on crm.canales (cuenta_id);

alter table crm.conversaciones add column canal_id uuid references crm.canales(id) on delete set null;
alter table crm.conversaciones add column ficha_clave text;
alter table crm.mensajes add column atendido_en timestamptz; -- entrantes: el respondedor ya lo vio
create index mensajes_sin_atender on crm.mensajes (creado_en) where direccion = 'entrante' and atendido_en is null;

create function privado.guardar_acceso(p_canal uuid, p_acceso text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  select secreto_id into v_id from crm.canales where id = p_canal for update;
  if not found then raise exception 'canal desconocido'; end if;
  if v_id is null then
    v_id := vault.create_secret(p_acceso, 'crm_canal_' || p_canal, 'Acceso de un canal del CRM');
    update crm.canales set secreto_id = v_id where id = p_canal;
  else
    perform vault.update_secret(v_id, p_acceso);
  end if;
end $$;

create function privado.leer_acceso(p_canal uuid) returns text
language sql stable security definer set search_path = '' as $$
  select s.decrypted_secret from crm.canales c join vault.decrypted_secrets s on s.id = c.secreto_id
  where c.id = p_canal
$$;

create function privado.borrar_acceso(p_canal uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  update crm.canales set estado = 'desconectado' where id = p_canal returning secreto_id into v_id;
  update crm.canales set secreto_id = null where id = p_canal;
  if v_id is not null then delete from vault.secrets where id = v_id; end if;
end $$;

-- ---------- eventos crudos de Meta: se guardan, se contesta 200 y se procesan después ----------
create table crm.eventos_meta (
  id           bigint generated always as identity primary key,
  cuenta_id    uuid references crm.cuentas(id) on delete cascade, -- se resuelve al procesar
  huella       text not null unique,     -- sha256 del cuerpo: Meta reintenta y no trae fecha en la firma
  objeto       text,
  cuerpo       jsonb not null,
  recibido_en  timestamptz not null default now(),
  procesado_en timestamptz,
  intentos     integer not null default 0,
  error        text
);
create index eventos_meta_pendientes on crm.eventos_meta (recibido_en) where procesado_en is null;

-- ---------- fichas: lo único que el respondedor puede afirmar ----------
create table crm.fichas (
  id         uuid primary key default gen_random_uuid(),
  cuenta_id  uuid not null references crm.cuentas(id) on delete cascade,
  clave      text not null check (clave ~ '^[a-z0-9_-]{2,40}$'),
  nombre     text not null,
  activa     boolean not null default true,
  segura     boolean not null default false, -- true: sus respuestas salen sin aprobación
  descripcion text not null default '',      -- para elegir la ficha
  hechos     jsonb not null default '[]'::jsonb,   -- ["Es presencial…", …]
  precios    jsonb not null default '{}'::jsonb,   -- {"lugar": {"monto": 1500, "nota": "por persona"}}
  palabras   text[] not null default '{}',
  liga       text,
  actualizada_en timestamptz not null default now(),
  unique (cuenta_id, clave)
);

-- ---------- piezas (marcos de Figma) y publicaciones ----------
create table crm.piezas (
  id              uuid primary key default gen_random_uuid(),
  cuenta_id       uuid not null references crm.cuentas(id) on delete cascade,
  figma_archivo   text not null,
  figma_nodo      text not null,
  nombre          text not null,             -- «fecha · canal · tema», tal como viene de Figma
  fecha           date,
  redes           text[] not null default '{}', -- instagram, facebook
  tema            text,
  ruta            text,                      -- dentro del bucket «piezas»
  huella          text,                      -- sha256 de la imagen: si cambia el diseño, se vuelve a aprobar
  estado          text not null default 'nueva'
                  check (estado in ('nueva', 'por_aprobar', 'aprobada', 'publicada', 'descartada', 'error')),
  texto_propuesto text,
  texto           text,
  aviso           text,                      -- por qué no se pudo leer el nombre, etc.
  sincronizada_en timestamptz not null default now(),
  creada_en       timestamptz not null default now(),
  unique (cuenta_id, figma_archivo, figma_nodo)
);
create index piezas_estado on crm.piezas (cuenta_id, estado, fecha);

alter table crm.aprobaciones add column pieza_id uuid references crm.piezas(id) on delete cascade;
alter table crm.aprobaciones add constraint aprobaciones_un_objeto
  check ((tipo = 'respuesta' and mensaje_id is not null) or (tipo = 'publicacion' and pieza_id is not null));

create table crm.publicaciones (
  id              uuid primary key default gen_random_uuid(),
  cuenta_id       uuid not null references crm.cuentas(id) on delete cascade,
  pieza_id        uuid not null references crm.piezas(id) on delete cascade,
  canal_id        uuid references crm.canales(id) on delete set null,
  red             text not null check (red in ('instagram', 'facebook')),
  estado          text not null default 'programada'
                  check (estado in ('programada', 'publicando', 'publicada', 'error')),
  texto           text not null,
  programada_para timestamptz not null default now(),
  aprobacion_id   uuid references crm.aprobaciones(id) on delete set null,
  id_externo      text,
  enlace          text,
  error           text,
  intentos        integer not null default 0,
  tomada_en       timestamptz,
  publicada_en    timestamptz,
  creada_en       timestamptz not null default now(),
  unique (pieza_id, red)
);
create index publicaciones_pendientes on crm.publicaciones (programada_para) where estado = 'programada';

-- Fotos de las piezas: bucket privado, una carpeta por cuenta. Meta las lee con una liga firmada de una hora.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('piezas', 'piezas', false, 8388608, array['image/jpeg'])
on conflict (id) do nothing;
create policy "crm: piezas de mi cuenta" on storage.objects for select to authenticated
  using (bucket_id = 'piezas' and (select privado.es_miembro(((storage.foldername(name))[1])::uuid)));

-- ---------- seguridad ----------
do $$
declare t text;
begin
  foreach t in array array['canales', 'eventos_meta', 'fichas', 'piezas', 'publicaciones'] loop
    execute format('alter table crm.%I enable row level security', t);
    execute format('revoke all on crm.%I from public, anon, authenticated', t);
    execute format('grant all on crm.%I to service_role', t);
    if t <> 'eventos_meta' then -- los eventos crudos solo los ve el servidor
      execute format('grant select on crm.%I to authenticated', t);
      execute format('create policy "miembros: leer" on crm.%I for select to authenticated using ((select privado.es_miembro(cuenta_id)))', t);
    end if;
  end loop;
end $$;
grant usage, select on all sequences in schema crm to service_role;
-- Los canales se leen por la función crm_canales, que no devuelve secreto_id.
revoke select on crm.canales from authenticated;
grant select (id, cuenta_id, tipo, id_externo, nombre, estado, expira_en, config, ultimo_error, conectado_en)
  on crm.canales to authenticated;

insert into public.notification_rules (event, channel) values
  ('mensaje_nuevo', 'in_app'), ('requiere_persona', 'in_app'), ('aprobacion_pendiente', 'in_app'),
  ('publicacion_hecha', 'in_app'), ('publicacion_error', 'in_app'), ('canal_error', 'in_app')
on conflict (event, channel) do nothing;

-- ---------- entrada de un mensaje o comentario, de cualquier canal ----------
-- Idempotente por id externo. Crea o encuentra el contacto y la conversación, y atiende BAJA.
create function privado.crm_mensaje_entrante(
  p_canal uuid, p_tipo text, p_persona text, p_nombre text, p_id_mensaje text, p_texto text,
  p_adjuntos jsonb default '[]'::jsonb, p_fecha timestamptz default now(), p_hilo text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c crm.canales; v_contacto uuid; v_conv uuid; v_msg uuid; v_nueva boolean := false;
        v_baja boolean; v_nombre text; v_previo timestamptz;
        v_texto text := btrim(coalesce(p_texto, ''));
begin
  select * into c from crm.canales where id = p_canal;
  if not found then raise exception 'canal desconocido'; end if;
  if exists (select 1 from crm.mensajes where cuenta_id = c.cuenta_id and id_externo = p_id_mensaje) then
    return jsonb_build_object('repetido', true);
  end if;

  v_contacto := privado.crm_contacto_de(c.cuenta_id, c.tipo, p_persona, p_nombre);
  update crm.contactos set nombre = btrim(p_nombre), actualizado_en = now()
  where id = v_contacto and nullif(btrim(p_nombre), '') is not null and nombre = p_persona;
  update crm.identidades set nombre_visible = btrim(p_nombre)
  where cuenta_id = c.cuenta_id and canal = c.tipo and valor = p_persona and nullif(btrim(p_nombre), '') is not null;

  select id, ultimo_entrante_en into v_conv, v_previo from crm.conversaciones
  where cuenta_id = c.cuenta_id and canal = c.tipo and tipo = p_tipo and id_externo = coalesce(p_hilo, p_persona);
  if v_conv is null then
    insert into crm.conversaciones (cuenta_id, contacto_id, canal, tipo, id_externo, canal_id)
    values (c.cuenta_id, v_contacto, c.tipo, p_tipo, coalesce(p_hilo, p_persona), c.id)
    on conflict (cuenta_id, canal, tipo, id_externo) do update set canal_id = excluded.canal_id
    returning id into v_conv;
    v_nueva := true;
  end if;

  insert into crm.mensajes (cuenta_id, conversacion_id, direccion, autor, texto, adjuntos, id_externo, estado, creado_en)
  values (c.cuenta_id, v_conv, 'entrante', 'contacto', v_texto, coalesce(p_adjuntos, '[]'::jsonb), p_id_mensaje, 'recibido', p_fecha)
  on conflict (cuenta_id, id_externo) where id_externo is not null do nothing
  returning id into v_msg;
  if v_msg is null then return jsonb_build_object('repetido', true); end if;

  -- Si la persona contesta, se reabre y no cuenta como seguimiento pendiente.
  update crm.conversaciones
  set ultimo_entrante_en = greatest(coalesce(ultimo_entrante_en, p_fecha), p_fecha),
      ultimo_mensaje_en = greatest(coalesce(ultimo_mensaje_en, p_fecha), p_fecha),
      siguiente_seguimiento_en = null,
      estado = case when estado = 'cerrada' then 'abierta' else estado end,
      canal_id = c.id
  where id = v_conv;

  select nombre into v_nombre from crm.contactos where id = v_contacto;
  v_baja := upper(regexp_replace(v_texto, '[^[:alpha:]]', '', 'g')) = 'BAJA';
  if v_baja then
    update crm.contactos set baja_en = coalesce(baja_en, now()), actualizado_en = now() where id = v_contacto;
    -- Se detiene todo para esa persona, en todas sus conversaciones.
    update crm.conversaciones set estado = 'cerrada', siguiente_seguimiento_en = null where contacto_id = v_contacto;
    update crm.aprobaciones a set estado = 'vencida', motivo = 'la persona pidió BAJA'
    from crm.mensajes m join crm.conversaciones v on v.id = m.conversacion_id
    where a.mensaje_id = m.id and v.contacto_id = v_contacto and a.estado = 'pendiente';
    update crm.mensajes m set estado = 'descartado', error = 'la persona pidió BAJA'
    from crm.conversaciones v
    where v.id = m.conversacion_id and v.contacto_id = v_contacto and m.estado in ('borrador', 'por_enviar');
    update crm.mensajes set atendido_en = now() where id = v_msg;
    insert into crm.actividades (cuenta_id, tipo, origen, titulo, contacto_id, conversacion_id, ocurrio_en)
    values (c.cuenta_id, 'baja', 'meta', v_nombre || ' pidió BAJA', v_contacto, v_conv, p_fecha);
  elsif v_nueva or v_previo is null or p_fecha - v_previo > interval '24 hours' then
    insert into crm.actividades (cuenta_id, tipo, origen, titulo, detalle, contacto_id, conversacion_id, ocurrio_en)
    values (c.cuenta_id, case p_tipo when 'comentario' then 'comentario_recibido' else 'mensaje_recibido' end, 'meta',
            v_nombre || case p_tipo when 'comentario' then ' comentó en ' else ' escribió por ' end || initcap(c.tipo),
            jsonb_build_object('texto', left(v_texto, 300)), v_contacto, v_conv, p_fecha);
    perform privado.crm_avisar(c.cuenta_id, 'mensaje_nuevo', v_nombre || ' escribió por ' || initcap(c.tipo),
                               left(v_texto, 200), '/studio/crm/bandeja/' || v_conv);
  end if;
  return jsonb_build_object('mensaje', v_msg, 'conversacion', v_conv, 'contacto', v_contacto, 'baja', v_baja,
                            'cuenta', c.cuenta_id);
end $$;

revoke all on all functions in schema privado from public, anon;
grant execute on function privado.estado(text), privado.es_miembro(uuid) to authenticated;
grant execute on all functions in schema privado to service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table crm.piezas, crm.publicaciones;
  end if;
end $$;
