-- Agente de voz: contesta las llamadas que entran por WhatsApp. Nace en sombra y con todo su guion sin aprobar.
-- Solo agrega. No toca la función `crm` ni datos que ya existen.

-- ───── el agente ─────
alter table crm.config_agentes drop constraint config_agentes_agente_check;
alter table crm.config_agentes add constraint config_agentes_agente_check
  check (agente in ('radar', 'correo', 'noticias', 'diseno', 'linkedin', 'anuncios', 'jefe', 'whatsapp', 'voz'));

-- ───── el guion de voz vive en la misma tabla que el de texto ─────
-- Son filas aparte: un texto aprobado para chat no vale para voz hasta que marques «segura» en su fila de voz.
alter table crm.whatsapp_guion add column canal text not null default 'texto' check (canal in ('texto', 'voz'));

-- ───── cada llamada: qué pasó, qué se dijo (en texto) y qué quedó pendiente. Nunca audio. ─────
create table crm.voz_llamadas (
  id            uuid primary key default gen_random_uuid(),
  cuenta_id     uuid not null references crm.cuentas(id) on delete cascade,
  llamada_id    text not null,                 -- el identificador que manda Meta
  telefono      text check (telefono ~ '^[0-9]{8,20}$'),
  nombre        text,
  contacto_id   uuid references crm.contactos(id) on delete set null,
  corrida_id    uuid references crm.agente_corridas(id) on delete set null,
  aprobacion_id uuid references crm.aprobaciones(id) on delete set null,
  estado        text not null default 'recibida' check (estado in ('recibida', 'perdida', 'en_curso', 'terminada')),
  motivo        text,                          -- por qué no se contestó o cómo terminó
  turnos        jsonb not null default '[]'::jsonb,   -- [{de, texto, clave, en}]
  expediente    jsonb not null default '{}'::jsonb,
  pendientes    jsonb not null default '[]'::jsonb,
  resumen       text,
  segundos      integer,
  simulado      boolean not null default false,
  recibida_en   timestamptz not null default now(),
  contestada_en timestamptz,
  terminada_en  timestamptz,
  unique (cuenta_id, llamada_id)
);
create index voz_llamadas_recientes on crm.voz_llamadas (cuenta_id, recibida_en desc);
select privado.proteger_tabla('voz_llamadas');
insert into privado.tablas_simuladas (tabla) values ('voz_llamadas');

-- ───── siembra: el agente en sombra y un guion de hotel, todo sin marcar como seguro ─────
create or replace function privado.voz_sembrar(p_cuenta uuid) returns void language sql security definer set search_path = '' as $$
  insert into crm.config_agentes (cuenta_id, agente, topes, horarios)
  values (p_cuenta, 'voz',
    '{"negocio": "Perla Escondida", "tope_mensual_usd": 30, "aviso_al": 0.8, "usd_por_minuto": 0.04, "max_turnos": 20, "max_minutos": 5}',
    '{"dias": [1, 2, 3, 4, 5, 6, 7], "desde": "09:00", "hasta": "19:00"}')
  on conflict do nothing;
  insert into crm.whatsapp_guion (cuenta_id, canal, clave, para_que, texto, segura, activa) values
    (p_cuenta, 'voz', 'voz_saludo',            'Lo primero que dice. Avisa que es un asistente y que la llamada se pasa a texto', 'Hola, habla el asistente de {negocio}. Soy un asistente automático, no una persona. Esta llamada se pasa a texto para darle seguimiento. ¿En qué te ayudo?', false, true),
    (p_cuenta, 'voz', 'voz_es_ia',             'Si preguntan si es una persona', 'Soy un asistente automático de {negocio}. Una persona del equipo lee lo que me digas y te contesta por escrito.', false, true),
    (p_cuenta, 'voz', 'voz_pregunta_llegada',  'Solicitud de reserva: fechas', 'Con gusto. ¿Para qué fechas quieres hospedarte?', false, true),
    (p_cuenta, 'voz', 'voz_pregunta_personas', 'Solicitud de reserva: cuántas personas', '¿Cuántas personas vienen?', false, true),
    (p_cuenta, 'voz', 'voz_pregunta_nombre',   'Solicitud de reserva: a nombre de quién', '¿A nombre de quién dejo la solicitud?', false, true),
    (p_cuenta, 'voz', 'voz_cierre',            'Ya tiene fechas, personas y nombre', 'Listo, {nombre}. Le paso tu solicitud a recepción y te confirman por escrito en este WhatsApp. Gracias por llamar.', false, true),
    (p_cuenta, 'voz', 'voz_precio',            'Preguntan tarifas. Nunca dice una cifra', 'Las tarifas dependen de las fechas. Recepción te las manda por escrito en este WhatsApp.', false, true),
    (p_cuenta, 'voz', 'voz_algo_mas',          'Después de contestar algo', '¿Te ayudo con algo más?', false, true),
    (p_cuenta, 'voz', 'voz_por_escrito',       'Cualquier cosa que el guion no cubre', 'Eso te lo contesta recepción por escrito en este WhatsApp.', false, true),
    (p_cuenta, 'voz', 'voz_persona',           'Pide hablar con alguien, está molesto o el asistente no supo avanzar', 'Le aviso a recepción ahora mismo y te contestan por escrito en este WhatsApp. Gracias por llamar.', false, true),
    (p_cuenta, 'voz', 'voz_huesped',           'Ya tiene una reserva', 'Gracias. Le paso tu recado a recepción ahora mismo y te contestan por escrito en este WhatsApp.', false, true),
    (p_cuenta, 'voz', 'voz_otro_tema',         'Tema que no es del negocio. Da el correo, nunca un teléfono', 'Con este número solo te ayudo con {negocio}. Para otro tema, escribe a neto arroba swells punto eme equis.', false, true),
    (p_cuenta, 'voz', 'voz_no_entendi',        'No se entendió', 'Perdón, no te entendí. ¿Me lo repites?', false, true),
    (p_cuenta, 'voz', 'voz_baja',              'Pide que no lo contacten', 'Entendido. No te volvemos a contactar. Gracias.', false, true),
    (p_cuenta, 'voz', 'voz_despedida',         'Para colgar', 'Gracias por llamar a {negocio}. Hasta luego.', false, true),
    (p_cuenta, 'voz', 'voz_perdida',           'Mensaje de texto que se te propone cuando una llamada no se contestó', 'Hola, vimos tu llamada a {negocio} y no pudimos contestar. ¿En qué te ayudamos? Escríbenos por aquí.', false, true),
    (p_cuenta, 'voz', 'voz_seguimiento',       'Mensaje de texto que se te propone después de una llamada con pendientes', 'Hola, {nombre}. Gracias por llamar a {negocio}. Recibimos lo que nos dijiste y te contestamos por aquí.', false, true),
    -- Datos del negocio: llegan apagados. Escribe el texto real y enciéndelos; mientras, el asistente dice «eso te lo contestan por escrito».
    (p_cuenta, 'voz', 'voz_info_horarios',       'Horas de entrada y salida', 'Escribe aquí las horas de entrada y de salida.', false, false),
    (p_cuenta, 'voz', 'voz_info_ubicacion',      'Dónde está y cómo llegar', 'Escribe aquí dónde está el hotel y cómo llegar.', false, false),
    (p_cuenta, 'voz', 'voz_info_estacionamiento','Estacionamiento', 'Escribe aquí si hay estacionamiento.', false, false),
    (p_cuenta, 'voz', 'voz_info_mascotas',       'Mascotas', 'Escribe aquí si se aceptan mascotas.', false, false),
    (p_cuenta, 'voz', 'voz_info_desayuno',       'Desayuno y alimentos', 'Escribe aquí lo del desayuno.', false, false),
    (p_cuenta, 'voz', 'voz_info_alberca',        'Alberca y playa', 'Escribe aquí lo de la alberca y la playa.', false, false)
  on conflict do nothing;
$$;
revoke all on function privado.voz_sembrar(uuid) from public, anon, authenticated;
create or replace function privado.al_crear_cuenta_voz() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform privado.voz_sembrar(new.id); return new; end $$;
create trigger voz_sembrar after insert on crm.cuentas for each row execute function privado.al_crear_cuenta_voz();
select privado.voz_sembrar(id) from crm.cuentas;
