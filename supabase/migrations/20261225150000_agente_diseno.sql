-- Agente 6 · Diseño y publicación. Las piezas hechas en código viven aparte hasta que se publican de verdad:
-- así el publicador que ya existía (página Publicar de Figma) no las toma por su cuenta. Al publicarse se registran
-- en crm.piezas y crm.publicaciones, y el recolector de resultados que ya existía las mide igual que a las demás.

create table crm.ofertas (
  id          uuid primary key default gen_random_uuid(),
  cuenta_id   uuid not null references crm.cuentas(id) on delete cascade,
  bundle      text not null check (bundle in ('zarpe', 'corriente', 'oleaje', 'marea')),
  titular     text not null,
  texto       text not null,
  precio      text,                      -- lo escribes tú; el modelo no escribe precios
  llamada     text,
  activa      boolean not null default true,
  pedir_pieza boolean not null default true,
  creado_en   timestamptz not null default now()
);
select privado.proteger_tabla('ofertas');

create table crm.diseno_piezas (
  id              uuid primary key default gen_random_uuid(),
  cuenta_id       uuid not null references crm.cuentas(id) on delete cascade,
  tipo            text not null check (tipo in ('noticia', 'oferta')),
  noticia_id      uuid references crm.noticias(id) on delete cascade,
  oferta_id       uuid references crm.ofertas(id) on delete set null,
  redes           text[] not null check (redes <@ array['instagram', 'facebook'] and cardinality(redes) >= 1),
  titulo          text not null,
  plan            jsonb not null,            -- qué plantilla y qué texto lleva cada lámina
  laminas         text[] not null default '{}', -- rutas de los JPEG en el bucket «piezas»
  texto           text not null,
  ilustracion     text,
  codigo_origen   text check (codigo_origen ~ '^(ig|fb)-(zarpe|corriente|oleaje|marea)$'),
  estado          text not null default 'armando' check (estado in ('armando', 'en_cola', 'aprobada', 'publicada', 'ensayada', 'descartada', 'error')),
  aviso           text,
  programada_para timestamptz not null,
  aprobacion_id   uuid references crm.aprobaciones(id) on delete set null,
  pieza_id        uuid references crm.piezas(id) on delete set null,
  simulado        boolean not null default false,
  creada_en       timestamptz not null default now(),
  check ((tipo = 'oferta') = (codigo_origen is not null))   -- toda pieza de oferta lleva su código de origen
);
create index on crm.diseno_piezas (cuenta_id, estado, programada_para);
select privado.proteger_tabla('diseno_piezas');

create table crm.diseno_tokens (
  cuenta_id uuid primary key references crm.cuentas(id) on delete cascade,
  tokens    jsonb not null,
  origen    text not null check (origen in ('figma', 'provisional')),
  aviso     text,
  leido_en  timestamptz not null default now()
);
select privado.proteger_tabla('diseno_tokens');

create table crm.metricas_diarias (
  publicacion_id uuid not null references crm.publicaciones(id) on delete cascade,
  cuenta_id      uuid not null references crm.cuentas(id) on delete cascade,
  fecha          date not null,
  alcance        integer,
  comentarios    integer,
  me_gusta       integer,
  compartidos    integer,
  guardados      integer,
  primary key (publicacion_id, fecha)
);
select privado.proteger_tabla('metricas_diarias');

insert into privado.admin_tablas values ('ofertas', array['bundle', 'titular', 'texto', 'precio', 'llamada', 'activa', 'pedir_pieza'], 'creado_en desc');
insert into privado.tablas_simuladas (tabla) values ('diseno_piezas');

-- Cada 10 minutos: planea, dibuja una lámina y publica lo que ya llegó a su hora. 6:00 de Mazatlán (13:00 UTC): foto diaria de resultados.
select cron.schedule('agentes-diseno', '*/10 * * * *', $$select privado.despertar_agente('diseno', '{"paso": "turno"}'::jsonb)$$);
select cron.schedule('agentes-diseno-metricas', '0 13 * * *', $$select privado.despertar_agente('diseno', '{"paso": "metricas"}'::jsonb)$$);
