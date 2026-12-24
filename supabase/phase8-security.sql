-- =============================================================
-- Swells Lab — PHASE 8: cierre de seguridad
-- Correr en Supabase → SQL Editor. Hasta desplegar el código de este
-- cambio, no abren las ligas de vista previa de galerías ni se puede
-- aceptar una cotización por liga. Se puede correr varias veces.
--
-- No borra ni modifica datos. Cambia quién puede leer y escribir:
--   sin sesión  -> nada
--   cliente     -> solo leer lo suyo
--   estudio     -> todo, menos cambiar roles (eso lo hace el servidor)
-- Las reglas anteriores quedan guardadas en privado.politicas_previas.
-- =============================================================
begin;

create schema if not exists privado;
revoke all on schema privado from public, anon, authenticated;
create table if not exists privado.politicas_previas as
  select now() as guardada_en, p.*, c.relrowsecurity as rls_activo
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
  left join pg_policies p on p.schemaname = 'public' and p.tablename = c.relname
  where c.relkind = 'r';

-- El código usa esta tabla; se crea solo si faltaba.
create table if not exists public.client_users (
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid not null references public.clients(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz default now() not null,
  unique (client_id, user_id)
);

-- ---- 1. Encender la protección en TODAS las tablas ----------
-- Quita también las reglas viejas: se suman entre sí, y una sola
-- demasiado abierta anularía las nuevas.
do $$
declare t record; p record;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r','p')
             and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e')
  loop
    execute format('alter table public.%I enable row level security', t.relname);
    execute format('revoke all on public.%I from anon', t.relname);
    execute format('grant all on public.%I to service_role', t.relname);
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t.relname loop
      execute format('drop policy %I on public.%I', p.policyname, t.relname);
    end loop;
  end loop;
end $$;

-- ---- 2. Quién es quién --------------------------------------
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                 where id = (select auth.uid()) and role in ('master','staff','admin'));
$$;

-- Un usuario puede pertenecer a varios clientes.
create or replace function public.is_my_client(p_client uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                 where id = (select auth.uid()) and client_id = p_client)
      or exists (select 1 from public.client_users
                 where user_id = (select auth.uid()) and client_id = p_client);
$$;
revoke all on function public.is_admin(), public.is_my_client(uuid) from public, anon;
grant execute on function public.is_admin(), public.is_my_client(uuid) to authenticated, service_role;

-- ---- 3. Estudio: acceso completo a la operación -------------
do $$
declare t text;
begin
  foreach t in array array['clients','client_users','projects','galleries','assets','invoices','invoice_items',
    'quotes','quote_items','receipts','threads','messages','brands','brand_assets','design_refs','tasks',
    'task_assignees','task_comments','notification_rules','ai_conversations','ai_messages']
  loop
    if to_regclass('public.' || t) is not null then
      execute format('create policy "estudio: todo" on public.%I for all to authenticated
                      using ((select public.is_admin())) with check ((select public.is_admin()))', t);
    end if;
  end loop;
end $$;

-- ---- 4. Perfiles: solo lectura ------------------------------
-- Nadie cambia roles desde el navegador, ni siquiera el estudio.
create policy "perfil: leer el propio o ser estudio" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

-- ---- 5. Cliente: leer lo suyo -------------------------------
create policy "cliente: su ficha" on public.clients for select to authenticated using (public.is_my_client(id));
create policy "cliente: su acceso" on public.client_users for select to authenticated using (user_id = (select auth.uid()));
create policy "cliente: sus galerias" on public.galleries for select to authenticated
  using (published and public.is_my_client(client_id));
create policy "cliente: sus fotos" on public.assets for select to authenticated
  using (public.is_my_client(client_id)
         and exists (select 1 from public.galleries g where g.id = gallery_id and g.published));
create policy "cliente: sus facturas" on public.invoices for select to authenticated
  using (status <> 'draft' and public.is_my_client(client_id));

do $$
begin
  if to_regclass('public.projects') is not null then
    create policy "cliente: sus proyectos" on public.projects for select to authenticated using (public.is_my_client(client_id));
  end if;
  if to_regclass('public.threads') is not null then
    create policy "cliente: sus conversaciones" on public.threads for select to authenticated using (public.is_my_client(client_id));
    create policy "cliente: abrir conversacion" on public.threads for insert to authenticated with check (public.is_my_client(client_id));
  end if;
  if to_regclass('public.messages') is not null then
    create policy "cliente: sus mensajes" on public.messages for select to authenticated using (public.is_my_client(client_id));
    create policy "cliente: escribir" on public.messages for insert to authenticated
      with check (public.is_my_client(client_id) and author_id = (select auth.uid()) and author_role = 'client'
                  and exists (select 1 from public.threads h where h.id = thread_id and h.client_id = messages.client_id));
  end if;
  if to_regclass('public.brands') is not null then
    create policy "cliente: sus marcas" on public.brands for select to authenticated
      using (client_visible and public.is_my_client(client_id));
    create policy "cliente: sus archivos de marca" on public.brand_assets for select to authenticated
      using (client_visible and public.is_my_client(client_id));
    create policy "cliente: sus referencias" on public.design_refs for select to authenticated
      using (client_visible and exists (select 1 from public.brands b where b.id = brand_id));
  end if;
  if to_regclass('public.quotes') is not null then
    create policy "cliente: sus cotizaciones" on public.quotes for select to authenticated
      using (status in ('sent','accepted') and public.is_my_client(client_id));
    create policy "cliente: sus recibos" on public.receipts for select to authenticated using (public.is_my_client(client_id));
  end if;
  if to_regclass('public.notifications') is not null then
    create policy "propias: leer" on public.notifications for select to authenticated using (user_id = (select auth.uid()));
    create policy "propias: marcar leidas" on public.notifications for update to authenticated
      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
  end if;
end $$;
-- push_subscriptions queda sin reglas a propósito: solo la usa el servidor.

commit;

-- Revisión: las dos listas deben ser las que esperas.
-- a) Tablas sin protección (debe salir vacío):
--    select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity;
-- b) Personas con acceso de estudio:
select email, role from public.profiles where role in ('master','admin','staff') order by role, email;
