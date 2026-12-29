-- Ficha de ventas del agente de WhatsApp (propuesta del 28 de diciembre de 2026).
-- CAMBIA textos que ya existen en crm.whatsapp_guion y agrega los nuevos. No toca los textos de voz ni los del taller que no se listan.
-- Guion nuevo: negocio → nombre → qué le duele → cómo vende → resumen confirmado → oferta → para cuándo, correo y ciudad → cierre.
create or replace function privado.ficha_ventas_sembrar(p_cuenta uuid) returns void language sql security definer set search_path = '' as $$
  insert into crm.whatsapp_guion (cuenta_id, clave, para_que, texto, segura, activa) values
    (p_cuenta, 'saludo', 'Primer mensaje cuando no queda claro a qué viene', 'Hola, soy el asistente de Swells Lab. Te atiendo mientras Neto se desocupa. ¿En qué te puedo ayudar?', true, true),
    (p_cuenta, 'saludo_servicio', 'Primer mensaje cuando pregunta por un servicio', 'Hola, soy el asistente de Swells Lab. Qué gusto que escribes. Para orientarte bien, cuéntame: ¿qué negocio tienes y qué vendes?', true, true),
    (p_cuenta, 'saludo_servicio_b', 'Primer mensaje cuando pregunta por un servicio (variante)', 'Hola, aquí el asistente de Swells Lab. Antes de proponerte algo quiero entender tu negocio. ¿A qué te dedicas?', true, true),
    (p_cuenta, 'saludo_conocido', 'Primer mensaje cuando ya dijo qué negocio tiene', 'Hola, soy el asistente de Swells Lab. Gracias por contarme de {negocio}. ¿Con quién tengo el gusto?', true, true),
    (p_cuenta, 'saludo_anuncio', 'Primer mensaje cuando llega de un anuncio o pieza', 'Hola, gracias por escribir. Soy el asistente de Swells Lab. Vi que te interesó {paquete}. Para ver si te queda, cuéntame: ¿qué negocio tienes?', true, true),
    (p_cuenta, 'saludo_radar', 'Llega con código radar o visita: tú le escribiste primero', 'Hola, soy el asistente de Swells Lab. Qué bueno que escribes después del mensaje de Neto. Este chat es un ejemplo de lo que hacemos. ¿Me confirmas el nombre de tu negocio?', true, true),
    (p_cuenta, 'saludo_taller', 'Llega con código taller', 'Hola, soy el asistente de Swells Lab. Gracias por haber estado en el taller. ¿Seguimos con tu negocio donde lo dejaste en la mesa? Cuéntame qué quieres resolver primero.', true, true),
    (p_cuenta, 'pregunta_negocio', 'Falta saber qué negocio tiene', 'Mucho gusto, {nombre}. ¿Qué negocio tienes y qué vendes?', true, true),
    (p_cuenta, 'pregunta_negocio_b', 'Falta el negocio (variante)', 'Cuéntame de tu negocio: ¿qué vendes y a quién?', true, true),
    (p_cuenta, 'pregunta_negocio_c', 'Falta el negocio (variante)', '¿Qué negocio tienes?', true, true),
    (p_cuenta, 'pregunta_nombre', 'Falta el nombre', 'Gracias por contarme de {negocio}. ¿Con quién tengo el gusto?', true, true),
    (p_cuenta, 'pregunta_nombre_b', 'Falta el nombre (variante)', 'Va, ya ubico {negocio}. ¿Cómo te llamas?', true, true),
    (p_cuenta, 'pregunta_nombre_c', 'Falta el nombre (variante)', '¿Con quién tengo el gusto?', true, true),
    (p_cuenta, 'pregunta_dolor', 'Falta saber qué le duele', 'Mucho gusto, {nombre}. En {negocio}, ¿qué es lo que más tiempo te quita hoy?', true, true),
    (p_cuenta, 'pregunta_dolor_b', 'Falta el dolor (variante)', 'Gracias, {nombre}. Si pudieras quitarte una tarea de encima en {negocio}, ¿cuál sería?', true, true),
    (p_cuenta, 'pregunta_dolor_c', 'Falta el dolor (variante)', '¿En qué parte sientes que se te va más tiempo: al contestar, al cobrar, al entregar o al darte a conocer?', true, true),
    (p_cuenta, 'pregunta_como_vende', 'Cómo vende hoy; el dolor no quedó clasificado', 'Gracias por contármelo, {nombre}. ¿Hoy cómo vendes: por WhatsApp, redes, tienda física o en línea?', true, true),
    (p_cuenta, 'pregunta_como_vende_c', 'Cómo vende hoy (sin nombre)', '¿Hoy cómo vendes: por WhatsApp, redes, tienda física o en línea?', true, true),
    (p_cuenta, 'pregunta_como_vende_mensajes', 'Cómo vende; le pesa contestar mensajes', 'Te entiendo: contestar lo mismo todo el día no deja tiempo para lo demás. ¿Por dónde te escriben más: WhatsApp, redes o en persona?', true, true),
    (p_cuenta, 'pregunta_como_vende_cobros', 'Cómo vende; le pesa cobrar', 'Te entiendo: perseguir pagos y comprobantes desgasta. ¿Hoy cómo vendes: por WhatsApp, redes, tienda física o en línea?', true, true),
    (p_cuenta, 'pregunta_como_vende_envios', 'Cómo vende; le pesan los envíos', 'Te entiendo: cotizar envíos y sacar guías a mano se come el día. ¿Hoy cómo vendes: por WhatsApp, redes, tienda física o en línea?', true, true),
    (p_cuenta, 'pregunta_como_vende_reservas', 'Cómo vende; le pesan las reservas o citas', 'Te entiendo: cuando todo depende de que alguien conteste, cualquier descuido pesa. ¿Hoy por dónde te escriben: WhatsApp, redes, correo o teléfono?', true, true),
    (p_cuenta, 'pregunta_como_vende_contenido', 'Cómo vende; le pesa el contenido', 'Te entiendo: publicar seguido cuando también atiendes el negocio es difícil. ¿Hoy por dónde te llegan los clientes: WhatsApp, redes, tienda o en línea?', true, true),
    (p_cuenta, 'resumen', 'Antes de ofrecer: repite lo que entendió', 'Entonces, {nombre}: tienes {negocio}, vendes por {canal} y lo que más te pesa es {dolor_corto}. ¿Lo entendí bien?', true, true),
    (p_cuenta, 'resumen_b', 'Resumen cuando el dolor no quedó clasificado', 'Entonces, {nombre}: tienes {negocio} y vendes por {canal}. ¿Lo entendí bien?', true, true),
    (p_cuenta, 'resumen_corrige', 'Dijo que el resumen está mal', 'Gracias por corregirme. ¿Qué parte entendí mal?', true, true),
    (p_cuenta, 'pregunta_para_cuando', 'Ya aceptó: para cuándo', 'Perfecto, {nombre}. ¿Para cuándo te gustaría tenerlo andando?', true, true),
    (p_cuenta, 'pregunta_para_cuando_b', 'Para cuándo (variante)', '¿Hay alguna fecha que te importe, como una temporada o un lanzamiento?', true, true),
    (p_cuenta, 'pregunta_para_cuando_c', 'Para cuándo (variante)', '¿Es algo para ya, o para los próximos meses?', true, true),
    (p_cuenta, 'pregunta_correo', 'Ya aceptó: correo para la propuesta', '¿A qué correo te llega mejor la propuesta? Solo se usa para eso.', true, true),
    (p_cuenta, 'pregunta_correo_b', 'Correo (variante)', 'Para que la propuesta te llegue por escrito, ¿me compartes un correo?', true, true),
    (p_cuenta, 'pregunta_ciudad', 'Ya aceptó: ciudad', '¿En qué ciudad está {negocio}?', true, true),
    (p_cuenta, 'pregunta_ciudad_b', 'Ciudad (variante)', '¿Desde qué ciudad atiendes, {nombre}?', true, true),
    (p_cuenta, 'seguimiento_1', 'Dejó de contestar (el envío automático no está construido)', 'Sigo por aquí por si quieres continuar. Con un dato más le paso tu caso a Neto.', true, false),
    (p_cuenta, 'seguimiento_2', 'Segundo seguimiento (el envío automático no está construido)', 'Te dejo esto y ya no te escribo: cuando quieras retomar, mándame un mensaje y seguimos donde nos quedamos.', true, false),
    (p_cuenta, 'oferta_zarpe', 'Ofrece Zarpe', 'Por lo que me cuentas, {nombre}, lo tuyo es Zarpe: tu tienda con catálogo ordenado, cobro con liga de pago y envíos cotizados. Es para empezar a vender bien sin hacerlo todo a mano. ¿Quieres que Neto te prepare una propuesta para {negocio}?', true, true),
    (p_cuenta, 'oferta_corriente', 'Ofrece Corriente a quien vende producto', 'Por lo que me cuentas, {nombre}, lo tuyo es Corriente: un vendedor en tu WhatsApp que contesta y recomienda, guías y rastreo automáticos, y un resumen diario para ti. Tú apruebas lo importante. ¿Quieres que Neto te prepare una propuesta para {negocio}?', true, true),
    (p_cuenta, 'oferta_corriente_servicios', 'Ofrece Corriente a un servicio con reservas o citas', 'Por lo que me cuentas, {nombre}, lo tuyo es Corriente: un asistente en tu WhatsApp que contesta a tus clientes a cualquier hora y toma sus solicitudes, con un resumen diario para ti. Tú apruebas lo importante. ¿Quieres que Neto te lo enseñe?', true, true),
    (p_cuenta, 'oferta_oleaje', 'Ofrece Oleaje', 'Por lo que me cuentas, {nombre}, lo tuyo es Oleaje: fotos y video de tus productos, contenido cada mes que tú apruebas antes de publicar, y anuncios. Para que {negocio} se vea y se oiga. ¿Quieres que Neto te prepare una propuesta?', true, true),
    (p_cuenta, 'oferta_marea', 'Ofrece Marea', 'Por lo que me cuentas, {nombre}, te conviene Marea: tienda, operación y contenido en un solo plan, por etapas, para no cambiar todo de golpe. ¿Quieres que Neto te prepare una propuesta para {negocio}?', true, true),
    (p_cuenta, 'oferta_a_medida', 'Pide algo fuera de los paquetes', 'Eso suena a algo a la medida, {nombre}, y también lo hace Swells Lab. Le paso tu caso a Neto para que lo vea contigo. Mientras, ¿me cuentas cómo lo resuelves hoy?', true, true),
    (p_cuenta, 'oferta_ninguno', 'No encaja en ningún paquete', 'Gracias por contarme, {nombre}. No quiero ofrecerte algo que no te sirva. Le paso tu caso a Neto para que te diga con honestidad si te podemos ayudar.', true, true),
    (p_cuenta, 'oferta_no', 'Dijo que no a la oferta', 'Gracias por decírmelo. ¿Qué parte no te convence, o qué te faltó?', true, true),
    (p_cuenta, 'precio_sin', 'Pide precio y no hay precio cargado', 'El precio depende de lo que ya tengas y de por dónde empecemos, y prefiero no darte un número al aire. Va por escrito en la propuesta. ¿Me cuentas un poco de tu negocio para armarla?', true, true),
    (p_cuenta, 'precio_con', 'Pide precio y sí hay precio cargado', '{paquete}: {precio}. El detalle de qué incluye te llega por escrito en la propuesta. ¿Quieres que Neto te la prepare?', false, true),
    (p_cuenta, 'objecion_caro', 'Objeción: está caro', 'Tiene sentido cuidarlo. Por eso se empieza por lo que más tiempo te quita, no por todo. Neto te manda la propuesta por partes, con precio por escrito, para que elijas por dónde entrar. ¿Le pido que te la prepare?', true, true),
    (p_cuenta, 'objecion_ya_tengo', 'Objeción: ya tiene quién se lo haga', 'Qué bueno que ya tienes apoyo. No se trata de cambiarlo: el Lab se encarga del trabajo repetido, como contestar, cobrar y dar seguimiento. ¿Quieres que Neto revise contigo si hay algo que sí te sume?', true, true),
    (p_cuenta, 'objecion_tiempo', 'Objeción: no tiene tiempo', 'Justo para eso es. De tu parte hace falta una plática con Neto y aprobar lo importante; el montaje lo hace el Lab. ¿Le pido que te busque en un horario que te quede?', true, true),
    (p_cuenta, 'objecion_ia', 'Objeción: no confía en la IA', 'Es una duda sana. Aquí la IA hace el trabajo repetido, una persona responde por él y tú apruebas lo que cobra o habla a tu nombre. Nada importante sale sin tu visto bueno. ¿Quieres que Neto te lo enseñe con un ejemplo?', true, true),
    (p_cuenta, 'objecion_lo_pienso', 'Objeción: lo piensa', 'Claro, tómate tu tiempo. Si quieres, Neto te manda la propuesta por escrito para que la revises con calma y sin compromiso. ¿Le pido que te la mande?', true, true),
    (p_cuenta, 'objecion_casos', 'Objeción: pide casos o clientes', 'Swells Lab está empezando y todavía no publica casos. Lo que sí puedo enseñarte es cómo funciona: este mismo chat es un ejemplo. Neto te puede mostrar una demostración con tu negocio. ¿Te interesa?', true, true),
    (p_cuenta, 'objecion_info', 'Objeción: mándame información', 'Claro. Aquí está todo: www.swells.mx. Y si me cuentas qué negocio tienes, te digo qué parte es la que te sirve.', true, true),
    (p_cuenta, 'objecion_tiempo_entrega', 'Objeción: cuánto se tardan', 'Depende de lo que ya tengas. Se arma por etapas y el tiempo de cada una va por escrito en la propuesta. ¿Quieres que Neto te la prepare?', true, true),
    (p_cuenta, 'persona', 'Pasa a Neto', 'Le paso tu mensaje a Neto ahora mismo. Él te contesta en persona por este chat.', true, true),
    (p_cuenta, 'persona_ingles', 'Escriben en otro idioma; pasa a Neto', 'Thanks for writing. I’m the Swells Lab assistant. I’m passing your message to Neto now and he will reply to you personally here.', false, true),
    (p_cuenta, 'otro_tema', 'Tema que no es de Swells Lab', 'Gracias por escribir. Este número es solo de Swells Lab. Para ese tema, escríbele a Neto a neto@swells.mx y él te contesta directo.', true, true),
    (p_cuenta, 'otro_tema_insiste', 'Insiste con otro tema', 'Con gusto le aviso que escribiste. Para que te conteste directo, el correo es neto@swells.mx.', true, true),
    (p_cuenta, 'cierre', 'Aceptó, dio correo y hay plazo fijado', 'Listo, {nombre}. Neto prepara la propuesta para {negocio} y te llega a tu correo en {plazo}. Así trabajamos: la IA trabaja, una persona responde y tú apruebas. Si surge algo antes, escríbeme por aquí.', true, true),
    (p_cuenta, 'cierre_sin_correo', 'Aceptó y no dio correo, o no hay plazo fijado', 'Listo, {nombre}. Le paso todo a Neto para que prepare la propuesta de {negocio} y él te escribe por aquí. Así trabajamos: la IA trabaja, una persona responde y tú apruebas.', true, true),
    (p_cuenta, 'cierre_demo', 'Aceptó ver la demostración', 'Listo, {nombre}. Le aviso a Neto para que te enseñe cómo se vería en {negocio}. Él te escribe por aquí para ponerse de acuerdo contigo.', true, true),
    (p_cuenta, 'es_ia', 'Preguntan si es una persona', 'Soy un asistente virtual de Swells Lab, no una persona. Neto lee estas conversaciones y te atiende él cuando hace falta. La IA trabaja, una persona responde y tú apruebas.', true, true),
    (p_cuenta, 'evento_cuantos', 'Falta saber cuántos lugares', '¿Cuántos lugares necesitas? Por aquí puedo tomar de 1 a 4.', true, true),
    (p_cuenta, 'evento_pago', 'Manda la liga de pago', 'Listo, {nombre}. Para {lugares} en {evento}, paga aquí: {liga} Cuando pagues, mándame por aquí la foto de tu comprobante. Tu lugar queda firme cuando Neto confirme el pago.', true, true)
  on conflict (cuenta_id, clave) do update set para_que = excluded.para_que, texto = excluded.texto, segura = excluded.segura, activa = excluded.activa;
$$;
revoke all on function privado.ficha_ventas_sembrar(uuid) from public, anon, authenticated;
create or replace function privado.al_crear_cuenta_ficha_ventas() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform privado.ficha_ventas_sembrar(new.id); return new; end $$;
revoke all on function privado.al_crear_cuenta_ficha_ventas() from public, anon, authenticated;
-- El nombre empieza con «zz» para correr después de las siembras anteriores.
create trigger zz_ficha_ventas_sembrar after insert on crm.cuentas for each row execute function privado.al_crear_cuenta_ficha_ventas();
select privado.ficha_ventas_sembrar(id) from crm.cuentas;
