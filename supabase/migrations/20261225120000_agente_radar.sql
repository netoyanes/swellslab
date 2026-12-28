-- Agente 3 · Radar. Búsquedas (las cargas tú), criterios de puntaje editables y prospectos.
-- De Google solo se guarda el identificador del lugar y la liga del sitio; lo demás sale del sitio público del negocio.

create table crm.radar_busquedas (
  id                uuid primary key default gen_random_uuid(),
  cuenta_id         uuid not null references crm.cuentas(id) on delete cascade,
  giro              text not null check (btrim(giro) <> ''),
  zona              text not null check (btrim(zona) <> ''),
  activa            boolean not null default true,
  ultima_noche      date,
  ultima_corrida_en timestamptz,
  creado_en         timestamptz not null default now(),
  unique (cuenta_id, giro, zona)
);
select privado.proteger_tabla('radar_busquedas');

create table crm.radar_criterios (
  id          uuid primary key default gen_random_uuid(),
  cuenta_id   uuid not null references crm.cuentas(id) on delete cascade,
  grupo       text not null check (grupo in ('encaje', 'hueco', 'venta', 'contacto')),
  senal       text not null,
  descripcion text not null,
  puntos      integer not null check (puntos between -100 and 100),
  activa      boolean not null default true,
  creado_en   timestamptz not null default now(),
  unique (cuenta_id, senal)
);
select privado.proteger_tabla('radar_criterios');

-- Criterios de arranque: suman 100 en el mejor caso. Cada cuenta los edita en /admin/agentes.
create or replace function privado.radar_sembrar(p_cuenta uuid) returns void language sql security definer set search_path = '' as $$
  insert into crm.radar_criterios (cuenta_id, grupo, senal, puntos, descripcion) values
    (p_cuenta, 'encaje',   'encaje_alto',           30, 'Encaja de lleno con mi público'),
    (p_cuenta, 'encaje',   'encaje_medio',          15, 'Encaja a medias con mi público'),
    (p_cuenta, 'hueco',    'sin_sitio',             35, 'No tiene sitio propio'),
    (p_cuenta, 'hueco',    'no_carga_bien_celular',  8, 'El sitio no carga bien en celular'),
    (p_cuenta, 'hueco',    'sin_whatsapp',           8, 'Sin botón de WhatsApp'),
    (p_cuenta, 'hueco',    'sin_pago_en_linea',      7, 'Sin pago en línea'),
    (p_cuenta, 'hueco',    'sin_precios',            6, 'Sin precios ni catálogo'),
    (p_cuenta, 'hueco',    'un_solo_idioma',         3, 'Un solo idioma'),
    (p_cuenta, 'hueco',    'publicacion_vieja',      3, 'Sin publicaciones recientes con fecha'),
    (p_cuenta, 'venta',    'sitio_en_linea',         5, 'Ya tiene sitio en línea'),
    (p_cuenta, 'venta',    'precios_o_catalogo',     5, 'Ya muestra precios o catálogo'),
    (p_cuenta, 'venta',    'pago_en_linea',          5, 'Ya cobra en línea'),
    (p_cuenta, 'venta',    'publicacion_reciente',   5, 'Publicó hace poco'),
    (p_cuenta, 'contacto', 'correo_publico',        10, 'Publica un correo de contacto'),
    (p_cuenta, 'contacto', 'telefono_o_whatsapp',    5, 'Publica teléfono o WhatsApp')
  on conflict do nothing;
  update crm.config_agentes set topes = '{"publico": "Negocios locales que atienden clientes directos: restaurantes, hoteles pequeños, tours, clínicas y tiendas", "auditorias_por_corrida": 4, "preparados_por_corrida": 3}'::jsonb || topes
  where cuenta_id = p_cuenta and agente = 'radar';
$$;
create or replace function privado.al_crear_cuenta_radar() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform privado.radar_sembrar(new.id); return new; end $$;
-- El nombre hace que corra después de agentes_sembrar (los disparadores corren en orden alfabético).
create trigger radar_sembrar after insert on crm.cuentas for each row execute function privado.al_crear_cuenta_radar();
select privado.radar_sembrar(id) from crm.cuentas;

create table crm.prospectos (
  id              uuid primary key default gen_random_uuid(),
  cuenta_id       uuid not null references crm.cuentas(id) on delete cascade,
  busqueda_id     uuid references crm.radar_busquedas(id) on delete set null,
  place_id        text not null,                    -- lo único que se guarda de Google, junto con la liga del sitio
  sitio           text,
  dominio         text,
  giro            text not null,
  zona            text not null,
  en_ciudad       boolean not null default false,
  estado          text not null default 'nuevo' check (estado in ('nuevo', 'auditado', 'descartado', 'suprimido', 'en_cola', 'aprobado', 'rechazado')),
  -- Todo lo que sigue sale del sitio público del negocio.
  nombre          text,
  correo          text,
  telefono        text,
  direccion       text,
  auditoria       jsonb,
  senales         text[] not null default '{}',
  puntaje         integer check (puntaje between 0 and 100),
  desglose        jsonb,
  hallazgos       jsonb,
  borrador        jsonb,
  demo            jsonb,
  hoja_ruta       text,
  propuesta_slug  text,
  contacto_id     uuid references crm.contactos(id) on delete set null,
  aprobacion_id   uuid references crm.aprobaciones(id) on delete set null,
  simulado        boolean not null default false,
  noche           date,
  noche_preparado date,
  encontrado_en   timestamptz not null default now(),
  auditado_en     timestamptz,
  preparado_en    timestamptz,
  unique (cuenta_id, place_id)
);
create index on crm.prospectos (cuenta_id, estado, puntaje desc);
select privado.proteger_tabla('prospectos');

insert into privado.admin_tablas values
  ('radar_busquedas', array['giro', 'zona', 'activa'], 'creado_en desc'),
  ('radar_criterios', array['grupo', 'senal', 'descripcion', 'puntos', 'activa'], 'grupo, puntos desc');
insert into privado.tablas_simuladas (tabla) values ('prospectos');
alter publication supabase_realtime add table crm.prospectos;

-- Cada noche, de 1:00 a 4:55 de Mazatlán (8:00 a 11:55 UTC), un tic cada cinco minutos: busca, audita y prepara por partes.
select cron.schedule('agentes-radar-noche', '*/5 8-11 * * *', $$select privado.despertar_agente('radar', '{"paso": "noche"}'::jsonb)$$);
