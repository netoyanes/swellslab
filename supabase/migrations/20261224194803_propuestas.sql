create table public.propuestas (
  slug          text primary key
                check (slug ~ '^[a-z0-9][a-z0-9_-]{2,60}$'
                       and slug not in ('entrar', 'google', 'vuelta', 'salir', 'sesion-cerrada')),
  cliente       text not null,
  contenido     jsonb not null,
  publicada_en  timestamptz,              -- vacía: borrador, la ven los invitados y no vence
  dias_vigencia integer not null default 30 check (dias_vigencia > 0),
  creada_en     timestamptz not null default now()
);

create table public.propuesta_invitados (
  slug   text not null references public.propuestas (slug) on update cascade on delete cascade,
  correo text not null check (correo = lower(btrim(correo)) and correo like '%_@_%'),
  primary key (slug, correo)
);
create index propuesta_invitados_correo on public.propuesta_invitados (correo);

alter table public.propuestas enable row level security;
alter table public.propuesta_invitados enable row level security;
revoke all on public.propuestas, public.propuesta_invitados from anon, authenticated;

create schema if not exists privado;
revoke all on schema privado from public;

-- Correo confirmado de quien tiene la sesión. Se lee de auth.users, no de lo que diga el navegador.
create function privado.mi_correo() returns text
language sql stable security definer set search_path = '' as $$
  select lower(u.email) from auth.users u
  where u.id = (select auth.uid()) and u.email_confirmed_at is not null
$$;

create function privado.estado(p_slug text) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case when p.publicada_en + make_interval(days => p.dias_vigencia) <= now()
                then 'vencida' else 'vigente' end
    from public.propuestas p
    join public.propuesta_invitados i on i.slug = p.slug
    where p.slug = p_slug and i.correo = privado.mi_correo()
  ), 'no_invitado')
$$;

-- Una propuesta que no existe responde igual que una a la que no te invitaron.
create function public.ver_propuesta(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'estado', e.estado,
    'correo', privado.mi_correo(),
    'contenido', case when e.estado = 'vigente'
                      then (select p.contenido from public.propuestas p where p.slug = p_slug) end)
  from (select privado.estado(p_slug) as estado) e
$$;

create function public.mis_propuestas() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'correo', privado.mi_correo(),
    'propuestas', coalesce(jsonb_agg(p.slug order by (privado.estado(p.slug) = 'vigente') desc, p.creada_en desc)
                           filter (where p.slug is not null), '[]'::jsonb))
  from public.propuesta_invitados i
  join public.propuestas p on p.slug = i.slug
  where i.correo = privado.mi_correo()
$$;

revoke all on all functions in schema privado from public, anon, authenticated;
revoke all on function public.ver_propuesta(text), public.mis_propuestas() from public, anon;
grant execute on function public.ver_propuesta(text), public.mis_propuestas() to authenticated;
grant usage on schema privado to authenticated;
grant execute on function privado.estado(text) to authenticated; -- la usa la regla de las fotos

-- Fotos: bucket privado, una carpeta por propuesta.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('propuestas', 'propuestas', false, 5242880, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

create policy "propuestas: fotos solo para invitados" on storage.objects
  for select to authenticated
  using (bucket_id = 'propuestas' and privado.estado((storage.foldername(name))[1]) = 'vigente');
