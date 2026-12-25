-- Agente 4 · Correo. Cada correo nace de una fila aprobada en la cola. El tope diario vive aquí, en la base.

create table crm.correos (
  id             uuid primary key default gen_random_uuid(),
  cuenta_id      uuid not null references crm.cuentas(id) on delete cascade,
  aprobacion_id  uuid not null unique references crm.aprobaciones(id) on delete cascade,   -- sin fila en la cola no hay correo
  prospecto_id   uuid references crm.prospectos(id) on delete set null,
  contacto_id    uuid references crm.contactos(id) on delete set null,
  tipo           text not null check (tipo in ('primero', 'seguimiento')),
  seguimiento_de uuid unique references crm.correos(id) on delete cascade,                -- único: un solo seguimiento por correo
  para           text not null check (para = lower(btrim(para)) and para like '%_@_%'),
  asunto         text not null,
  cuerpo         text not null,
  texto_final    text,
  estado         text not null check (estado in ('borrador', 'por_enviar', 'enviando', 'enviado', 'ensayado', 'respondido', 'rebotado', 'quejado', 'baja', 'cancelado')),
  motivo         text,
  proveedor_id   text,
  token_baja     text not null unique default md5(gen_random_uuid()::text) || md5(gen_random_uuid()::text),
  simulado       boolean not null default false,
  creado_en      timestamptz not null default now(),
  tomado_en      timestamptz,
  enviado_en     timestamptz,
  respondido_en  timestamptz,
  check ((tipo = 'seguimiento') = (seguimiento_de is not null))
);
create index on crm.correos (cuenta_id, estado, creado_en);
create index on crm.correos (cuenta_id, para);
create index on crm.correos (proveedor_id);
select privado.proteger_tabla('correos');

-- Nunca un tercero: un seguimiento solo puede colgar de un primer correo.
create or replace function privado.correo_sin_tercero() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.seguimiento_de is not null and (select tipo from crm.correos where id = new.seguimiento_de) <> 'primero' then
    raise exception 'solo hay un seguimiento por correo: no existe un tercero' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger correo_sin_tercero before insert or update of seguimiento_de on crm.correos for each row execute function privado.correo_sin_tercero();

/** Entrega el siguiente correo por enviar, o nada si ya se llegó al tope del día (día de Mazatlán). El tope no se puede saltar desde el código. */
create or replace function privado.correo_tomar(p_cuenta uuid, p_simulado boolean) returns setof crm.correos
language plpgsql security definer set search_path = '' as $$
declare v_tope integer; v_hoy integer; v_id uuid;
        v_inicio timestamptz := date_trunc('day', now() at time zone 'America/Mazatlan') at time zone 'America/Mazatlan';
begin
  perform pg_advisory_xact_lock(hashtextextended('correo:' || p_cuenta::text, 0));
  if privado.en_pausa(p_cuenta, 'correo') then return; end if;
  select coalesce((topes->>'diario')::integer, 10) into v_tope from crm.config_agentes where cuenta_id = p_cuenta and agente = 'correo';
  select count(*) into v_hoy from crm.correos where cuenta_id = p_cuenta and simulado = p_simulado and tomado_en >= v_inicio
    and estado in ('enviando', 'enviado', 'ensayado', 'respondido', 'rebotado', 'quejado', 'baja');
  if v_hoy >= coalesce(v_tope, 10) then return; end if;
  select k.id into v_id from crm.correos k join crm.aprobaciones a on a.id = k.aprobacion_id
  where k.cuenta_id = p_cuenta and k.simulado = p_simulado and k.estado = 'por_enviar' and a.estado = 'aprobada'
  order by k.creado_en limit 1 for update of k skip locked;
  if v_id is null then return; end if;
  return query update crm.correos set estado = 'enviando', tomado_en = now() where id = v_id returning *;
end $$;
revoke all on function privado.correo_tomar(uuid, boolean) from public, anon, authenticated;

create table crm.correo_eventos (
  id                  uuid primary key default gen_random_uuid(),
  cuenta_id           uuid not null references crm.cuentas(id) on delete cascade,
  correo_id           uuid not null references crm.correos(id) on delete cascade,
  tipo                text not null check (tipo in ('entregado', 'respuesta', 'rebote', 'queja', 'baja')),
  proveedor_evento_id text unique,
  detalle             jsonb not null default '{}'::jsonb,
  simulado            boolean not null default false,
  creado_en           timestamptz not null default now()
);
create index on crm.correo_eventos (cuenta_id, tipo, creado_en desc);
select privado.proteger_tabla('correo_eventos');

create table crm.correo_dominio (
  cuenta_id   uuid not null references crm.cuentas(id) on delete cascade,
  dominio     text not null,
  spf         boolean not null,
  dkim        boolean not null,
  dmarc       boolean not null,
  detalle     text,
  simulado    boolean not null default false,
  revisado_en timestamptz not null default now(),
  primary key (cuenta_id, dominio, simulado)
);
select privado.proteger_tabla('correo_dominio');

update crm.config_agentes set topes = '{"por_corrida": 5}'::jsonb || topes where agente = 'correo';
insert into privado.tablas_simuladas (tabla) values ('correo_dominio'), ('correos');
alter publication supabase_realtime add table crm.correos;

-- Cada 15 minutos; el agente solo envía en horario hábil de Mazatlán y dentro del tope.
select cron.schedule('agentes-correo', '*/15 * * * *', $$select privado.despertar_agente('correo', '{"paso": "enviar"}'::jsonb)$$);
