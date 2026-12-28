-- Agente 8 · Anuncios. Lectura diaria de la cuenta publicitaria propia, cruce con el CRM y acciones propuestas con monto y razón.

create table crm.anuncios_diario (
  cuenta_id         uuid not null references crm.cuentas(id) on delete cascade,
  fecha             date not null,
  anuncio_id        text not null,
  anuncio           text not null,
  conjunto_id       text not null,
  conjunto          text not null,
  codigo_origen     text,
  activo            boolean not null default true,
  gasto_mxn         numeric(12,2) not null default 0,
  conversaciones    integer not null default 0,
  gasto_7d_mxn      numeric(12,2) not null default 0,
  conversaciones_7d integer not null default 0,
  simulado          boolean not null default false,
  primary key (cuenta_id, fecha, anuncio_id, simulado)
);
select privado.proteger_tabla('anuncios_diario');

create table crm.anuncios_resumen (
  cuenta_id              uuid not null references crm.cuentas(id) on delete cascade,
  fecha                  date not null,
  gasto_mes_mxn          numeric(12,2) not null,
  conversaciones_mes     integer not null,
  costo_conversacion_mxn numeric(12,2),
  calificadas            integer not null,
  por_codigo             jsonb not null default '{}'::jsonb,
  simulado               boolean not null default false,
  primary key (cuenta_id, fecha, simulado)
);
select privado.proteger_tabla('anuncios_resumen');

create table crm.anuncios_acciones (
  id            uuid primary key default gen_random_uuid(),
  cuenta_id     uuid not null references crm.cuentas(id) on delete cascade,
  tipo          text not null check (tipo in ('pausar_anuncio', 'mover_presupuesto', 'cambiar_pieza', 'pausar_todo')),   -- no existe «crear campaña»
  anuncio_id    text,
  de_conjunto   text,
  a_conjunto    text,
  monto_mxn     numeric(12,2) not null check (monto_mxn >= 0),
  razon         text not null check (btrim(razon) <> ''),
  estado        text not null default 'en_cola' check (estado in ('en_cola', 'ejecutada', 'ensayada', 'rechazada_tope', 'descartada', 'error')),
  resultado     text,
  aprobacion_id uuid references crm.aprobaciones(id) on delete set null,
  simulado      boolean not null default false,
  creada_en     timestamptz not null default now(),
  ejecutada_en  timestamptz
);
create index on crm.anuncios_acciones (cuenta_id, creada_en desc);
select privado.proteger_tabla('anuncios_acciones');

insert into privado.tablas_simuladas (tabla) values ('anuncios_diario'), ('anuncios_resumen'), ('anuncios_acciones');

-- El tope mensual es un número positivo y no puede pasar de 3,000 pesos sin tocar esta regla: subirlo pide una migración, no un clic.
alter table crm.config_agentes add constraint anuncios_tope_mensual check (
  agente <> 'anuncios' or ((topes->>'mensual_mxn') is not null and (topes->>'mensual_mxn')::numeric > 0 and (topes->>'mensual_mxn')::numeric <= 3000)) not valid;

-- Todos los días a las 7:00 de Mazatlán (14:00 UTC).
select cron.schedule('agentes-anuncios', '0 14 * * *', $$select privado.despertar_agente('anuncios', '{"paso": "dia"}'::jsonb)$$);
