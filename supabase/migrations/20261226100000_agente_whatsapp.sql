-- Agente de WhatsApp: contesta a quien escribe, identifica a qué viene, califica y llena el expediente.
-- Solo agrega. No toca la función `crm` (agentes 1 y 2) ni sus datos.

-- ───── el agente y su tipo en la cola ─────
alter table crm.config_agentes drop constraint config_agentes_agente_check;
alter table crm.config_agentes add constraint config_agentes_agente_check
  check (agente in ('radar', 'correo', 'noticias', 'diseno', 'linkedin', 'anuncios', 'jefe', 'whatsapp'));
alter table crm.aprobaciones drop constraint aprobaciones_tipo_check;
alter table crm.aprobaciones add constraint aprobaciones_tipo_check check (tipo in (
  'respuesta', 'publicacion', 'prospecto', 'correo', 'noticia', 'diseno', 'linkedin', 'anuncio', 'reporte', 'referido', 'whatsapp'));

-- ───── el embudo antes de la propuesta y el expediente ─────
alter table crm.contactos
  add column paso          text check (paso in ('llego', 'calificado', 'cliente', 'otro_tema')),
  add column paso_desde    timestamptz,
  add column expediente    jsonb not null default '{}'::jsonb,   -- lo que la persona dijo: negocio, giro, ciudad, qué le duele…
  add column codigo_origen text;   -- `origen` ya existía (radar, linkedin…); aquí se suman anuncio, pieza, evento y directo
create index contactos_paso on crm.contactos (cuenta_id, paso) where paso is not null;

-- ───── lo que el agente puede decir: tu guion ─────
create table crm.whatsapp_guion (
  id        uuid primary key default gen_random_uuid(),
  cuenta_id uuid not null references crm.cuentas(id) on delete cascade,
  clave     text not null check (clave ~ '^[a-z0-9_]{2,40}$'),
  para_que  text not null default '',
  texto     text not null check (btrim(texto) <> '' and length(texto) <= 900),
  segura    boolean not null default false,   -- true: con el agente en activo sale sin pasar por la cola
  activa    boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (cuenta_id, clave)
);
select privado.proteger_tabla('whatsapp_guion');
insert into privado.admin_tablas values ('whatsapp_guion', array['clave', 'para_que', 'texto', 'segura', 'activa'], 'creado_en');

-- ───── mensajes que llegan de Meta, en espera de atenderse ─────
create table crm.whatsapp_entrantes (
  id           uuid primary key default gen_random_uuid(),
  cuenta_id    uuid not null references crm.cuentas(id) on delete cascade,
  mensaje_id   text not null,
  telefono     text not null check (telefono ~ '^[0-9]{8,20}$'),
  nombre       text,
  tipo         text not null default 'text',
  texto        text not null default '',
  origen       jsonb,                          -- si llegó desde un anuncio, lo que Meta manda de ese anuncio
  simulado     boolean not null default false,
  recibido_en  timestamptz not null default now(),
  intentos     integer not null default 0,
  procesado_en timestamptz,
  error        text,
  unique (cuenta_id, mensaje_id)
);
create index whatsapp_entrantes_pendientes on crm.whatsapp_entrantes (cuenta_id, recibido_en) where procesado_en is null;
select privado.proteger_tabla('whatsapp_entrantes');
insert into privado.tablas_simuladas (tabla) values ('whatsapp_entrantes');

-- ───── siembra: el agente en sombra y el guion de docs/WHATSAPP-FICHA.md ─────
create or replace function privado.whatsapp_sembrar(p_cuenta uuid) returns void language sql security definer set search_path = '' as $$
  insert into crm.config_agentes (cuenta_id, agente, topes, horarios)
  values (p_cuenta, 'whatsapp', '{"respuestas_por_dia": 15, "ventana_horas": 24, "datos_para_ofrecer": 4}', '{}')
  on conflict do nothing;
  insert into crm.whatsapp_guion (cuenta_id, clave, para_que, texto, segura) values
    (p_cuenta, 'saludo',               'Primer mensaje cuando no queda claro a qué viene', 'Hola, soy el asistente de Swells Lab. Te ayudo en lo que Neto te atiende. ¿En qué te puedo ayudar?', true),
    (p_cuenta, 'saludo_servicio',      'Primer mensaje cuando pregunta por un servicio', 'Hola, soy el asistente de Swells Lab. Con gusto te cuento. ¿Qué negocio tienes?', true),
    (p_cuenta, 'saludo_anuncio',       'Primer mensaje cuando llega de un anuncio o pieza', 'Hola, gracias por escribir. Vi que te interesó {paquete}. ¿Me cuentas qué negocio tienes?', true),
    (p_cuenta, 'es_ia',                'Si preguntan si es una persona', 'Soy un asistente de Swells Lab. Neto lee estas conversaciones y él te atiende en persona cuando hace falta.', true),
    (p_cuenta, 'pregunta_nombre',      'Calificar', '¿Con quién tengo el gusto?', true),
    (p_cuenta, 'pregunta_negocio',     'Calificar', '¿Qué negocio tienes?', true),
    (p_cuenta, 'pregunta_ciudad',      'Calificar', '¿En qué ciudad están?', true),
    (p_cuenta, 'pregunta_como_vende',  'Calificar', '¿Hoy vendes por WhatsApp, redes, tienda física o en línea?', true),
    (p_cuenta, 'pregunta_dolor',       'Calificar', '¿Qué es lo que más te quita tiempo o te hace perder ventas?', true),
    (p_cuenta, 'pregunta_para_cuando', 'Calificar', '¿Para cuándo te gustaría tenerlo andando?', true),
    (p_cuenta, 'oferta_zarpe',         'Ofrecer Zarpe', 'Para eso está Zarpe: tu tienda con catálogo, cobro con liga de pago y envíos cotizados. Es para empezar a vender bien. ¿Te hace sentido?', true),
    (p_cuenta, 'oferta_corriente',     'Ofrecer Corriente', 'Para eso está Corriente: un vendedor en WhatsApp que contesta y recomienda, guías y rastreo automáticos, y un resumen diario. Para que el día a día corra solo. ¿Te hace sentido?', true),
    (p_cuenta, 'oferta_oleaje',        'Ofrecer Oleaje', 'Para eso está Oleaje: fotos y video de tus productos, contenido cada mes y anuncios. Para que la marca se vea y se oiga. ¿Te hace sentido?', true),
    (p_cuenta, 'oferta_marea',         'Ofrecer Marea', 'Entonces te conviene Marea: tienda, operación y contenido en un solo plan, por etapas. ¿Te hace sentido?', true),
    (p_cuenta, 'oferta_ninguno',       'Cuando no encaja en ningún paquete', 'Déjame pasarle tu caso a Neto para que te diga con honestidad si te podemos ayudar.', true),
    (p_cuenta, 'precio_sin',           'Preguntan precio y no hay precio cargado', 'El precio depende de tu catálogo y de lo que ya tengas. Te lo mando por escrito en una propuesta. ¿Me cuentas un poco de tu negocio para armarla?', true),
    (p_cuenta, 'precio_con',           'Preguntan precio y sí hay precio cargado en Piezas de oferta', '{paquete}: {precio}. Te mando el detalle por escrito en una propuesta.', false),
    (p_cuenta, 'cierre',               'Ya hay datos suficientes', 'Listo, {nombre}. Con esto Neto te prepara una propuesta para {negocio}. Te llega por aquí. Así trabajamos: la IA trabaja, una persona responde y tú apruebas.', true),
    (p_cuenta, 'persona',              'Pide hablar con alguien, está molesto o ya no sé contestar', 'Le paso tu mensaje a Neto ahora mismo. Él se comunica contigo desde su número personal.', true),
    (p_cuenta, 'cliente',              'Ya es cliente', 'Hola, {nombre}. Le paso tu mensaje a Neto ahora mismo y él te contesta.', true),
    (p_cuenta, 'otro_tema',            'Bruma, DJ, eventos, personal o cualquier otro tema', 'Gracias por escribir. Este número ahora es solo de Swells Lab. Para ese tema, escríbele a Neto a neto@swells.mx y él te contesta directo.', true),
    (p_cuenta, 'otro_tema_insiste',    'Insiste con otro tema', 'Con gusto le aviso que escribiste. Neto se comunica contigo desde su número personal.', true),
    (p_cuenta, 'no_leo',               'Manda audio, foto o archivo', 'Por aquí no puedo abrir audios ni archivos. ¿Me lo escribes en un mensaje?', true),
    (p_cuenta, 'baja',                 'Escribe BAJA o pide que no le escriban', 'Entendido. No te volvemos a escribir. Gracias.', true)
  on conflict do nothing;
$$;
revoke all on function privado.whatsapp_sembrar(uuid) from public, anon, authenticated;
create or replace function privado.al_crear_cuenta_whatsapp() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform privado.whatsapp_sembrar(new.id); return new; end $$;
create trigger whatsapp_sembrar after insert on crm.cuentas for each row execute function privado.al_crear_cuenta_whatsapp();
select privado.whatsapp_sembrar(id) from crm.cuentas;

-- Si el reloj está encendido, recoge lo que un aviso de Meta haya dejado sin atender.
select cron.schedule('agentes-whatsapp', '*/5 * * * *', $$select privado.despertar_agente('whatsapp', '{"paso": "turno"}'::jsonb)$$);

-- Aviso en el portal cuando alguien pide hablar contigo, califica o es cliente.
insert into public.notification_rules (event, channel, enabled)
select 'whatsapp', 'in_app', true where not exists (select 1 from public.notification_rules r where r.event = 'whatsapp' and r.channel = 'in_app');
