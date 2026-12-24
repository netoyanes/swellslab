-- =============================================================
-- Swells Lab: portal completo, para instalar en un proyecto que
-- ya tiene otras cosas (vive junto a las propuestas de swells.mx).
-- Solo agrega: no borra ni cambia nada de lo que ya exista. Si una
-- tabla con el mismo nombre ya está, se detiene sin aplicar nada.
-- Sustituye a phase2..phase8 en una instalación nueva.
-- Falta un paso a mano: dar el rol 'master' a la persona dueña.
-- =============================================================
begin;
set local search_path = public, extensions;

create table public.clients (
  id            uuid primary key default gen_random_uuid(),
  slug          text unique not null,
  name          text not null,
  logo_url      text,
  accent_color  text,
  onboarded_at  date,
  created_at    timestamptz default now() not null
);

create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text,
  full_name   text,
  role        text not null default 'client' check (role in ('master','staff','admin','client')),
  client_id   uuid references clients(id) on delete set null,
  created_at  timestamptz default now() not null
);

create table public.projects (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references clients(id) on delete cascade,
  title       text not null,
  slug        text not null,
  description text,
  status      text not null default 'active' check (status in ('active','archived')),
  created_at  timestamptz default now() not null,
  unique(client_id, slug)
);

create table public.galleries (
  id              uuid primary key default gen_random_uuid(),
  client_id       uuid not null references clients(id) on delete cascade,
  project_id      uuid references projects(id) on delete set null,
  title           text not null,
  slug            text not null,
  shoot_date      date,
  location        text,
  lens            text,
  description     text,
  cover_asset_id  uuid,
  published       boolean not null default false,
  display_order   integer not null default 0,
  created_at      timestamptz default now() not null,
  unique(client_id, slug)
);
create table public.assets (
  id            uuid primary key default gen_random_uuid(),
  gallery_id    uuid references galleries(id) on delete cascade,
  client_id     uuid not null references clients(id) on delete cascade,
  type          text not null default 'image' check (type in ('image','video','pdf','doc')),
  bucket        text not null default 'images',
  storage_path  text not null,
  width         integer,
  height        integer,
  duration      numeric,          -- seconds, for video
  caption       text,
  downloadable  boolean not null default false,
  display_order integer not null default 0,
  created_at    timestamptz default now() not null
);

alter table galleries
  add constraint galleries_cover_asset_id_fkey
  foreign key (cover_asset_id) references assets(id) on delete set null;

create table public.invoices (
  id                 uuid primary key default gen_random_uuid(),
  client_id          uuid not null references clients(id) on delete cascade,
  project_id         uuid references projects(id) on delete set null,
  title              text not null,
  amount             numeric(12,2) not null,
  currency           text not null default 'MXN',
  status             text not null default 'draft' check (status in ('draft','sent','paid','overdue')),
  due_date           date,
  paid_at            timestamptz,
  stripe_invoice_id  text,
  stripe_payment_url text,
  created_at         timestamptz default now() not null
);
create table public.threads (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references clients(id) on delete cascade,
  project_id  uuid references projects(id) on delete cascade,
  gallery_id  uuid references galleries(id) on delete cascade,
  asset_id    uuid references assets(id) on delete cascade,
  kind        text not null default 'project' check (kind in ('project','gallery','asset')),
  created_at  timestamptz default now() not null
);

create table public.messages (
  id           uuid primary key default gen_random_uuid(),
  thread_id    uuid not null references threads(id) on delete cascade,
  client_id    uuid not null references clients(id) on delete cascade,
  author_id    uuid not null references auth.users(id) on delete cascade,
  author_role  text not null check (author_role in ('admin','client')),
  body         text not null,
  read_at      timestamptz,
  created_at   timestamptz default now() not null
);
create index idx_profiles_client_id  on profiles(client_id);
create index idx_projects_client_id  on projects(client_id);
create index idx_galleries_client_id on galleries(client_id);
create index idx_galleries_project   on galleries(project_id);
create index idx_assets_gallery_id   on assets(gallery_id);
create index idx_assets_client_id    on assets(client_id);
create index idx_invoices_client_id  on invoices(client_id);
create index idx_threads_client_id   on threads(client_id);
create index idx_messages_thread_id  on messages(thread_id);
create index idx_messages_client_id  on messages(client_id);
insert into storage.buckets (id, name, public)
values
  ('images',    'images',    true),
  ('videos',    'videos',    false),
  ('documents', 'documents', false)
on conflict (id) do nothing;

create table public.brands (
  id             uuid primary key default gen_random_uuid(),
  client_id      uuid not null references clients(id) on delete cascade,
  name           text not null,
  slug           text not null,
  tagline        text,
  logo_url       text,
  accent_color   text,
  active         boolean not null default true,
  client_visible boolean not null default true,
  display_order  integer not null default 0,
  created_at     timestamptz default now() not null,
  unique (client_id, slug)
);
create table public.brand_assets (
  id            uuid primary key default gen_random_uuid(),
  brand_id      uuid not null references brands(id) on delete cascade,
  client_id     uuid not null references clients(id) on delete cascade,
  kind          text not null default 'file' check (kind in ('logo','photo','file')),
  label         text,
  bucket        text not null default 'documents',
  storage_path  text not null,
  mime_type     text,
  size_bytes    bigint,
  category      text,            -- e.g. 'Logos', 'Brandbook', 'Plantillas'
  downloadable  boolean not null default true,
  client_visible boolean not null default true,
  display_order integer not null default 0,
  created_at    timestamptz default now() not null
);
create table public.design_refs (
  id            uuid primary key default gen_random_uuid(),
  brand_id      uuid not null references brands(id) on delete cascade,
  kind          text not null check (kind in ('color','font','figma','drive','link')),
  label         text not null,
  description   text,
  url           text,            -- for figma/drive/link
  value         text,            -- hex for color, family for font
  category      text,            -- function/category grouping
  client_visible boolean not null default true,
  display_order integer not null default 0,
  created_at    timestamptz default now() not null
);
alter table galleries add column if not exists brand_id uuid
  references brands(id) on delete set null;
create index idx_brands_client_id     on brands(client_id);
create index idx_brand_assets_brand   on brand_assets(brand_id);
create index idx_design_refs_brand    on design_refs(brand_id);
create index idx_galleries_brand_id   on galleries(brand_id);

create table public.tasks (
  id            uuid primary key default gen_random_uuid(),
  client_id     uuid references clients(id) on delete set null,
  brand_id      uuid references brands(id) on delete set null,
  title         text not null,
  description   text,
  status        text not null default 'todo'
                  check (status in ('todo','in_progress','review','done')),
  priority      text not null default 'medium'
                  check (priority in ('low','medium','high','urgent')),
  due_date      date,
  created_by    uuid references auth.users(id) on delete set null,
  display_order integer not null default 0,
  created_at    timestamptz default now() not null,
  updated_at    timestamptz default now() not null
);
create table public.task_assignees (
  task_id  uuid not null references tasks(id) on delete cascade,
  user_id  uuid not null references auth.users(id) on delete cascade,
  primary key (task_id, user_id)
);
create table public.task_comments (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references tasks(id) on delete cascade,
  author_id   uuid references auth.users(id) on delete set null,
  body        text not null,
  created_at  timestamptz default now() not null
);
create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  type        text not null,            -- task_assigned, comment, due_soon, ...
  title       text not null,
  body        text,
  link        text,
  read_at     timestamptz,
  created_at  timestamptz default now() not null
);
create table public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  user_agent  text,
  created_at  timestamptz default now() not null
);
create table public.notification_rules (
  id          uuid primary key default gen_random_uuid(),
  event       text not null,            -- e.g. task_assigned
  channel     text not null default 'in_app' check (channel in ('in_app','push','email')),
  enabled     boolean not null default true,
  created_at  timestamptz default now() not null,
  unique (event, channel)
);
create index idx_tasks_status        on tasks(status);
create index idx_tasks_brand_id       on tasks(brand_id);
create index idx_tasks_client_id      on tasks(client_id);
create index idx_task_assignees_user  on task_assignees(user_id);
create index idx_task_comments_task   on task_comments(task_id);
create index idx_notifications_user   on notifications(user_id, read_at);
create index idx_push_subs_user       on push_subscriptions(user_id);
insert into notification_rules (event, channel) values
  ('task_assigned','in_app'), ('task_assigned','push'),
  ('task_status','in_app'),
  ('task_comment','in_app'), ('task_comment','push'),
  ('due_soon','in_app'), ('due_soon','push')
on conflict (event, channel) do nothing;

create table public.quotes (
  id            uuid primary key default gen_random_uuid(),
  client_id     uuid references clients(id) on delete set null,
  brand_id      uuid references brands(id) on delete set null,
  number        text unique,                       -- COT-2026-001
  title         text not null,
  status        text not null default 'draft'
                  check (status in ('draft','sent','accepted','rejected','expired')),
  currency      text not null default 'MXN',
  notes         text,
  valid_until   date,
  subtotal      numeric(12,2) not null default 0,
  tax_rate      numeric(5,2)  not null default 0,   -- e.g. 16.00 (IVA)
  tax_amount    numeric(12,2) not null default 0,
  total         numeric(12,2) not null default 0,
  share_token   uuid,                              -- public accept link
  accepted_at   timestamptz,
  created_by    uuid references auth.users(id) on delete set null,
  created_at    timestamptz default now() not null,
  updated_at    timestamptz default now() not null
);

create table public.quote_items (
  id            uuid primary key default gen_random_uuid(),
  quote_id      uuid not null references quotes(id) on delete cascade,
  description   text not null,
  qty           numeric(12,2) not null default 1,
  unit_price    numeric(12,2) not null default 0,
  amount        numeric(12,2) not null default 0,
  display_order integer not null default 0
);
alter table invoices add column if not exists brand_id    uuid references brands(id) on delete set null;
alter table invoices add column if not exists quote_id    uuid references quotes(id) on delete set null;
alter table invoices add column if not exists number      text;
alter table invoices add column if not exists notes       text;
alter table invoices add column if not exists subtotal    numeric(12,2) not null default 0;
alter table invoices add column if not exists tax_rate    numeric(5,2)  not null default 0;
alter table invoices add column if not exists tax_amount  numeric(12,2) not null default 0;
alter table invoices add column if not exists issued_at   timestamptz;
alter table invoices add column if not exists updated_at  timestamptz default now();

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'invoices_number_key') then
    alter table invoices add constraint invoices_number_key unique (number);
  end if;
end $$;

create table public.invoice_items (
  id            uuid primary key default gen_random_uuid(),
  invoice_id    uuid not null references invoices(id) on delete cascade,
  description   text not null,
  qty           numeric(12,2) not null default 1,
  unit_price    numeric(12,2) not null default 0,
  amount        numeric(12,2) not null default 0,
  display_order integer not null default 0
);
create table public.receipts (
  id            uuid primary key default gen_random_uuid(),
  invoice_id    uuid not null references invoices(id) on delete cascade,
  client_id     uuid references clients(id) on delete set null,
  number        text unique,                       -- REC-2026-001
  amount        numeric(12,2) not null,
  currency      text not null default 'MXN',
  method        text,                              -- card, transfer, cash, stripe
  paid_at       timestamptz default now() not null,
  stripe_payment_intent text,
  created_at    timestamptz default now() not null
);
create index idx_quotes_client     on quotes(client_id);
create index idx_quotes_status      on quotes(status);
create index idx_quote_items_quote  on quote_items(quote_id);
create index idx_invoices_client    on invoices(client_id);
create index idx_invoice_items_inv  on invoice_items(invoice_id);
create index idx_receipts_invoice   on receipts(invoice_id);
create index idx_receipts_client    on receipts(client_id);

create table public.ai_conversations (
  id          uuid primary key default gen_random_uuid(),
  brand_id    uuid references brands(id) on delete cascade,
  title       text,
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz default now() not null,
  updated_at  timestamptz default now() not null
);

create table public.ai_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references ai_conversations(id) on delete cascade,
  role            text not null check (role in ('user','assistant')),
  content         text not null,
  created_at      timestamptz default now() not null
);

create index idx_ai_conv_brand    on ai_conversations(brand_id);
create index idx_ai_msg_conv       on ai_messages(conversation_id, created_at);

alter table public.galleries add column share_token uuid unique;
alter table public.quotes add constraint quotes_share_token_key unique (share_token);
create table public.client_users (
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid not null references public.clients(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz default now() not null,
  unique (client_id, user_id)
);
create index idx_client_users_user on public.client_users(user_id);

-- Un perfil por usuario, siempre como 'client'
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', ''), 'client')
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
revoke all on function public.handle_new_user() from public, anon, authenticated;
insert into public.profiles (id, email, full_name)
  select id, email, coalesce(raw_user_meta_data->>'full_name', '') from auth.users;

-- ---- 1. Protección encendida, permisos explícitos ------------
do $$
declare t text;
begin
  foreach t in array array['clients','profiles','projects','galleries','assets','invoices','threads','messages','brands','brand_assets','design_refs','tasks','task_assignees','task_comments','notifications','push_subscriptions','notification_rules','quotes','quote_items','invoice_items','receipts','ai_conversations','ai_messages','client_users'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    if t = 'profiles' then grant select on public.profiles to authenticated;
    elsif t <> 'push_subscriptions' then
      execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    end if;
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

-- ---- 6. Archivos: solo el estudio sube, cambia o borra -------
do $$
declare a text;
begin
  foreach a in array array['select','update','delete'] loop
    execute format($f$create policy "portal: estudio %s" on storage.objects for %s to authenticated
      using (bucket_id in ('images','videos','documents') and (select public.is_admin()))$f$, a, a);
  end loop;
end $$;
create policy "portal: estudio insert" on storage.objects for insert to authenticated
  with check (bucket_id in ('images','videos','documents') and (select public.is_admin()));

commit;
