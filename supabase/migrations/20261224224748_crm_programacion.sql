-- Programación desde el portal: cambiar la fecha de lo programado, cancelarlo y volver a proponer una pieza.
-- Además, una pieza que rechazas se queda rechazada: antes volvía a proponerse en la siguiente sincronización.

alter table crm.piezas drop constraint piezas_estado_check;
alter table crm.piezas add constraint piezas_estado_check
  check (estado in ('nueva', 'por_aprobar', 'aprobada', 'publicada', 'descartada', 'rechazada', 'error'));

-- crm_decidir: al rechazar una pieza queda 'rechazada' (solo vuelve si el diseño cambia en Figma o la propones tú).
do $$
declare v_def text := pg_get_functiondef('public.crm_decidir(uuid, boolean, text)'::regprocedure);
        v_antes text := $q$update crm.piezas set estado = 'descartada' where id = p.id;$q$;
begin
  if position(v_antes in v_def) = 0 then raise exception 'crm_decidir no tiene el texto esperado'; end if;
  execute replace(v_def, v_antes, $q$update crm.piezas set estado = 'rechazada' where id = p.id;$q$);
end $$;

create function public.crm_reprogramar(p_pieza uuid, p_cuando timestamptz, p_red text default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_cuenta uuid; v_n integer;
begin
  select cuenta_id into v_cuenta from crm.piezas where id = p_pieza;
  perform privado.exigir_miembro(v_cuenta);
  if p_cuando is null then raise exception 'falta la fecha'; end if;
  update crm.publicaciones set programada_para = greatest(p_cuando, now())
  where pieza_id = p_pieza and estado = 'programada' and (p_red is null or red = p_red);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Quita lo que aún no sale. Lo ya publicado no se toca.
create function public.crm_cancelar_publicacion(p_pieza uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_cuenta uuid; v_n integer;
begin
  select cuenta_id into v_cuenta from crm.piezas where id = p_pieza;
  perform privado.exigir_miembro(v_cuenta);
  delete from crm.publicaciones where pieza_id = p_pieza and estado in ('programada', 'error');
  get diagnostics v_n = row_count;
  update crm.piezas set estado = case when exists (select 1 from crm.publicaciones where pieza_id = p_pieza)
                                      then 'publicada' else 'rechazada' end
  where id = p_pieza and estado = 'aprobada';
  return v_n;
end $$;

-- Vuelve a pedir aprobación para una pieza rechazada o cancelada.
create function public.crm_reproponer(p_pieza uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare p crm.piezas;
begin
  select * into p from crm.piezas where id = p_pieza for update;
  perform privado.exigir_miembro(p.cuenta_id);
  if p.estado not in ('rechazada', 'descartada') or p.ruta is null or p.aviso is not null then
    raise exception 'esta pieza no se puede volver a proponer';
  end if;
  update crm.piezas set estado = 'por_aprobar' where id = p.id;
  insert into crm.aprobaciones (cuenta_id, tipo, pieza_id, resumen, motivo)
  select p.cuenta_id, 'publicacion', p.id, 'Publicar: ' || coalesce(p.tema, p.nombre), 'la propusiste otra vez'
  where not exists (select 1 from crm.aprobaciones where pieza_id = p.id and estado = 'pendiente');
end $$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as firma from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname like 'crm\_%' loop
    execute format('revoke all on function %s from public, anon', f.firma);
    execute format('grant execute on function %s to authenticated, service_role', f.firma);
  end loop;
end $$;
