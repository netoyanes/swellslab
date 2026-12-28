-- Un solo radar: lo que se anotó a mano en public.radar_bitacora entra al CRM como prospecto.
-- Solo agrega filas. No cambia ni borra nada de radar_bitacora.

-- Dos estados nuevos para lo que llega de fuera del agente:
--   contactado: ya se le escribió fuera del sistema; el agente no le prepara primer mensaje.
--   a_mano:     encontrado y calificado, pero el contacto es por llamada o mensaje directo; lo haces tú.
alter table crm.prospectos drop constraint prospectos_estado_check;
alter table crm.prospectos add constraint prospectos_estado_check
  check (estado in ('nuevo', 'auditado', 'descartado', 'suprimido', 'en_cola', 'aprobado', 'rechazado', 'contactado', 'a_mano'));
create index if not exists prospectos_dominio on crm.prospectos (cuenta_id, dominio) where dominio is not null;

create or replace function privado.dominio_de(p_url text) returns text language sql immutable set search_path = '' as $$
  select nullif(lower(regexp_replace(split_part(split_part(regexp_replace(btrim(coalesce(p_url, '')), '^https?://', '', 'i'), '/', 1), ':', 1), '^www\.', '')), '')
$$;

-- Pasa una fila de la bitácora al CRM. Recibe la fila como JSON para no depender de que la tabla exista.
create or replace function privado.radar_traer_fila(p_cuenta uuid, f jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_clave  text := 'bitacora:' || (f->>'id');
  v_orig   text := lower(coalesce(f->>'estado', 'nuevo'));
  v_estado text := case when v_orig = 'nuevo' then 'a_mano' else 'contactado' end;
  v_correo text := lower((regexp_match(coalesce(f->>'contacto_publicado', ''), '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'))[1]);
  v_extra  jsonb := jsonb_build_object('origen', 'radar_bitacora', 'estado_original', f->>'estado', 'contacto_publicado', f->>'contacto_publicado',
    'canal_sugerido', f->>'canal_sugerido', 'motivo', f->>'motivo', 'mejoras_sitio', f->'mejoras_sitio', 'borrador_mensaje', f->>'borrador_mensaje',
    'notas', f->>'notas', 'fecha_radar', f->>'fecha_radar');
begin
  if f->>'id' is null or p_cuenta is null then return; end if;
  insert into crm.prospectos (cuenta_id, place_id, sitio, dominio, giro, zona, en_ciudad, estado, nombre, correo, puntaje, hallazgos, auditoria, encontrado_en)
  values (p_cuenta, v_clave, f->>'sitio', privado.dominio_de(f->>'sitio'), coalesce(nullif(f->>'giro', ''), 'sin giro'), coalesce(nullif(f->>'ciudad', ''), 'sin zona'),
    coalesce(f->>'ciudad', '') ilike '%mazatl%', v_estado, f->>'nombre', v_correo, least(100, greatest(0, (f->>'puntaje')::int)),
    case when jsonb_typeof(f->'hallazgos') = 'array' then f->'hallazgos' end, v_extra, coalesce((f->>'creado_en')::timestamptz, now()))
  on conflict (cuenta_id, place_id) do update set
    -- Si en la bitácora pasó de nuevo a enviado, aquí también. Lo que tú ya moviste en el CRM no se toca.
    estado = case when crm.prospectos.estado = 'a_mano' then excluded.estado else crm.prospectos.estado end,
    auditoria = excluded.auditoria;
  -- Un correo que rebotó no se vuelve a usar.
  if v_orig = 'rebote' and v_correo is not null then
    perform privado.suprimir(p_cuenta, 'correo', v_correo, 'rebotó', 'radar_bitacora');
  end if;
end $$;
revoke all on function privado.radar_traer_fila(uuid, jsonb) from public, anon, authenticated;

-- Cada alta o cambio en la bitácora se refleja solo. Si algo falla aquí, la bitácora se guarda igual.
create or replace function privado.radar_bitacora_al_crm() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform privado.radar_traer_fila((select id from crm.cuentas where principal limit 1), to_jsonb(new));
  exception when others then
    raise warning 'radar_bitacora al CRM: %', sqlerrm;
  end;
  return new;
end $$;

do $$ begin
  if to_regclass('public.radar_bitacora') is not null then
    execute 'create trigger radar_bitacora_al_crm after insert or update on public.radar_bitacora for each row execute function privado.radar_bitacora_al_crm()';
    execute 'select privado.radar_traer_fila((select id from crm.cuentas where principal limit 1), to_jsonb(b)) from public.radar_bitacora b';
  end if;
end $$;
