-- CRM de Swells, fase 1. Esquema nuevo `crm`: todo lleva cuenta_id y RLS aísla por cuenta.
-- Cambios a lo que ya existía: ninguno en tablas, políticas ni datos. Solo se agregan (más abajo)
-- dos disparadores sobre propuestas/propuesta_invitados y cinco filas en notification_rules.

create schema crm;
grant usage on schema crm to authenticated, service_role;
grant usage on schema privado to service_role;

-- ---------- cuentas ----------
create table crm.cuentas (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,40}$'),
  nombre     text not null,
  client_id  uuid references public.clients(id) on delete set null, -- vacío para Swells
  principal  boolean not null default false,                        -- la cuenta dueña de las propuestas
  config     jsonb not null default '{}'::jsonb,
  creada_en  timestamptz not null default now()
);
create unique index cuentas_una_principal on crm.cuentas (principal) where principal;

create table crm.cuenta_miembros (
  cuenta_id uuid not null references crm.cuentas(id) on delete cascade,
  user_id   uuid not null references auth.users(id) on delete cascade,
  rol       text not null default 'dueno' check (rol in ('dueno', 'equipo')),
  creado_en timestamptz not null default now(),
  primary key (cuenta_id, user_id)
);
create index cuenta_miembros_user on crm.cuenta_miembros (user_id);

create function privado.es_miembro(p_cuenta uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from crm.cuenta_miembros m
                 where m.cuenta_id = p_cuenta and m.user_id = (select auth.uid()))
$$;

-- ---------- contactos ----------
create table crm.contactos (
  id             uuid primary key default gen_random_uuid(),
  cuenta_id      uuid not null references crm.cuentas(id) on delete cascade,
  nombre         text not null,
  client_id      uuid references public.clients(id) on delete set null,
  baja_en        timestamptz,            -- escribió BAJA: no se le manda nada más
  notas          text,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index contactos_cuenta on crm.contactos (cuenta_id, lower(nombre));

create table crm.identidades (
  id         uuid primary key default gen_random_uuid(),
  cuenta_id  uuid not null references crm.cuentas(id) on delete cascade,
  contacto_id uuid not null references crm.contactos(id) on delete cascade,
  canal      text not null check (canal in ('correo', 'telefono', 'instagram', 'facebook', 'whatsapp', 'portal')),
  valor      text not null check (valor = btrim(valor) and valor <> ''
                                  and (canal not in ('correo', 'portal') or valor = lower(valor))),
  nombre_visible text,
  creado_en  timestamptz not null default now(),
  unique (cuenta_id, canal, valor)       -- aquí se evita el duplicado
);
create index identidades_contacto on crm.identidades (contacto_id);

-- ---------- oportunidades ----------
create table crm.oportunidades (
  id             uuid primary key default gen_random_uuid(),
  cuenta_id      uuid not null references crm.cuentas(id) on delete cascade,
  titulo         text not null,
  etapa          text not null default 'nueva'
                 check (etapa in ('nueva', 'vista', 'en_conversacion', 'ganada', 'perdida')),
  propuesta_slug text references public.propuestas(slug) on update cascade on delete set null,
  monto          numeric(12,2),
  moneda         text not null default 'MXN',
  etapa_desde    timestamptz not null default now(),
  cerrada_en     timestamptz,
  creada_en      timestamptz not null default now(),
  unique (cuenta_id, propuesta_slug)
);
create index oportunidades_etapa on crm.oportunidades (cuenta_id, etapa);
create index oportunidades_slug on crm.oportunidades (propuesta_slug);

create table crm.oportunidad_contactos (
  oportunidad_id uuid not null references crm.oportunidades(id) on delete cascade,
  contacto_id    uuid not null references crm.contactos(id) on delete cascade,
  cuenta_id      uuid not null references crm.cuentas(id) on delete cascade,
  principal      boolean not null default false,
  primary key (oportunidad_id, contacto_id)
);
create index oportunidad_contactos_contacto on crm.oportunidad_contactos (contacto_id);

-- ---------- conversaciones y mensajes (un solo motor para todos los canales) ----------
create table crm.conversaciones (
  id                uuid primary key default gen_random_uuid(),
  cuenta_id         uuid not null references crm.cuentas(id) on delete cascade,
  contacto_id       uuid not null references crm.contactos(id) on delete cascade,
  canal             text not null check (canal in ('instagram', 'facebook', 'whatsapp', 'correo', 'portal')),
  tipo              text not null default 'mensaje' check (tipo in ('mensaje', 'comentario')),
  id_externo        text not null,       -- mensajes: id de la persona en el canal; comentarios: id de la publicación + persona
  estado            text not null default 'abierta' check (estado in ('abierta', 'espera_persona', 'cerrada')),
  asunto            text,
  ultimo_entrante_en timestamptz,        -- de aquí sale la ventana de 24 horas
  ultimo_mensaje_en timestamptz,
  seguimientos      integer not null default 0 check (seguimientos between 0 and 2),
  siguiente_seguimiento_en timestamptz,
  creada_en         timestamptz not null default now(),
  unique (cuenta_id, canal, tipo, id_externo)
);
create index conversaciones_contacto on crm.conversaciones (contacto_id);
create index conversaciones_recientes on crm.conversaciones (cuenta_id, ultimo_mensaje_en desc);

create table crm.mensajes (
  id              uuid primary key default gen_random_uuid(),
  cuenta_id       uuid not null references crm.cuentas(id) on delete cascade,
  conversacion_id uuid not null references crm.conversaciones(id) on delete cascade,
  direccion       text not null check (direccion in ('entrante', 'saliente')),
  autor           text not null check (autor in ('contacto', 'ia', 'persona', 'sistema')),
  texto           text not null default '',
  adjuntos        jsonb not null default '[]'::jsonb,
  id_externo      text,
  responde_a      text,                  -- id externo del comentario o mensaje al que contesta
  estado          text not null default 'recibido'
                  check (estado in ('recibido', 'borrador', 'por_enviar', 'enviado', 'error', 'descartado')),
  error           text,
  creado_en       timestamptz not null default now(),
  enviado_en      timestamptz
);
create index mensajes_conversacion on crm.mensajes (conversacion_id, creado_en);
create unique index mensajes_externo on crm.mensajes (cuenta_id, id_externo) where id_externo is not null;
create index mensajes_por_enviar on crm.mensajes (creado_en) where estado = 'por_enviar';

-- ---------- actividades (la línea de tiempo) ----------
create table crm.actividades (
  id              uuid primary key default gen_random_uuid(),
  cuenta_id       uuid not null references crm.cuentas(id) on delete cascade,
  tipo            text not null,
  origen          text not null default 'sistema' check (origen in ('propuestas', 'meta', 'publicador', 'manual', 'sistema')),
  titulo          text not null,
  detalle         jsonb not null default '{}'::jsonb,
  contacto_id     uuid references crm.contactos(id) on delete cascade,
  oportunidad_id  uuid references crm.oportunidades(id) on delete cascade,
  conversacion_id uuid references crm.conversaciones(id) on delete set null,
  ocurrio_en      timestamptz not null default now()
);
create index actividades_contacto on crm.actividades (contacto_id, ocurrio_en desc);
create index actividades_oportunidad on crm.actividades (oportunidad_id, ocurrio_en desc);
create index actividades_cuenta on crm.actividades (cuenta_id, ocurrio_en desc);

-- ---------- aprobaciones: nada sale sin esto, salvo lo marcado como seguro ----------
create table crm.aprobaciones (
  id           uuid primary key default gen_random_uuid(),
  cuenta_id    uuid not null references crm.cuentas(id) on delete cascade,
  tipo         text not null check (tipo in ('respuesta', 'publicacion')),
  estado       text not null default 'pendiente'
               check (estado in ('pendiente', 'aprobada', 'rechazada', 'vencida')),
  mensaje_id   uuid references crm.mensajes(id) on delete cascade,
  resumen      text not null,
  motivo       text,                     -- por qué no salió sola
  vence_en     timestamptz,              -- respuestas: fin de la ventana de 24 horas
  decidida_por uuid references auth.users(id) on delete set null,
  decidida_en  timestamptz,
  creada_en    timestamptz not null default now()
);
create index aprobaciones_pendientes on crm.aprobaciones (cuenta_id, creada_en) where estado = 'pendiente';

-- ---------- seguridad: los miembros leen su cuenta; escribir pasa por funciones ----------
do $$
declare t text;
begin
  foreach t in array array['cuentas', 'cuenta_miembros', 'contactos', 'identidades', 'oportunidades',
    'oportunidad_contactos', 'conversaciones', 'mensajes', 'actividades', 'aprobaciones'] loop
    execute format('alter table crm.%I enable row level security', t);
    execute format('revoke all on crm.%I from public, anon, authenticated', t);
    execute format('grant select on crm.%I to authenticated', t);
    execute format('grant all on crm.%I to service_role', t);
    execute format('create policy "miembros: leer" on crm.%I for select to authenticated using ((select privado.es_miembro(%s)))',
                   t, case when t = 'cuentas' then 'id' else 'cuenta_id' end);
  end loop;
end $$;
revoke all on function privado.es_miembro(uuid) from public, anon;
grant execute on function privado.es_miembro(uuid) to authenticated, service_role;

-- ---------- avisos: usa notifications y notification_rules, que ya existían ----------
insert into public.notification_rules (event, channel) values
  ('propuesta_creada', 'in_app'), ('propuesta_abierta', 'in_app'), ('propuesta_comentario', 'in_app'),
  ('propuesta_aceptada', 'in_app'), ('propuesta_rechazada', 'in_app')
on conflict (event, channel) do nothing;

-- Un aviso por miembro de la cuenta, solo si la regla del evento está encendida.
create function privado.crm_avisar(p_cuenta uuid, p_evento text, p_titulo text, p_cuerpo text, p_liga text)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, type, title, body, link)
  select m.user_id, p_evento, p_titulo, p_cuerpo, p_liga
  from crm.cuenta_miembros m
  where m.cuenta_id = p_cuenta
    and exists (select 1 from public.notification_rules r
                where r.event = p_evento and r.channel = 'in_app' and r.enabled)
$$;

-- ¿Este correo es de alguien del equipo? Sus visitas no cuentan como del cliente.
create function privado.crm_es_interno(p_cuenta uuid, p_correo text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from crm.cuenta_miembros m join auth.users u on u.id = m.user_id
                 where m.cuenta_id = p_cuenta and lower(u.email) = lower(p_correo))
$$;

-- Busca o crea el contacto de una identidad. Devuelve su id. No duplica: el índice único manda.
create function privado.crm_contacto_de(p_cuenta uuid, p_canal text, p_valor text, p_nombre text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_contacto uuid; v_valor text := btrim(p_valor);
begin
  if p_canal in ('correo', 'portal') then v_valor := lower(v_valor); end if;
  select contacto_id into v_contacto from crm.identidades
  where cuenta_id = p_cuenta and canal = p_canal and valor = v_valor;
  if v_contacto is not null then return v_contacto; end if;

  insert into crm.contactos (cuenta_id, nombre)
  values (p_cuenta, coalesce(nullif(btrim(p_nombre), ''), v_valor)) returning id into v_contacto;
  begin
    insert into crm.identidades (cuenta_id, contacto_id, canal, valor, nombre_visible)
    values (p_cuenta, v_contacto, p_canal, v_valor, nullif(btrim(p_nombre), ''));
  exception when unique_violation then -- otro proceso la creó al mismo tiempo
    delete from crm.contactos where id = v_contacto;
    select contacto_id into v_contacto from crm.identidades
    where cuenta_id = p_cuenta and canal = p_canal and valor = v_valor;
  end;
  return v_contacto;
end $$;

-- ---------- propuestas → CRM ----------
-- Lo que el portal no registraba: abrir, comentar, aceptar y rechazar. Tabla nueva que solo crece.
create table public.propuesta_eventos (
  id        bigint generated always as identity primary key,
  slug      text not null references public.propuestas(slug) on update cascade on delete cascade,
  tipo      text not null check (tipo in ('abierta', 'comentario', 'aceptada', 'rechazada')),
  correo    text not null,
  texto     text check (texto is null or char_length(texto) <= 2000),
  creado_en timestamptz not null default now()
);
create index propuesta_eventos_slug on public.propuesta_eventos (slug, creado_en);
create unique index propuesta_eventos_una_respuesta on public.propuesta_eventos (slug)
  where tipo in ('aceptada', 'rechazada');
alter table public.propuesta_eventos enable row level security;
revoke all on public.propuesta_eventos from public, anon, authenticated;
grant all on public.propuesta_eventos to service_role;

create function privado.crm_alta_propuesta(p_slug text, p_avisar boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_cuenta uuid; v_op uuid; p public.propuestas;
begin
  select id into v_cuenta from crm.cuentas where principal;
  if v_cuenta is null then return null; end if;
  select * into p from public.propuestas where slug = p_slug;
  insert into crm.oportunidades (cuenta_id, titulo, propuesta_slug, creada_en, etapa_desde)
  values (v_cuenta, p.cliente, p.slug, p.creada_en, p.creada_en)
  on conflict (cuenta_id, propuesta_slug) do nothing returning id into v_op;
  if v_op is null then
    return (select id from crm.oportunidades where cuenta_id = v_cuenta and propuesta_slug = p_slug);
  end if;
  insert into crm.actividades (cuenta_id, tipo, origen, titulo, detalle, oportunidad_id, ocurrio_en)
  values (v_cuenta, 'propuesta_creada', 'propuestas', 'Propuesta creada: ' || p.cliente,
          jsonb_build_object('slug', p.slug), v_op, p.creada_en);
  if p_avisar then
    perform privado.crm_avisar(v_cuenta, 'propuesta_creada', 'Propuesta creada', p.cliente, '/studio/crm/oportunidades/' || v_op);
  end if;
  return v_op;
end $$;

create function privado.crm_alta_invitado(p_slug text, p_correo text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_cuenta uuid; v_op uuid; v_contacto uuid; v_primero boolean; v_cliente text;
begin
  select id into v_cuenta from crm.cuentas where principal;
  if v_cuenta is null or privado.crm_es_interno(v_cuenta, p_correo) then return null; end if;
  v_op := privado.crm_alta_propuesta(p_slug, false);
  select cliente into v_cliente from public.propuestas where slug = p_slug;
  v_primero := not exists (select 1 from crm.oportunidad_contactos where oportunidad_id = v_op);
  -- Los usuarios con contraseña entran con un correo inventado: es identidad del portal, no un correo real.
  v_contacto := privado.crm_contacto_de(
    v_cuenta, case when p_correo like '%@usuarios.swells.mx' then 'portal' else 'correo' end, p_correo,
    case when v_primero then v_cliente else split_part(p_correo, '@', 1) end);
  insert into crm.oportunidad_contactos (oportunidad_id, contacto_id, cuenta_id, principal)
  values (v_op, v_contacto, v_cuenta, v_primero) on conflict do nothing;
  return v_contacto;
end $$;

create function privado.crm_al_crear_propuesta() returns trigger
language plpgsql security definer set search_path = '' as $$
begin perform privado.crm_alta_propuesta(new.slug, true); return new; end $$;
create trigger crm_propuesta_creada after insert on public.propuestas
  for each row execute function privado.crm_al_crear_propuesta();

create function privado.crm_al_invitar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin perform privado.crm_alta_invitado(new.slug, new.correo); return new; end $$;
create trigger crm_invitado after insert on public.propuesta_invitados
  for each row execute function privado.crm_al_invitar();

-- Cada evento de una propuesta: actividad, etapa (solo avanza) y aviso.
create function privado.crm_al_evento_propuesta() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_cuenta uuid; v_op uuid; v_contacto uuid; v_nombre text; v_cliente text;
        v_etapa text; v_titulo text; v_tipo text := 'propuesta_' || new.tipo; v_avisar boolean := true;
begin
  select id into v_cuenta from crm.cuentas where principal;
  if v_cuenta is null or privado.crm_es_interno(v_cuenta, new.correo) then return new; end if;
  v_op := privado.crm_alta_propuesta(new.slug, false);
  v_contacto := privado.crm_alta_invitado(new.slug, new.correo);
  select nombre into v_nombre from crm.contactos where id = v_contacto;
  select cliente into v_cliente from public.propuestas where slug = new.slug;

  v_titulo := case new.tipo
    when 'abierta' then v_nombre || ' abrió la propuesta'
    when 'comentario' then v_nombre || ' comentó la propuesta'
    when 'aceptada' then v_nombre || ' aceptó la propuesta'
    else v_nombre || ' rechazó la propuesta' end;
  insert into crm.actividades (cuenta_id, tipo, origen, titulo, detalle, contacto_id, oportunidad_id, ocurrio_en)
  values (v_cuenta, v_tipo, 'propuestas', v_titulo,
          jsonb_strip_nulls(jsonb_build_object('slug', new.slug, 'texto', new.texto)), v_contacto, v_op, new.creado_en);

  v_etapa := case new.tipo when 'abierta' then 'vista' when 'comentario' then 'en_conversacion'
                           when 'aceptada' then 'ganada' else 'perdida' end;
  update crm.oportunidades o
  set etapa = v_etapa, etapa_desde = new.creado_en,
      cerrada_en = case when v_etapa in ('ganada', 'perdida') then new.creado_en end
  where o.id = v_op and o.etapa not in ('ganada', 'perdida')
    and array_position(array['nueva', 'vista', 'en_conversacion', 'ganada', 'perdida'], v_etapa)
      > array_position(array['nueva', 'vista', 'en_conversacion', 'ganada', 'perdida'], o.etapa);

  -- De las aperturas solo avisa la primera de cada persona.
  if new.tipo = 'abierta' then
    v_avisar := not exists (select 1 from public.propuesta_eventos e
                            where e.slug = new.slug and e.correo = new.correo and e.tipo = 'abierta' and e.id <> new.id);
  end if;
  if v_avisar then
    perform privado.crm_avisar(v_cuenta, v_tipo, v_titulo,
      coalesce(left(new.texto, 200), v_cliente), '/studio/crm/oportunidades/' || v_op);
  end if;
  return new;
end $$;
create trigger crm_evento_propuesta after insert on public.propuesta_eventos
  for each row execute function privado.crm_al_evento_propuesta();

-- ---------- lo que llama la página de la propuesta, con la sesión del invitado ----------
-- Registra la visita (una cada 30 minutos por persona) y devuelve lo que la página necesita pintar.
create function public.registrar_apertura(p_slug text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_correo text := privado.mi_correo();
begin
  if privado.estado(p_slug) <> 'vigente' then return null; end if;
  if not exists (select 1 from public.propuesta_eventos
                 where slug = p_slug and correo = v_correo and tipo = 'abierta'
                   and creado_en > now() - interval '30 minutes') then
    insert into public.propuesta_eventos (slug, tipo, correo) values (p_slug, 'abierta', v_correo);
  end if;
  return jsonb_build_object(
    'respuesta', (select jsonb_build_object('tipo', tipo, 'fecha', creado_en) from public.propuesta_eventos
                  where slug = p_slug and tipo in ('aceptada', 'rechazada')),
    'comentarios', coalesce((select jsonb_agg(jsonb_build_object('texto', texto, 'fecha', creado_en) order by creado_en)
                             from public.propuesta_eventos
                             where slug = p_slug and tipo = 'comentario' and correo = v_correo), '[]'::jsonb));
end $$;

create function public.comentar_propuesta(p_slug text, p_texto text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_correo text := privado.mi_correo(); v_texto text := btrim(coalesce(p_texto, ''));
begin
  if privado.estado(p_slug) <> 'vigente' then return jsonb_build_object('error', 'no_disponible'); end if;
  if v_texto = '' or char_length(v_texto) > 2000 then return jsonb_build_object('error', 'texto'); end if;
  if (select count(*) from public.propuesta_eventos
      where slug = p_slug and correo = v_correo and tipo = 'comentario'
        and creado_en > now() - interval '1 day') >= 20 then
    return jsonb_build_object('error', 'limite');
  end if;
  insert into public.propuesta_eventos (slug, tipo, correo, texto) values (p_slug, 'comentario', v_correo, v_texto);
  return jsonb_build_object('ok', true);
end $$;

-- Una sola respuesta por propuesta. Reabrirla es cosa del estudio (crm_reabrir).
create function public.responder_propuesta(p_slug text, p_respuesta text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_correo text := privado.mi_correo(); v_ya text;
begin
  if privado.estado(p_slug) <> 'vigente' then return jsonb_build_object('error', 'no_disponible'); end if;
  if p_respuesta not in ('aceptada', 'rechazada') then return jsonb_build_object('error', 'respuesta'); end if;
  insert into public.propuesta_eventos (slug, tipo, correo) values (p_slug, p_respuesta, v_correo)
  on conflict do nothing;
  select tipo into v_ya from public.propuesta_eventos where slug = p_slug and tipo in ('aceptada', 'rechazada');
  return jsonb_build_object('ok', v_ya = p_respuesta, 'respuesta', v_ya);
end $$;

revoke all on function public.registrar_apertura(text), public.comentar_propuesta(text, text),
  public.responder_propuesta(text, text) from public, anon;
grant execute on function public.registrar_apertura(text), public.comentar_propuesta(text, text),
  public.responder_propuesta(text, text) to authenticated;
revoke all on all functions in schema privado from public, anon;
grant execute on function privado.estado(text), privado.es_miembro(uuid) to authenticated;

-- ---------- tiempo real: la vista se entera sin recargar ----------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table crm.actividades, crm.oportunidades, crm.aprobaciones,
      crm.mensajes, crm.conversaciones, public.notifications;
  end if;
end $$;

-- ---------- Swells es la primera cuenta; lo que ya existía entra sin avisos ----------
insert into crm.cuentas (slug, nombre, principal) values ('swells', 'Swells', true);
insert into crm.cuenta_miembros (cuenta_id, user_id, rol)
  select c.id, p.id, 'dueno' from crm.cuentas c, public.profiles p where c.principal and p.role = 'master';
select privado.crm_alta_propuesta(slug, false) from public.propuestas order by creada_en;
select privado.crm_alta_invitado(slug, correo) from public.propuesta_invitados order by slug, correo;
