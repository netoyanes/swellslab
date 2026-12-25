-- Agente 7 · LinkedIn. Bitácora (la escribes tú), borradores semanales y el recordatorio diario de a quién comentar.

create table crm.bitacora (
  id        uuid primary key default gen_random_uuid(),
  cuenta_id uuid not null references crm.cuentas(id) on delete cascade,
  fecha     date not null default ((now() at time zone 'America/Mazatlan')::date),
  tipo      text not null default 'nota' check (tipo in ('nota', 'visita', 'demo', 'medicion', 'operacion')),
  texto     text not null check (btrim(texto) <> ''),
  dato      text,                      -- la cifra o el hecho medible, tal como quieres que salga
  usada_en  timestamptz,
  creado_en timestamptz not null default now()
);
create index on crm.bitacora (cuenta_id, fecha desc);
select privado.proteger_tabla('bitacora');
insert into privado.admin_tablas values ('bitacora', array['fecha', 'tipo', 'texto', 'dato'], 'fecha desc, creado_en desc');

create table crm.linkedin_borradores (
  id              uuid primary key default gen_random_uuid(),
  cuenta_id       uuid not null references crm.cuentas(id) on delete cascade,
  semana          text not null,
  pilar           text not null check (pilar in ('bitacora', 'operacion', 'medir', 'demos', 'leer_el_mar')),
  texto           text not null,
  prueba_ruta     text,                -- captura que adjuntas, en el bucket «agentes»
  noticia_id      uuid references crm.noticias(id) on delete set null,
  estado          text not null default 'en_cola' check (estado in ('en_cola', 'aprobado', 'publicando', 'publicado', 'por_copiar', 'descartado')),
  aviso           text,
  programado_para timestamptz not null,
  publicado_en    timestamptz,
  id_externo      text,
  enlace          text,
  aprobacion_id   uuid references crm.aprobaciones(id) on delete set null,
  simulado        boolean not null default false,
  creado_en       timestamptz not null default now()
);
create index on crm.linkedin_borradores (cuenta_id, estado, programado_para);
select privado.proteger_tabla('linkedin_borradores');
insert into privado.tablas_simuladas (tabla) values ('linkedin_borradores');

create table crm.linkedin_recordatorios (
  cuenta_id uuid not null references crm.cuentas(id) on delete cascade,
  fecha     date not null,
  contactos jsonb not null,
  primary key (cuenta_id, fecha)
);
select privado.proteger_tabla('linkedin_recordatorios');

-- La liga del perfil la pegas tú; el sistema no la abre ni la lee.
alter table crm.contactos add column if not exists enlace text;

-- Lo que ve la página de Bitácora: borradores listos para copiar, a quién comentar hoy y la lista cargada a mano.
create or replace function public.crm_linkedin(p_cuenta uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform privado.exigir_miembro(p_cuenta);
  return jsonb_build_object(
    'por_copiar', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'pilar', b.pilar, 'texto', b.texto, 'aviso', b.aviso, 'prueba_ruta', b.prueba_ruta) order by b.programado_para), '[]'::jsonb)
                   from crm.linkedin_borradores b where b.cuenta_id = p_cuenta and b.estado = 'por_copiar' and not b.simulado),
    'hoy', (select coalesce(r.contactos, '[]'::jsonb) from crm.linkedin_recordatorios r where r.cuenta_id = p_cuenta and r.fecha = (now() at time zone 'America/Mazatlan')::date),
    'contactos', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'nombre', k.nombre, 'enlace', k.enlace, 'notas', k.notas) order by lower(k.nombre)), '[]'::jsonb)
                  from crm.contactos k where k.cuenta_id = p_cuenta and k.origen = 'linkedin' and k.baja_en is null));
end $$;

-- Alta, cambio o baja de un contacto de la lista. Tope de 50: es una lista corta para comentar con atención.
create or replace function public.crm_linkedin_contacto(p_cuenta uuid, p_fila jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid := nullif(p_fila->>'id', '')::uuid; v_nombre text := nullif(btrim(coalesce(p_fila->>'nombre', '')), '');
        v_enlace text := nullif(btrim(coalesce(p_fila->>'enlace', '')), '');
begin
  perform privado.exigir_miembro(p_cuenta);
  if coalesce((p_fila->>'quitar')::boolean, false) then
    update crm.contactos set origen = null, actualizado_en = now() where id = v_id and cuenta_id = p_cuenta and origen = 'linkedin';
    return jsonb_build_object('ok', true);
  end if;
  if v_nombre is null then return jsonb_build_object('ok', false, 'error', 'falta_nombre'); end if;
  if v_enlace is not null and v_enlace !~* '^https://([a-z]+\.)?linkedin\.com/' then return jsonb_build_object('ok', false, 'error', 'enlace_invalido'); end if;
  if v_id is null then
    if (select count(*) from crm.contactos where cuenta_id = p_cuenta and origen = 'linkedin' and baja_en is null) >= 50 then
      return jsonb_build_object('ok', false, 'error', 'lista_llena');
    end if;
    insert into crm.contactos (cuenta_id, nombre, origen, enlace, notas) values (p_cuenta, v_nombre, 'linkedin', v_enlace, nullif(btrim(coalesce(p_fila->>'notas', '')), '')) returning id into v_id;
  else
    update crm.contactos set nombre = v_nombre, enlace = v_enlace, notas = nullif(btrim(coalesce(p_fila->>'notas', '')), ''), actualizado_en = now()
    where id = v_id and cuenta_id = p_cuenta and origen = 'linkedin';
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- «Ya lo publiqué»: deja de recordarse.
create or replace function public.crm_linkedin_publicado(p_cuenta uuid, p_borrador uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exigir_miembro(p_cuenta);
  update crm.linkedin_borradores set estado = 'publicado', publicado_en = now(), aviso = 'Publicado a mano.' where id = p_borrador and cuenta_id = p_cuenta and estado = 'por_copiar';
  return jsonb_build_object('ok', found);
end $$;

do $$ declare f text; begin
  foreach f in array array['crm_linkedin(uuid)', 'crm_linkedin_contacto(uuid, jsonb)', 'crm_linkedin_publicado(uuid, uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Domingo 20:00 de Mazatlán (lunes 03:00 UTC): los dos borradores de la semana. Cada 15 minutos: recordatorio del día y publicar lo aprobado.
select cron.schedule('agentes-linkedin-semana', '0 3 * * 1', $$select privado.despertar_agente('linkedin', '{"paso": "semana"}'::jsonb)$$);
select cron.schedule('agentes-linkedin', '*/15 * * * *', $$select privado.despertar_agente('linkedin', '{"paso": "turno"}'::jsonb)$$);
