-- Apartar lugar en un evento (el taller) por WhatsApp: datos, liga de pago, comprobante y boleto.
-- El pago lo confirmas tú en la cola, siempre. El sistema no se conecta a ningún proveedor de pagos. Solo agrega.

create table crm.eventos (
  id              uuid primary key default gen_random_uuid(),
  cuenta_id       uuid not null references crm.cuentas(id) on delete cascade,
  clave           text not null check (clave ~ '^[a-z0-9_]{2,40}$'),
  nombre          text not null,
  cuando          text not null default '',     -- como debe leerse: «martes 19 de enero, de 6 a 9 pm»
  lugar           text not null default '',
  precio          text not null default '',     -- lo escribes tú, tal como debe salir
  cupo            integer not null check (cupo > 0),
  liga_1          text, liga_2 text, liga_3 text, liga_4 text,   -- liga de pago para 1, 2, 3 y 4 lugares
  liga_info       text,
  activa          boolean not null default false,
  creado_en       timestamptz not null default now(),
  unique (cuenta_id, clave)
);
select privado.proteger_tabla('eventos');
insert into privado.admin_tablas values ('eventos', array['clave', 'nombre', 'cuando', 'lugar', 'precio', 'cupo', 'liga_1', 'liga_2', 'liga_3', 'liga_4', 'liga_info', 'activa'], 'creado_en');

create table crm.boletos (
  id              uuid primary key default gen_random_uuid(),
  cuenta_id       uuid not null references crm.cuentas(id) on delete cascade,
  evento_id       uuid not null references crm.eventos(id) on delete cascade,
  contacto_id     uuid not null references crm.contactos(id) on delete cascade,
  conversacion_id uuid references crm.conversaciones(id) on delete set null,
  nombre          text not null,
  lugares         integer not null check (lugares between 1 and 4),
  estado          text not null default 'apartado' check (estado in ('apartado', 'comprobante', 'pagado', 'cancelado')),
  codigo          text not null unique,
  aprobacion_id   uuid references crm.aprobaciones(id) on delete set null,
  creado_en       timestamptz not null default now(),
  pagado_en       timestamptz
);
create index on crm.boletos (cuenta_id, evento_id, estado);
select privado.proteger_tabla('boletos');

create or replace function privado.eventos_sembrar(p_cuenta uuid) returns void language sql security definer set search_path = '' as $$
  insert into crm.whatsapp_guion (cuenta_id, clave, para_que, texto, segura) values
    (p_cuenta, 'evento_info',        'Preguntan por el evento', '{evento}: {cuando}, en {lugar}. {precio} por persona. Quedan {libres} lugares. Para apartar, ¿a nombre de quién lo pongo?', true),
    (p_cuenta, 'evento_cuantos',     'Falta saber cuántos lugares', '¿Cuántos lugares aparto? Puedo apartar de 1 a 4.', true),
    (p_cuenta, 'evento_pago',        'Manda la liga de pago', 'Listo, {nombre}. Aparté {lugares} para {evento}. Paga aquí: {liga} Cuando pagues, mándame por aquí la foto de tu comprobante. El lugar queda firme al confirmar el pago.', true),
    (p_cuenta, 'evento_comprobante', 'Llegó el comprobante', 'Recibí tu comprobante. Neto lo revisa y te mando tu boleto por aquí.', true),
    (p_cuenta, 'evento_boleto',      'Pago confirmado por ti en la cola', 'Pago confirmado. Tu boleto para {evento}: {codigo}. A nombre de {nombre}, {lugares}. {cuando}, en {lugar}. Enseña este mensaje al llegar.', false),
    (p_cuenta, 'evento_lleno',       'Ya no hay lugares suficientes', 'Por ahora no tengo lugares suficientes. Le aviso a Neto para que te busque si se abre uno.', true),
    (p_cuenta, 'evento_persona',     'Piden más de 4 lugares o falta una liga de pago', 'Para eso te atiende Neto directo. Ya le pasé tu mensaje.', true)
  on conflict do nothing;
$$;
revoke all on function privado.eventos_sembrar(uuid) from public, anon, authenticated;
create or replace function privado.al_crear_cuenta_eventos() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform privado.eventos_sembrar(new.id); return new; end $$;
create trigger eventos_sembrar after insert on crm.cuentas for each row execute function privado.al_crear_cuenta_eventos();
select privado.eventos_sembrar(id) from crm.cuentas;
