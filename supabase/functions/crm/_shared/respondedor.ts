// Respondedor: redacta con la ficha, revisa con las guardas y deja el mensaje esperando aprobación
// (o en la fila de salida, si la ficha está marcada como segura y la cuenta lo permite).
import { accesoDe, avisar, sql } from "./bd.ts";
import { type Ficha, revisar } from "./guardas.ts";
import { hayIA, responder, seguimiento } from "./ia.ts";
import { enviarMensaje, ErrorMeta, responderComentario } from "./meta.ts";

// deno-lint-ignore no-explicit-any
type J = any;
const VENTANA = "24 hours";

const presentacion = (cuenta: J) => {
  const p = String(cuenta.config?.presentacion ?? "");
  // Pase lo que pase en los ajustes, se presenta como asistente virtual.
  return /asistente virtual/i.test(p) ? p : `Hola, soy el asistente virtual de ${cuenta.nombre}.`;
};
const fichasDe = async (cuenta: string): Promise<Ficha[]> =>
  (await sql`select clave, nombre, descripcion, segura, hechos, precios, palabras, liga from crm.fichas
             where cuenta_id = ${cuenta} and activa order by nombre`) as unknown as Ficha[];
const platicaDe = async (conv: string) =>
  (await sql`select direccion, texto from (select direccion, texto, creado_en from crm.mensajes
             where conversacion_id = ${conv} and estado in ('recibido', 'enviado') order by creado_en desc limit 14) t order by creado_en`)
    .map((m) => `${m.direccion === "entrante" ? "Cliente" : "Asistente"}: ${m.texto}`).join("\n");

/** Deja un mensaje saliente: en borrador con su aprobación, o directo a la fila si es seguro. */
async function proponer(v: J, texto: string, o: { seguro: boolean; motivo: string; respondeA: string | null }) {
  const primero = (await sql`select 1 from crm.mensajes where conversacion_id = ${v.id} and direccion = 'saliente' and estado = 'enviado' limit 1`).length === 0;
  const final = (primero ? presentacion(v.cuenta) + " " : "") + texto;
  const auto = o.seguro && v.cuenta.config?.respuestas_automaticas === true;
  const [m] = await sql`insert into crm.mensajes (cuenta_id, conversacion_id, direccion, autor, texto, estado, responde_a)
                        values (${v.cuenta_id}, ${v.id}, 'saliente', 'ia', ${final}, ${auto ? "por_enviar" : "borrador"}, ${o.respondeA}) returning id`;
  if (!auto) {
    await sql`insert into crm.aprobaciones (cuenta_id, tipo, mensaje_id, resumen, motivo, vence_en)
              values (${v.cuenta_id}, 'respuesta', ${m.id}, ${"Respuesta para " + v.contacto}, ${o.motivo},
                      ${v.ultimo_entrante_en}::timestamptz + ${VENTANA}::interval)`;
    await avisar(v.cuenta_id, "aprobacion_pendiente", "Respuesta por aprobar: " + v.contacto, final.slice(0, 200), "/studio/crm/bandeja/" + v.id);
  }
}

async function pasarAPersona(v: J, porque: string) {
  await sql`update crm.conversaciones set estado = 'espera_persona', siguiente_seguimiento_en = null where id = ${v.id}`;
  await sql`insert into crm.actividades (cuenta_id, tipo, origen, titulo, detalle, contacto_id, conversacion_id)
            values (${v.cuenta_id}, 'requiere_persona', 'meta', ${v.contacto + " necesita a una persona"}, ${sql.json({ motivo: porque })}, ${v.contacto_id}, ${v.id})`;
  await avisar(v.cuenta_id, "requiere_persona", v.contacto + " necesita a una persona", porque, "/studio/crm/bandeja/" + v.id);
}

/** Entrantes que nadie ha atendido: un turno por conversación. */
export async function atenderEntrantes(limite = 8): Promise<number> {
  const convs = await sql`
    select v.id, v.cuenta_id, v.contacto_id, v.canal, v.tipo, v.estado, v.ultimo_entrante_en, k.nombre as contacto, k.baja_en,
           jsonb_build_object('nombre', c.nombre, 'config', c.config) as cuenta,
           v.ultimo_entrante_en + ${VENTANA}::interval > now() as en_ventana
    from crm.conversaciones v join crm.contactos k on k.id = v.contacto_id join crm.cuentas c on c.id = v.cuenta_id
    where exists (select 1 from crm.mensajes m where m.conversacion_id = v.id and m.direccion = 'entrante' and m.atendido_en is null)
    order by v.ultimo_entrante_en limit ${limite}`;
  for (const v of convs) {
    const nuevos = await sql`update crm.mensajes set atendido_en = now()
                             where conversacion_id = ${v.id} and direccion = 'entrante' and atendido_en is null returning id, texto, id_externo, creado_en`;
    if (!nuevos.length) continue;
    try {
      if (v.baja_en || v.estado !== "abierta" || !v.en_ventana || v.cuenta.config?.respondedor_activo === false) continue;
      nuevos.sort((a, b) => +a.creado_en - +b.creado_en);
      const mensaje = nuevos.map((n) => n.texto).filter(Boolean).join("\n");
      const respondeA = nuevos[nuevos.length - 1].id_externo;
      // Lo que quedó redactado para un mensaje anterior ya no aplica.
      await sql`update crm.aprobaciones a set estado = 'vencida', motivo = 'la persona escribió otra vez'
                from crm.mensajes m where a.mensaje_id = m.id and m.conversacion_id = ${v.id} and a.estado = 'pendiente'`;
      await sql`update crm.mensajes set estado = 'descartado' where conversacion_id = ${v.id} and estado = 'borrador'`;

      const fichas = await fichasDe(v.cuenta_id);
      if (!mensaje.trim()) { await pasarAPersona(v, "mandó un archivo o un mensaje sin texto"); continue; }
      if (!fichas.length || !hayIA()) { await pasarAPersona(v, !fichas.length ? "no hay fichas activas" : "falta la clave de Claude"); continue; }

      const platica = await platicaDe(v.id);
      let turno = await responder(v.cuenta.nombre, fichas, { canal: v.canal, platica, mensaje });
      let ficha = fichas.find((f) => f.clave === turno.ficha);
      let rev = ficha && turno.sabe && !turno.quiere_persona ? revisar(turno.respuesta, ficha) : null;
      if (rev && !rev.ok) { // una segunda oportunidad, diciéndole qué estuvo mal
        turno = await responder(v.cuenta.nombre, fichas, { canal: v.canal, platica, mensaje, correccion: rev.motivo });
        ficha = fichas.find((f) => f.clave === turno.ficha);
        rev = ficha && turno.sabe && !turno.quiere_persona ? revisar(turno.respuesta, ficha) : null;
      }
      if (!rev || !rev.ok || !ficha) {
        const porque = turno.quiere_persona ? "pidió hablar con una persona" : !ficha || !turno.sabe ? "preguntó algo que no está en las fichas" : `la respuesta no pasó la revisión (${(rev as J)?.motivo})`;
        await pasarAPersona(v, porque);
        await proponer(v, "Le paso tu mensaje a una persona del equipo para que te conteste.", { seguro: true, motivo: porque, respondeA });
        continue;
      }
      await sql`update crm.conversaciones set ficha_clave = ${ficha.clave} where id = ${v.id}`;
      await proponer(v, rev.texto, { seguro: ficha.segura, motivo: ficha.segura ? "las respuestas automáticas están apagadas" : "la ficha pide aprobación", respondeA });
    } catch (e) {
      console.error("respondedor", v.id, e);
      await pasarAPersona(v, "el asistente falló: " + String((e as Error).message).slice(0, 120));
    }
  }
  return convs.length;
}

/** Saca lo que está en la fila. Aquí se hacen cumplir BAJA y la ventana de 24 horas, sin excepción. */
export async function enviarPendientes(limite = 20): Promise<number> {
  let n = 0;
  for (let i = 0; i < limite; i++) {
    const seguir = await sql.begin(async (tx) => {
      const [m] = await tx`
        select m.id, m.texto, m.autor, m.responde_a, m.conversacion_id, m.cuenta_id, v.tipo, v.id_externo as persona_o_hilo, v.canal_id,
               v.seguimientos, k.baja_en, k.nombre as contacto, c.config as cuenta_config,
               coalesce(v.ultimo_entrante_en + ${VENTANA}::interval > now(), false) as en_ventana
        from crm.mensajes m join crm.conversaciones v on v.id = m.conversacion_id
        join crm.contactos k on k.id = v.contacto_id join crm.cuentas c on c.id = m.cuenta_id
        where m.estado = 'por_enviar' order by m.creado_en limit 1 for update of m skip locked`;
      if (!m) return false;
      const descartar = (porque: string) => tx`update crm.mensajes set estado = 'descartado', error = ${porque} where id = ${m.id}`;
      if (m.baja_en) { await descartar("la persona pidió BAJA"); return true; }
      if (!m.en_ventana) { await descartar("fuera de la ventana de 24 horas"); return true; }
      const [canal] = m.canal_id ? await tx`select id, tipo, id_externo, config, estado from crm.canales where id = ${m.canal_id}` : [];
      const token = canal?.estado === "activo" ? await accesoDe(canal.id) : null;
      if (!canal || !token) { await tx`update crm.mensajes set estado = 'error', error = 'el canal no está conectado' where id = ${m.id}`; return true; }
      try {
        const id = m.tipo === "comentario"
          ? await responderComentario(canal as J, token, m.responde_a, m.texto)
          : await enviarMensaje(canal as J, token, m.persona_o_hilo, m.texto);
        await tx`update crm.mensajes set estado = 'enviado', enviado_en = now(), id_externo = ${id || null}, error = null where id = ${m.id}`;
        const horas: number[] = Array.isArray(m.cuenta_config?.seguimiento_horas) ? m.cuenta_config.seguimiento_horas : [4, 20];
        const espera = m.tipo === "mensaje" && m.seguimientos < 2 ? Number(horas[m.seguimientos] ?? 0) : 0;
        await tx`update crm.conversaciones set ultimo_mensaje_en = now(),
                 siguiente_seguimiento_en = case when ${espera > 0} and estado = 'abierta' then now() + make_interval(mins => ${Math.round(espera * 60)}) end
                 where id = ${m.conversacion_id}`;
        n++;
      } catch (e) {
        const err = e as ErrorMeta;
        await tx`update crm.mensajes set estado = 'error', error = ${String(err.message).slice(0, 300)} where id = ${m.id}`;
        if (err instanceof ErrorMeta && err.acceso) {
          await tx`update crm.canales set estado = 'vencido', ultimo_error = ${err.message} where id = ${canal.id}`;
          await avisar(m.cuenta_id, "canal_error", "Hay que volver a conectar " + canal.tipo, err.message, "/studio/crm/conexiones");
        }
      }
      return true;
    });
    if (!seguir) break;
  }
  return n;
}

/** Máximo dos seguimientos por conversación, solo dentro de la ventana y solo si lo último fue nuestro. */
export async function seguimientos(limite = 8): Promise<number> {
  const convs = await sql`
    select v.id, v.cuenta_id, v.contacto_id, v.canal, v.seguimientos, v.ficha_clave, v.ultimo_entrante_en, k.nombre as contacto,
           jsonb_build_object('nombre', c.nombre, 'config', c.config) as cuenta,
           v.ultimo_entrante_en + ${VENTANA}::interval > now() + interval '10 minutes' as en_ventana
    from crm.conversaciones v join crm.contactos k on k.id = v.contacto_id join crm.cuentas c on c.id = v.cuenta_id
    where v.siguiente_seguimiento_en <= now() and v.estado = 'abierta' and v.tipo = 'mensaje' and v.seguimientos < 2 and k.baja_en is null
    order by v.siguiente_seguimiento_en limit ${limite}`;
  for (const v of convs) {
    await sql`update crm.conversaciones set siguiente_seguimiento_en = null where id = ${v.id}`;
    try {
      const [ultimo] = await sql`select direccion from crm.mensajes where conversacion_id = ${v.id} and estado in ('recibido', 'enviado', 'borrador', 'por_enviar') order by creado_en desc limit 1`;
      const ficha = (await fichasDe(v.cuenta_id)).find((f) => f.clave === v.ficha_clave);
      if (!v.en_ventana || ultimo?.direccion !== "saliente" || !ficha || !hayIA() || v.cuenta.config?.respondedor_activo === false) continue;
      const numero = v.seguimientos + 1;
      const rev = revisar(await seguimiento(v.cuenta.nombre, ficha, await platicaDe(v.id), numero), ficha, ["BAJA"]);
      if (!rev.ok) continue;
      await sql`update crm.conversaciones set seguimientos = ${numero} where id = ${v.id}`; // la base no deja pasar de 2
      await proponer(v, rev.texto, { seguro: ficha.segura, motivo: `seguimiento ${numero} de 2`, respondeA: null });
    } catch (e) { console.error("seguimiento", v.id, e); }
  }
  return convs.length;
}

/** Lo que nadie aprobó antes de que se cerrara la ventana ya no puede salir. */
export async function vencerAprobaciones() {
  const v = await sql`update crm.aprobaciones set estado = 'vencida', motivo = 'se cerró la ventana de 24 horas'
                      where estado = 'pendiente' and tipo = 'respuesta' and vence_en <= now() returning mensaje_id`;
  if (v.length) await sql`update crm.mensajes set estado = 'descartado', error = 'no se aprobó a tiempo' where id in ${sql(v.map((x) => x.mensaje_id))}`;
}
