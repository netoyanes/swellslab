-- Agente 5 · Editor de noticias. Temas y fuentes preferidas editables; cada noticia guarda las ligas de sus fuentes.

create table crm.noticias_temas (
  id                 uuid primary key default gen_random_uuid(),
  cuenta_id          uuid not null references crm.cuentas(id) on delete cascade,
  tema               text not null check (btrim(tema) <> ''),
  pilar              text not null check (pilar in ('ia', 'sustentabilidad')),
  fuentes_preferidas text[] not null default '{}',
  activa             boolean not null default true,
  ultima_semana      text,
  creado_en          timestamptz not null default now(),
  unique (cuenta_id, tema)
);
select privado.proteger_tabla('noticias_temas');

create or replace function privado.noticias_sembrar(p_cuenta uuid) returns void language sql security definer set search_path = '' as $$
  insert into crm.noticias_temas (cuenta_id, tema, pilar) values
    (p_cuenta, 'Inteligencia artificial aplicada a negocios pequeños y medianos', 'ia'),
    (p_cuenta, 'Sustentabilidad en turismo, restaurantes y comercio en México', 'sustentabilidad')
  on conflict do nothing
$$;
create or replace function privado.al_crear_cuenta_noticias() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform privado.noticias_sembrar(new.id); return new; end $$;
create trigger noticias_sembrar after insert on crm.cuentas for each row execute function privado.al_crear_cuenta_noticias();
select privado.noticias_sembrar(id) from crm.cuentas;

create table crm.noticias (
  id             uuid primary key default gen_random_uuid(),
  cuenta_id      uuid not null references crm.cuentas(id) on delete cascade,
  tema_id        uuid references crm.noticias_temas(id) on delete set null,
  semana         text not null,
  titular        text not null,
  resumen        text not null,
  significado    text not null,             -- qué significa esto para un negocio en México
  mi_lectura     text not null default '',  -- la escribes tú
  fuentes        jsonb not null check (jsonb_typeof(fuentes) = 'array' and jsonb_array_length(fuentes) >= 1),
  laminas        jsonb not null check (jsonb_typeof(laminas) = 'array' and jsonb_array_length(laminas) = 5),
  texto_redes    text not null,
  texto_linkedin text not null,
  ilustracion    text,
  estado         text not null default 'en_cola' check (estado in ('en_cola', 'aprobada', 'descartada', 'disenada', 'publicada')),
  aprobacion_id  uuid references crm.aprobaciones(id) on delete set null,
  simulado       boolean not null default false,
  creada_en      timestamptz not null default now(),
  aprobada_en    timestamptz
);
create index on crm.noticias (cuenta_id, semana);
select privado.proteger_tabla('noticias');

insert into privado.admin_tablas values ('noticias_temas', array['tema', 'pilar', 'fuentes_preferidas', 'activa'], 'creado_en');
insert into privado.tablas_simuladas (tabla) values ('noticias');

-- Sábado 20:00 de Mazatlán (domingo 03:00 UTC): el lote llega antes de que empiece la semana.
select cron.schedule('agentes-noticias', '0 3 * * 0', $$select privado.despertar_agente('noticias', '{"paso": "semana"}'::jsonb)$$);
