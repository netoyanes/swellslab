-- Base común de los agentes 3 a 9: configuración, corridas, cola única, supresión, pausas y alarmas.
-- Todo lleva cuenta_id y RLS por cuenta. No cambia ni borra datos existentes: solo agrega.

-- ───── helper: permisos y RLS iguales en cada tabla nueva ─────
create or replace function privado.proteger_tabla(p_tabla text) returns void language plpgsql set search_path = '' as $$
begin
  execute format('alter table crm.%I enable row level security', p_tabla);
  execute format('revoke all on crm.%I from anon, authenticated', p_tabla);
  execute format('grant select on crm.%I to authenticated', p_tabla);
  execute format('grant all on crm.%I to service_role', p_tabla);
  execute format('drop policy if exists "miembros: leer" on crm.%I', p_tabla);
  execute format('create policy "miembros: leer" on crm.%I for select to authenticated using ((select privado.es_miembro(cuenta_id)))', p_tabla);
end $$;
revoke all on function privado.proteger_tabla(text) from public, anon, authenticated;

create or replace function privado.es_dueno(p_cuenta uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from crm.cuenta_miembros m where m.cuenta_id = p_cuenta and m.user_id = (select auth.uid()) and m.rol = 'dueno')
$$;
create or replace function privado.exigir_dueno(p_cuenta uuid) returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if p_cuenta is null or not privado.es_dueno(p_cuenta) then raise exception 'solo el dueño de la cuenta' using errcode = '42501'; end if;
end $$;

-- ───── configuración por agente ─────
create table crm.config_agentes (
  cuenta_id      uuid not null references crm.cuentas(id) on delete cascade,
  agente         text not null check (agente in ('radar', 'correo', 'noticias', 'diseno', 'linkedin', 'anuncios', 'jefe')),
  modo           text not null default 'sombra' check (modo in ('apagado', 'sombra', 'activo')),
  topes          jsonb not null default '{}'::jsonb,
  horarios       jsonb not null default '{}'::jsonb,
  modelo         text not null default 'claude-sonnet-5-6',
  modelo_rapido  text not null default 'claude-haiku-5-5',
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid references auth.users(id) on delete set null,
  primary key (cuenta_id, agente)
);
select privado.proteger_tabla('config_agentes');

-- El modo solo lo cambia una persona dueña de la cuenta (o privado.cambiar_modo desde el editor de SQL).
-- Las Edge Functions no tienen sesión de persona: aunque lo intenten, la base no las deja.
create or replace function privado.cuidar_modo() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.modo <> 'sombra' and coalesce(current_setting('crm.cambio_de_modo', true), '') <> 'si' then new.modo := 'sombra'; end if;
    return new;
  end if;
  if new.modo is distinct from old.modo
     and not privado.es_dueno(new.cuenta_id)
     and coalesce(current_setting('crm.cambio_de_modo', true), '') <> 'si' then
    raise exception 'el modo de un agente solo lo cambia el dueño de la cuenta' using errcode = '42501';
  end if;
  new.actualizado_en := now();
  return new;
end $$;
create trigger cuidar_modo before insert or update on crm.config_agentes for each row execute function privado.cuidar_modo();

-- Para el editor de SQL de Supabase: select privado.cambiar_modo('swells', 'correo', 'sombra');
create or replace function privado.cambiar_modo(p_cuenta_slug text, p_agente text, p_modo text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_cuenta uuid;
begin
  select id into v_cuenta from crm.cuentas where slug = p_cuenta_slug;
  if v_cuenta is null then raise exception 'no existe la cuenta %', p_cuenta_slug; end if;
  perform set_config('crm.cambio_de_modo', 'si', true);
  update crm.config_agentes set modo = p_modo where cuenta_id = v_cuenta and agente = p_agente;
  perform set_config('crm.cambio_de_modo', '', true);
  insert into crm.actividades (cuenta_id, tipo, origen, titulo, detalle)
  values (v_cuenta, 'agente_modo', 'manual', 'Agente ' || p_agente || ' pasó a ' || p_modo, jsonb_build_object('agente', p_agente, 'modo', p_modo, 'desde', 'sql'));
  return p_agente || ' → ' || p_modo;
end $$;
revoke all on function privado.cambiar_modo(text, text, text) from public, anon, authenticated, service_role;

create or replace function privado.agentes_sembrar(p_cuenta uuid) returns void language sql security definer set search_path = '' as $$
  insert into crm.config_agentes (cuenta_id, agente, topes, horarios) values
    (p_cuenta, 'radar',    '{"por_noche": 20, "paginas_por_sitio": 5, "resultados_por_busqueda": 20, "puntaje_minimo": 50, "montajes_maximos": 3, "ciudad_visitas": "Mazatlán"}', '{}'),
    (p_cuenta, 'correo',   '{"diario": 10, "seguimiento_dias_habiles": 4, "rebotes_max_pct": 3, "dominio_envio": null, "dominio_principal": null, "remitente_nombre": null, "remitente_usuario": "hola", "aviso_privacidad_url": null, "firma": null}',
                           '{"dias": [1, 2, 3, 4, 5], "desde": "09:00", "hasta": "18:00"}'),
    (p_cuenta, 'noticias', '{"piezas_por_semana": 2, "busquedas_max": 8}', '{}'),
    (p_cuenta, 'diseno',   '{"laminas_por_corrida": 1}', '{"publicar_hora": "10:00"}'),
    (p_cuenta, 'linkedin', '{"borradores_por_semana": 2, "contactos_por_dia": 5}', '{"publicar": ["2 09:00", "4 09:00"]}'),
    (p_cuenta, 'anuncios', '{"mensual_mxn": 3000, "paro_gasto_mxn": 1000, "paro_costo_conversacion_mxn": 80}', '{}'),
    (p_cuenta, 'jefe',     '{"gasto_claude_mensual_usd": 20, "errores_seguidos": 3, "propuesta_sin_respuesta_horas": 48, "puntaje_alto": 70, "correo_resumen": null}', '{"resumen": "09:30", "tablero_dia": 5}')
  on conflict do nothing
$$;
create or replace function privado.al_crear_cuenta_agentes() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform privado.agentes_sembrar(new.id); return new; end $$;
create trigger agentes_sembrar after insert on crm.cuentas for each row execute function privado.al_crear_cuenta_agentes();
select privado.agentes_sembrar(id) from crm.cuentas;

-- ───── proyectos (montajes y mensualidades): los cargas tú; los usan el radar y el jefe de turno ─────
create table crm.proyectos (
  id               uuid primary key default gen_random_uuid(),
  cuenta_id        uuid not null references crm.cuentas(id) on delete cascade,
  nombre           text not null,
  bundle           text check (bundle in ('zarpe', 'corriente', 'oleaje', 'marea')),
  estado           text not null default 'montaje' check (estado in ('montaje', 'operando', 'pausado', 'cerrado')),
  mensualidad      boolean not null default false,
  inicio_en        date not null default current_date,
  contacto_id      uuid references crm.contactos(id) on delete set null,
  oportunidad_id   uuid references crm.oportunidades(id) on delete set null,
  notas            text,
  creado_en        timestamptz not null default now()
);
create index on crm.proyectos (cuenta_id, estado);
select privado.proteger_tabla('proyectos');

/** Modo con el que de verdad corre un agente. El radar se queda en sombra si ya hay demasiados montajes abiertos. */
create or replace function privado.modo_efectivo(p_cuenta uuid, p_agente text) returns text language sql stable security definer set search_path = '' as $$
  select case
    when c.modo = 'activo' and c.agente = 'radar'
         and (select count(*) from crm.proyectos p where p.cuenta_id = p_cuenta and p.estado = 'montaje')
             >= coalesce((c.topes->>'montajes_maximos')::int, 3) then 'sombra'
    else c.modo end
  from crm.config_agentes c where c.cuenta_id = p_cuenta and c.agente = p_agente
$$;

-- ───── corridas y tarifas ─────
create table crm.agente_corridas (
  id              uuid primary key default gen_random_uuid(),
  cuenta_id       uuid not null references crm.cuentas(id) on delete cascade,
  agente          text not null,
  paso            text not null default 'correr',
  modo            text not null,
  simulado        boolean not null default false,
  inicio          timestamptz not null default now(),
  fin             timestamptz,
  resultado       text not null default 'en_curso' check (resultado in ('en_curso', 'ok', 'error', 'omitida')),
  errores         jsonb not null default '[]'::jsonb,
  tokens_entrada  integer not null default 0,
  tokens_salida   integer not null default 0,
  llamadas_claude integer not null default 0,
  costo_usd       numeric(12, 6) not null default 0,
  detalle         jsonb not null default '{}'::jsonb
);
create index on crm.agente_corridas (cuenta_id, agente, inicio desc);
select privado.proteger_tabla('agente_corridas');

-- Precio por millón de tokens, para estimar el gasto. Se edita aquí si Anthropic cambia sus precios.
create table crm.tarifas_modelo (
  modelo text primary key, entrada_usd numeric(10, 4) not null, salida_usd numeric(10, 4) not null, actualizada_en timestamptz not null default now()
);
alter table crm.tarifas_modelo enable row level security;
revoke all on crm.tarifas_modelo from anon, authenticated;
grant select on crm.tarifas_modelo to authenticated;
grant all on crm.tarifas_modelo to service_role;
create policy "todos: leer" on crm.tarifas_modelo for select to authenticated using (true);
insert into crm.tarifas_modelo (modelo, entrada_usd, salida_usd) values
  ('claude-sonnet-5-6', 2.00, 10.00), ('claude-haiku-5-5', 0.10, 0.50), ('claude-opus-5-6', 4.00, 20.00);

-- ───── cola única de aprobaciones (se extiende la que ya existía) ─────
alter table crm.aprobaciones
  add column agente       text,
  add column contenido    jsonb not null default '{}'::jsonb,
  add column vista_previa text,
  add column modo         text not null default 'activo' check (modo in ('simulado', 'sombra', 'activo')),
  add column lote         text,
  add column objeto       text,
  add column ejecutada_en timestamptz,
  add column resultado    jsonb;
alter table crm.aprobaciones drop constraint aprobaciones_tipo_check;
alter table crm.aprobaciones add constraint aprobaciones_tipo_check check (tipo in (
  'respuesta', 'publicacion',                                   -- ya existían (mensajes y piezas)
  'prospecto', 'correo', 'noticia', 'diseno', 'linkedin', 'anuncio', 'reporte', 'referido'));
alter table crm.aprobaciones drop constraint aprobaciones_un_objeto;
alter table crm.aprobaciones add constraint aprobaciones_un_objeto check (
  (tipo = 'respuesta' and mensaje_id is not null) or (tipo = 'publicacion' and pieza_id is not null)
  or (tipo not in ('respuesta', 'publicacion') and agente is not null));
create index on crm.aprobaciones (cuenta_id, estado, agente);

-- ───── lista de supresión: quien entra no sale ─────
create table crm.supresion (
  id        uuid primary key default gen_random_uuid(),
  cuenta_id uuid not null references crm.cuentas(id),     -- sin cascada: la lista sobrevive
  canal     text not null check (canal in ('correo', 'dominio', 'telefono', 'whatsapp', 'instagram', 'facebook', 'linkedin', 'lugar')),
  valor     text not null check (valor = lower(btrim(valor)) and valor <> ''),
  motivo    text not null,
  origen    text,
  fecha     timestamptz not null default now(),
  unique (cuenta_id, canal, valor)
);
select privado.proteger_tabla('supresion');
create or replace function privado.supresion_fija() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'la lista de supresión no se edita ni se borra' using errcode = '42501'; end $$;
create trigger supresion_fija before update or delete on crm.supresion for each row execute function privado.supresion_fija();
create trigger supresion_fija_todo before truncate on crm.supresion for each statement execute function privado.supresion_fija();

create or replace function privado.suprimir(p_cuenta uuid, p_canal text, p_valor text, p_motivo text, p_origen text default null)
returns void language sql security definer set search_path = '' as $$
  insert into crm.supresion (cuenta_id, canal, valor, motivo, origen)
  select p_cuenta, p_canal, lower(btrim(p_valor)), p_motivo, p_origen where nullif(btrim(coalesce(p_valor, '')), '') is not null
  on conflict do nothing
$$;
/** Se consulta antes de cualquier borrador y de cualquier envío. Para correo también cuenta el dominio y la BAJA del CRM. */
create or replace function privado.suprimido(p_cuenta uuid, p_canal text, p_valor text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_valor is not null and (
    exists (select 1 from crm.supresion s where s.cuenta_id = p_cuenta and s.canal = p_canal and s.valor = lower(btrim(p_valor)))
    or (p_canal = 'correo' and exists (select 1 from crm.supresion s where s.cuenta_id = p_cuenta and s.canal = 'dominio'
                                        and s.valor = split_part(lower(btrim(p_valor)), '@', 2)))
    or exists (select 1 from crm.identidades i join crm.contactos k on k.id = i.contacto_id
               where i.cuenta_id = p_cuenta and i.canal = p_canal and lower(i.valor) = lower(btrim(p_valor)) and k.baja_en is not null))
$$;
-- La BAJA que ya maneja el agente 1 también entra a la lista.
create or replace function privado.baja_a_supresion() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.baja_en is not null and old.baja_en is null then
    insert into crm.supresion (cuenta_id, canal, valor, motivo, origen)
    select i.cuenta_id, i.canal, lower(btrim(i.valor)), 'pidió BAJA', 'crm' from crm.identidades i
    where i.contacto_id = new.id and i.canal in ('correo', 'telefono', 'whatsapp', 'instagram', 'facebook')
    on conflict do nothing;
  end if;
  return new;
end $$;
create trigger baja_a_supresion after update of baja_en on crm.contactos for each row execute function privado.baja_a_supresion();

-- ───── pausas y alarmas ─────
create table crm.pausas (
  id            uuid primary key default gen_random_uuid(),
  cuenta_id     uuid not null references crm.cuentas(id) on delete cascade,
  alcance       text not null check (alcance in ('correo', 'anuncios', 'publicacion', 'linkedin')),
  motivo        text not null,
  detalle       jsonb not null default '{}'::jsonb,
  creada_en     timestamptz not null default now(),
  levantada_en  timestamptz,
  levantada_por uuid references auth.users(id) on delete set null
);
create unique index pausas_una_activa on crm.pausas (cuenta_id, alcance) where levantada_en is null;
select privado.proteger_tabla('pausas');

create table crm.alarmas (
  id           uuid primary key default gen_random_uuid(),
  cuenta_id    uuid not null references crm.cuentas(id) on delete cascade,
  tipo         text not null,   -- queja_spam, pausa_correo, error_repetido, restriccion, tope_anuncios, gasto_claude, credencial, autenticacion_correo
  agente       text,
  titulo       text not null,
  detalle      jsonb not null default '{}'::jsonb,
  creada_en    timestamptz not null default now(),
  avisada_en   timestamptz,
  atendida_en  timestamptz,
  atendida_por uuid references auth.users(id) on delete set null
);
create index on crm.alarmas (cuenta_id, atendida_en, creada_en desc);
select privado.proteger_tabla('alarmas');

insert into public.notification_rules (event, channel, enabled)
select e, 'in_app', true from unnest(array['alarma', 'resumen_diario', 'respuesta_correo', 'cola_nueva']) e
where not exists (select 1 from public.notification_rules r where r.event = e and r.channel = 'in_app');

/** Alarma inmediata. No repite la misma (cuenta, tipo, agente) mientras siga sin atender. */
create or replace function privado.alarmar(p_cuenta uuid, p_tipo text, p_agente text, p_titulo text, p_detalle jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  select id into v_id from crm.alarmas where cuenta_id = p_cuenta and tipo = p_tipo and agente is not distinct from p_agente and atendida_en is null limit 1;
  if v_id is not null then return null; end if;
  insert into crm.alarmas (cuenta_id, tipo, agente, titulo, detalle) values (p_cuenta, p_tipo, p_agente, p_titulo, coalesce(p_detalle, '{}'::jsonb)) returning id into v_id;
  perform privado.crm_avisar(p_cuenta, 'alarma', 'Alarma: ' || p_titulo, nullif(p_detalle->>'texto', ''), '/admin/cola');
  return v_id;
end $$;
/** Pausa todo un alcance (por ejemplo, el envío de correo). Solo una persona la levanta. */
create or replace function privado.pausar(p_cuenta uuid, p_alcance text, p_motivo text, p_detalle jsonb default '{}'::jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  insert into crm.pausas (cuenta_id, alcance, motivo, detalle) values (p_cuenta, p_alcance, p_motivo, coalesce(p_detalle, '{}'::jsonb))
  on conflict do nothing;
  if not found then return false; end if;
  perform privado.alarmar(p_cuenta, 'pausa_' || p_alcance, p_alcance, 'Se pausó ' || p_alcance || ': ' || p_motivo, p_detalle);
  return true;
end $$;
create or replace function privado.en_pausa(p_cuenta uuid, p_alcance text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from crm.pausas where cuenta_id = p_cuenta and alcance = p_alcance and levantada_en is null)
$$;

-- ───── otros ajustes aditivos ─────
alter table crm.actividades drop constraint actividades_origen_check;
alter table crm.actividades add constraint actividades_origen_check
  check (origen in ('propuestas', 'meta', 'publicador', 'manual', 'sistema', 'agente', 'correo'));
alter table crm.contactos add column origen text;
alter table crm.identidades drop constraint identidades_canal_check;
alter table crm.identidades add constraint identidades_canal_check
  check (canal in ('correo', 'telefono', 'instagram', 'facebook', 'whatsapp', 'portal', 'linkedin'));

-- Archivos de los agentes (hojas de visita, pruebas). Privado; cada quien lee lo de su cuenta.
insert into storage.buckets (id, name, public, file_size_limit) values ('agentes', 'agentes', false, 20971520) on conflict (id) do nothing;
create policy "agentes: leer lo de mi cuenta" on storage.objects for select to authenticated
  using (bucket_id = 'agentes' and (select privado.es_miembro(((storage.foldername(name))[1])::uuid)));
create policy "agentes: subir pruebas a mi cuenta" on storage.objects for insert to authenticated
  with check (bucket_id = 'agentes' and (storage.foldername(name))[2] = 'pruebas'
              and (select privado.es_miembro(((storage.foldername(name))[1])::uuid)));

-- ───── el reloj de los agentes ─────
create or replace function privado.despertar_agente(p_agente text, p_cuerpo jsonb default '{}'::jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_url text; v_secreto text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
  v_secreto := privado.secreto_interno();
  if v_url is null or v_secreto is null then return; end if;
  perform net.http_post(
    url := v_url || '/functions/v1/agentes/correr',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-interno', v_secreto),
    body := coalesce(p_cuerpo, '{}'::jsonb) || jsonb_build_object('agente', p_agente), timeout_milliseconds := 150000);
exception when others then
  raise warning 'agentes: no se pudo despertar %: %', p_agente, sqlerrm;
end $$;
revoke all on function privado.despertar_agente(text, jsonb) from public, anon, authenticated;

-- ───── tablas que se capturan a mano desde /admin (cada migración registra las suyas) ─────
create table privado.admin_tablas (tabla text primary key, columnas text[] not null, orden text not null default 'creado_en desc');
revoke all on privado.admin_tablas from public, anon, authenticated;
insert into privado.admin_tablas values ('proyectos', array['nombre', 'bundle', 'estado', 'mensualidad', 'inicio_en', 'notas'], 'creado_en desc');

create or replace function public.crm_admin_lista(p_cuenta uuid, p_tabla text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare t privado.admin_tablas; v jsonb;
begin
  perform privado.exigir_miembro(p_cuenta);
  select * into t from privado.admin_tablas where tabla = p_tabla;
  if t.tabla is null then raise exception 'tabla no permitida'; end if;
  execute format('select coalesce(jsonb_agg(to_jsonb(x) order by %s), ''[]''::jsonb) from crm.%I x where cuenta_id = $1',
    (select string_agg('x.' || quote_ident(split_part(btrim(o), ' ', 1)) || case when o like '% desc' then ' desc' else '' end, ', ')
     from unnest(string_to_array(t.orden, ',')) o), t.tabla) into v using p_cuenta;
  return v;
end $$;

create or replace function public.crm_admin_guardar(p_cuenta uuid, p_tabla text, p_fila jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t privado.admin_tablas; v_cols text; v_id uuid := nullif(p_fila->>'id', '')::uuid;
begin
  perform privado.exigir_miembro(p_cuenta);
  select * into t from privado.admin_tablas where tabla = p_tabla;
  if t.tabla is null then raise exception 'tabla no permitida'; end if;
  select string_agg(quote_ident(c), ', ') into v_cols from unnest(t.columnas) c where p_fila ? c;
  if v_cols is null then raise exception 'no hay nada que guardar'; end if;
  if v_id is null then
    execute format('insert into crm.%I (cuenta_id, %s) select $1, %s from jsonb_populate_record(null::crm.%I, $2) returning id', t.tabla, v_cols, v_cols, t.tabla)
      into v_id using p_cuenta, p_fila;
  else
    execute format('update crm.%I set (%s) = (select %s from jsonb_populate_record(null::crm.%I, $2)) where id = $3 and cuenta_id = $1 returning id',
      t.tabla, v_cols || ', cuenta_id', v_cols || ', $1', t.tabla) into v_id using p_cuenta, p_fila, v_id;
    if v_id is null then raise exception 'no existe'; end if;
  end if;
  return v_id;
end $$;

-- ───── la cola, para el portal ─────
create or replace function public.crm_cola(p_cuenta uuid, p_agente text default null, p_estado text default 'pendiente', p_limite integer default 100)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(f order by (f->>'vence_en') nulls last, f->>'creada_en'), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', a.id, 'tipo', a.tipo, 'estado', a.estado, 'modo', a.modo, 'lote', a.lote,
      'agente', coalesce(a.agente, case a.tipo when 'respuesta' then 'mensajes' else 'publicador' end),
      'resumen', a.resumen, 'motivo', a.motivo, 'vista_previa', a.vista_previa, 'contenido', a.contenido,
      'vence_en', a.vence_en, 'creada_en', a.creada_en, 'decidida_en', a.decidida_en, 'ejecutada_en', a.ejecutada_en, 'resultado', a.resultado,
      'mensaje', (select jsonb_build_object('id', m.id, 'texto', m.texto, 'conversacion', m.conversacion_id, 'canal', v.canal, 'contacto', k.nombre,
                    'pregunta', (select e.texto from crm.mensajes e where e.conversacion_id = v.id and e.direccion = 'entrante' order by e.creado_en desc limit 1))
                  from crm.mensajes m join crm.conversaciones v on v.id = m.conversacion_id join crm.contactos k on k.id = v.contacto_id where m.id = a.mensaje_id),
      'pieza', (select jsonb_build_object('id', p.id, 'nombre', p.nombre, 'fecha', p.fecha, 'redes', p.redes, 'tema', p.tema, 'ruta', p.ruta,
                  'texto', coalesce(p.texto, p.texto_propuesto), 'aviso', p.aviso, 'extra', to_jsonb(p) - array['texto', 'texto_propuesto', 'huella'])
                from crm.piezas p where p.id = a.pieza_id)) as f
    from crm.aprobaciones a
    where a.cuenta_id = p_cuenta and a.estado = coalesce(p_estado, 'pendiente')
      and (p_agente is null or coalesce(a.agente, case a.tipo when 'respuesta' then 'mensajes' else 'publicador' end) = p_agente)
    order by a.creada_en desc limit greatest(1, least(coalesce(p_limite, 100), 300))) t
$$;

/** Aprobar, editar o descartar. Lo que ya existía (respuestas y piezas) sigue pasando por crm_decidir. */
create or replace function public.crm_cola_decidir(p_aprobacion uuid, p_decision text, p_contenido jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a crm.aprobaciones; v_editable jsonb; v_para text;
begin
  if p_decision not in ('aprobar', 'editar', 'descartar') then raise exception 'decisión desconocida'; end if;
  select * into a from crm.aprobaciones where id = p_aprobacion for update;
  if a.id is null then raise exception 'no existe'; end if;
  perform privado.exigir_miembro(a.cuenta_id);
  if a.estado <> 'pendiente' then return jsonb_build_object('error', 'ya_decidida', 'estado', a.estado); end if;

  if a.tipo in ('respuesta', 'publicacion') then
    if p_decision = 'editar' then
      if a.tipo = 'publicacion' then update crm.piezas set texto = nullif(btrim(p_contenido->>'texto'), '') where id = a.pieza_id;
      else update crm.mensajes set texto = coalesce(nullif(btrim(p_contenido->>'texto'), ''), texto), autor = 'persona' where id = a.mensaje_id; end if;
      return jsonb_build_object('ok', true);
    end if;
    return public.crm_decidir(p_aprobacion, p_decision = 'aprobar', p_contenido->>'texto');
  end if;

  -- Solo se pueden editar los campos que el agente marcó como editables, y solo con texto.
  if p_contenido is not null and p_decision in ('aprobar', 'editar') then
    select coalesce(jsonb_object_agg(e.key, to_jsonb(p_contenido->>e.key)), '{}'::jsonb) into v_editable
    from jsonb_each(coalesce(a.contenido->'editable', '{}'::jsonb)) e where p_contenido ? e.key and jsonb_typeof(p_contenido->e.key) = 'string';
    if v_editable <> '{}'::jsonb then
      a.contenido := jsonb_set(a.contenido, '{editable}', (a.contenido->'editable') || v_editable) || jsonb_build_object('editado', true);
      update crm.aprobaciones set contenido = a.contenido where id = a.id;
    end if;
  end if;
  if p_decision = 'editar' then return jsonb_build_object('ok', true); end if;

  if p_decision = 'aprobar' then
    v_para := nullif(a.contenido->>'para', '');
    if v_para is not null and privado.suprimido(a.cuenta_id, coalesce(a.contenido->>'canal', 'correo'), v_para) then
      update crm.aprobaciones set estado = 'vencida', motivo = 'está en la lista de supresión' where id = a.id;
      return jsonb_build_object('error', 'suprimido');
    end if;
    if a.vence_en is not null and a.vence_en <= now() then
      update crm.aprobaciones set estado = 'vencida', motivo = 'se venció antes de aprobarse' where id = a.id;
      return jsonb_build_object('error', 'vencida');
    end if;
  end if;

  perform set_config('crm.por_la_cola', 'si', true);
  update crm.aprobaciones set estado = case when p_decision = 'aprobar' then 'aprobada' else 'rechazada' end,
    decidida_por = (select auth.uid()), decidida_en = now() where id = a.id;
  perform set_config('crm.por_la_cola', '', true);
  perform privado.despertar_agente(a.agente, jsonb_build_object('paso', 'ejecutar', 'aprobacion', a.id, 'cuenta', a.cuenta_id));
  return jsonb_build_object('ok', true);
end $$;

-- Los tipos nuevos solo se aprueban o descartan por crm_cola_decidir: ni crm_decidir ni una Edge Function pueden hacerlo.
create or replace function privado.cola_solo_por_su_puerta() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.tipo not in ('respuesta', 'publicacion') and new.estado in ('aprobada', 'rechazada') and old.estado is distinct from new.estado
     and coalesce(current_setting('crm.por_la_cola', true), '') <> 'si' then
    raise exception 'esta aprobación se decide desde la cola' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger cola_solo_por_su_puerta before update of estado on crm.aprobaciones for each row execute function privado.cola_solo_por_su_puerta();

create or replace function public.crm_agentes(p_cuenta uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform privado.exigir_miembro(p_cuenta);
  return jsonb_build_object(
    'agentes', (select coalesce(jsonb_agg(jsonb_build_object(
        'agente', c.agente, 'modo', c.modo, 'modo_efectivo', privado.modo_efectivo(p_cuenta, c.agente), 'topes', c.topes, 'horarios', c.horarios,
        'modelo', c.modelo, 'modelo_rapido', c.modelo_rapido,
        'pendientes', (select count(*) from crm.aprobaciones a where a.cuenta_id = p_cuenta and a.agente = c.agente and a.estado = 'pendiente'),
        'gasto_mes_usd', (select coalesce(sum(r.costo_usd), 0) from crm.agente_corridas r where r.cuenta_id = p_cuenta and r.agente = c.agente
                          and r.inicio >= date_trunc('month', now() at time zone 'America/Mazatlan') at time zone 'America/Mazatlan'),
        'ultima', (select jsonb_build_object('inicio', r.inicio, 'fin', r.fin, 'resultado', r.resultado, 'paso', r.paso, 'simulado', r.simulado,
                     'errores', r.errores, 'detalle', r.detalle)
                   from crm.agente_corridas r where r.cuenta_id = p_cuenta and r.agente = c.agente order by r.inicio desc limit 1)) order by c.agente), '[]'::jsonb)
      from crm.config_agentes c where c.cuenta_id = p_cuenta),
    'pausas', (select coalesce(jsonb_agg(to_jsonb(p) order by p.creada_en desc), '[]'::jsonb) from crm.pausas p where p.cuenta_id = p_cuenta and p.levantada_en is null),
    'alarmas', (select coalesce(jsonb_agg(to_jsonb(l) order by l.creada_en desc), '[]'::jsonb) from crm.alarmas l where l.cuenta_id = p_cuenta and l.atendida_en is null),
    'montajes', (select count(*) from crm.proyectos where cuenta_id = p_cuenta and estado = 'montaje'),
    'reloj', coalesce((select encendido from crm.reloj_agentes where cuenta_id = p_cuenta), false),
    'soy_dueno', privado.es_dueno(p_cuenta));
end $$;

create or replace function public.crm_agente_modo(p_cuenta uuid, p_agente text, p_modo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exigir_dueno(p_cuenta);
  update crm.config_agentes set modo = p_modo, actualizado_por = (select auth.uid()) where cuenta_id = p_cuenta and agente = p_agente;
  if not found then raise exception 'no existe el agente'; end if;
  insert into crm.actividades (cuenta_id, tipo, origen, titulo, detalle)
  values (p_cuenta, 'agente_modo', 'manual', 'Agente ' || p_agente || ' pasó a ' || p_modo, jsonb_build_object('agente', p_agente, 'modo', p_modo));
  return jsonb_build_object('ok', true, 'modo_efectivo', privado.modo_efectivo(p_cuenta, p_agente));
end $$;

/** Cambia topes u horarios. Solo acepta llaves que ya existen en la configuración. */
create or replace function public.crm_agente_ajustes(p_cuenta uuid, p_agente text, p_topes jsonb default null, p_horarios jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v crm.config_agentes;
begin
  perform privado.exigir_dueno(p_cuenta);
  update crm.config_agentes c set
    topes = c.topes || coalesce((select jsonb_object_agg(key, value) from jsonb_each(coalesce(p_topes, '{}'::jsonb)) where c.topes ? key), '{}'::jsonb),
    horarios = c.horarios || coalesce((select jsonb_object_agg(key, value) from jsonb_each(coalesce(p_horarios, '{}'::jsonb)) where c.horarios ? key), '{}'::jsonb),
    actualizado_por = (select auth.uid())
  where cuenta_id = p_cuenta and agente = p_agente returning * into v;
  return jsonb_build_object('topes', v.topes, 'horarios', v.horarios);
end $$;

create or replace function public.crm_levantar_pausa(p_pausa uuid) returns void language plpgsql security definer set search_path = '' as $$
declare p crm.pausas;
begin
  select * into p from crm.pausas where id = p_pausa;
  perform privado.exigir_dueno(p.cuenta_id);
  update crm.pausas set levantada_en = now(), levantada_por = (select auth.uid()) where id = p_pausa and levantada_en is null;
  insert into crm.actividades (cuenta_id, tipo, origen, titulo, detalle)
  values (p.cuenta_id, 'pausa_levantada', 'manual', 'Se levantó la pausa de ' || p.alcance, jsonb_build_object('motivo', p.motivo));
end $$;

create or replace function public.crm_atender_alarma(p_alarma uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v_cuenta uuid;
begin
  select cuenta_id into v_cuenta from crm.alarmas where id = p_alarma;
  perform privado.exigir_miembro(v_cuenta);
  update crm.alarmas set atendida_en = now(), atendida_por = (select auth.uid()) where id = p_alarma and atendida_en is null;
end $$;

/** Corrida a mano desde el portal. Siempre en simulado: no toca ninguna API externa. */
create or replace function public.crm_agente_correr(p_cuenta uuid, p_agente text, p_paso text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exigir_dueno(p_cuenta);
  if not exists (select 1 from crm.config_agentes where cuenta_id = p_cuenta and agente = p_agente) then raise exception 'no existe el agente'; end if;
  perform privado.despertar_agente(p_agente, jsonb_strip_nulls(jsonb_build_object('cuenta', p_cuenta, 'simulado', true, 'manual', true, 'paso', p_paso)));
  return jsonb_build_object('ok', true);
end $$;

do $$ declare f text; begin
  foreach f in array array['crm_admin_lista(uuid, text)', 'crm_admin_guardar(uuid, text, jsonb)', 'crm_cola(uuid, text, text, integer)',
    'crm_cola_decidir(uuid, text, jsonb)', 'crm_agentes(uuid)', 'crm_agente_modo(uuid, text, text)', 'crm_agente_ajustes(uuid, text, jsonb, jsonb)',
    'crm_levantar_pausa(uuid)', 'crm_atender_alarma(uuid)', 'crm_agente_correr(uuid, text, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ───── el reloj: los agentes no corren solos hasta que el dueño lo enciende ─────
-- Lo que nace de una decisión tuya (aprobar algo, una respuesta que llega, una corrida simulada) corre siempre.
create table crm.reloj_agentes (
  cuenta_id     uuid primary key references crm.cuentas(id) on delete cascade,
  encendido     boolean not null default false,
  cambiado_en   timestamptz not null default now(),
  cambiado_por  uuid references auth.users(id) on delete set null
);
select privado.proteger_tabla('reloj_agentes');
create or replace function public.crm_reloj(p_cuenta uuid, p_encendido boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exigir_dueno(p_cuenta);
  insert into crm.reloj_agentes (cuenta_id, encendido, cambiado_por) values (p_cuenta, p_encendido, (select auth.uid()))
  on conflict (cuenta_id) do update set encendido = excluded.encendido, cambiado_en = now(), cambiado_por = excluded.cambiado_por;
  insert into crm.actividades (cuenta_id, tipo, origen, titulo) values (p_cuenta, 'agentes_reloj', 'manual', case when p_encendido then 'Se encendió el reloj de los agentes' else 'Se apagó el reloj de los agentes' end);
  return jsonb_build_object('encendido', p_encendido);
end $$;

-- ───── lo que el jefe de turno deja escrito (resumen diario y tablero semanal) ─────
create table crm.resumenes (
  id         uuid primary key default gen_random_uuid(),
  cuenta_id  uuid not null references crm.cuentas(id) on delete cascade,
  tipo       text not null check (tipo in ('diario', 'semanal')),
  fecha      date not null,
  titular    text not null,
  texto      text not null,
  datos      jsonb not null default '{}'::jsonb,
  simulado   boolean not null default false,
  enviado_en timestamptz,
  creado_en  timestamptz not null default now(),
  unique (cuenta_id, tipo, fecha, simulado)
);
select privado.proteger_tabla('resumenes');

create or replace function public.crm_turno(p_cuenta uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform privado.exigir_miembro(p_cuenta);
  return jsonb_build_object(
    'alarmas', (select coalesce(jsonb_agg(to_jsonb(l) order by l.creada_en desc), '[]'::jsonb) from crm.alarmas l where l.cuenta_id = p_cuenta and l.atendida_en is null),
    'pausas', (select coalesce(jsonb_agg(to_jsonb(p) order by p.creada_en desc), '[]'::jsonb) from crm.pausas p where p.cuenta_id = p_cuenta and p.levantada_en is null),
    'resumen', (select to_jsonb(r) from crm.resumenes r where r.cuenta_id = p_cuenta and r.fecha >= (now() at time zone 'America/Mazatlan')::date - 1
                order by r.fecha desc, r.creado_en desc limit 1),
    'reloj', coalesce((select encendido from crm.reloj_agentes where cuenta_id = p_cuenta), false),
    'soy_dueno', privado.es_dueno(p_cuenta));
end $$;

-- Una alarma nueva despierta al jefe de turno en ese momento.
create or replace function privado.alarma_avisar() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform privado.despertar_agente('jefe', jsonb_build_object('paso', 'alarmas', 'cuenta', new.cuenta_id));
  return new;
end $$;
create trigger alarma_avisar after insert on crm.alarmas for each row execute function privado.alarma_avisar();

-- Alta a mano en la lista de supresión (por ejemplo, alguien que te pidió por teléfono que no le escribas).
create or replace function public.crm_suprimir(p_cuenta uuid, p_canal text, p_valor text, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exigir_miembro(p_cuenta);
  perform privado.suprimir(p_cuenta, p_canal, p_valor, coalesce(nullif(btrim(p_motivo), ''), 'a mano'), 'portal');
end $$;

-- Lo que dejan las corridas simuladas se puede borrar de un golpe. Cada migración registra sus tablas.
create table privado.tablas_simuladas (orden serial primary key, tabla text not null unique, condicion text not null default 'simulado');
revoke all on privado.tablas_simuladas from public, anon, authenticated;
insert into privado.tablas_simuladas (tabla) values ('resumenes'), ('agente_corridas');
create or replace function public.crm_limpiar_simulados(p_cuenta uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare t record; n integer; v jsonb := '{}'::jsonb;
begin
  perform privado.exigir_dueno(p_cuenta);
  for t in select * from privado.tablas_simuladas order by orden desc loop
    execute format('delete from crm.%I where cuenta_id = $1 and %s', t.tabla, t.condicion) using p_cuenta;
    get diagnostics n = row_count;
    v := v || jsonb_build_object(t.tabla, n);
  end loop;
  delete from crm.aprobaciones where cuenta_id = p_cuenta and modo = 'simulado';
  get diagnostics n = row_count;
  return v || jsonb_build_object('aprobaciones', n);
end $$;

do $$ declare f text; begin
  foreach f in array array['crm_reloj(uuid, boolean)', 'crm_turno(uuid)', 'crm_suprimir(uuid, text, text, text)', 'crm_limpiar_simulados(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Las tablas que el portal escucha en vivo.
alter publication supabase_realtime add table crm.alarmas, crm.pausas, crm.agente_corridas;
