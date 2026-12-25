// Convierte un evento crudo de Meta en mensajes del motor. No contesta nada: solo guarda.
import { accesoDe, sql } from "./bd.ts";
import { graph } from "./meta.ts";
import { taparTarjetas } from "./guardas.ts";

// deno-lint-ignore no-explicit-any
type J = any;
interface Entrante { canal: string; tipo: "mensaje" | "comentario"; persona: string; nombre: string | null; id: string;
  texto: string; adjuntos: J[]; fecha: Date; hilo: string | null; eco?: boolean }

async function canalDe(tipo: string, idExterno: string) {
  const [c] = await sql`select id, cuenta_id, tipo, id_externo, config from crm.canales
                        where tipo = ${tipo} and id_externo = ${idExterno} and estado <> 'desconectado'`;
  return c;
}

/** Nombre visible de la persona. Si Meta no lo da, se queda el identificador. */
async function nombreDe(canal: string, persona: string): Promise<string | null> {
  try {
    const token = await accesoDe(canal);
    if (!token) return null;
    const d = await graph<{ name?: string; username?: string }>(persona, { token, consulta: { fields: "name,username" } });
    return d.username ? "@" + d.username : d.name ?? null;
  } catch { return null; }
}

export async function procesarEvento(id: number): Promise<void> {
  const [ev] = await sql`update crm.eventos_meta set intentos = intentos + 1 where id = ${id} and procesado_en is null returning cuerpo`;
  if (!ev) return;
  const cuerpo = ev.cuerpo as J;
  const tipo = cuerpo.object === "instagram" ? "instagram" : cuerpo.object === "page" ? "facebook" : null;
  let cuenta: string | null = null;
  const notas: string[] = [];
  try {
    if (!tipo) throw new Error(`objeto no atendido: ${cuerpo.object}`);
    for (const entrada of cuerpo.entry ?? []) {
      const canal = await canalDe(tipo, String(entrada.id));
      if (!canal) { notas.push(`canal no conectado: ${tipo} ${entrada.id}`); continue; }
      cuenta = canal.cuenta_id;
      const lista: Entrante[] = [];

      for (const m of entrada.messaging ?? []) {
        if (!m.message?.mid) continue; // lecturas, reacciones y botones no son mensajes
        const eco = Boolean(m.message.is_echo);
        lista.push({ canal: canal.id, tipo: "mensaje", persona: String(eco ? m.recipient?.id : m.sender?.id), nombre: null,
          id: m.message.mid, texto: m.message.text ?? "", fecha: new Date(m.timestamp ?? Date.now()), hilo: null, eco,
          adjuntos: (m.message.attachments ?? []).map((a: J) => ({ tipo: a.type })) }); // sin ligas: caducan y pueden traer datos sensibles
      }
      for (const c of entrada.changes ?? []) {
        const v = c.value ?? {};
        if (tipo === "instagram" && c.field === "comments" && v.id) {
          if (String(v.from?.id) === String(entrada.id)) continue; // nuestra propia respuesta
          lista.push({ canal: canal.id, tipo: "comentario", persona: String(v.from?.id), nombre: v.from?.username ? "@" + v.from.username : null,
            id: v.id, texto: v.text ?? "", adjuntos: [], fecha: new Date((entrada.time ?? Date.now() / 1000) * 1000),
            hilo: `${v.media?.id ?? "publicacion"}:${v.from?.id}` });
        } else if (tipo === "facebook" && c.field === "feed" && v.item === "comment" && v.verb === "add" && v.comment_id) {
          if (String(v.from?.id) === String(entrada.id)) continue;
          lista.push({ canal: canal.id, tipo: "comentario", persona: String(v.from?.id), nombre: v.from?.name ?? null,
            id: v.comment_id, texto: v.message ?? "", adjuntos: [], fecha: new Date((v.created_time ?? Date.now() / 1000) * 1000),
            hilo: `${v.post_id ?? "publicacion"}:${v.from?.id}` });
        }
      }

      for (const e of lista) {
        if (!e.persona || e.persona === "undefined") continue;
        if (e.eco) { await guardarEco(canal, e); continue; }
        const conocido = (await sql`select 1 from crm.identidades where cuenta_id = ${canal.cuenta_id} and canal = ${tipo} and valor = ${e.persona} and nombre_visible is not null`).length > 0;
        const nombre = e.nombre ?? (conocido ? null : await nombreDe(canal.id, e.persona));
        await sql`select privado.crm_mensaje_entrante(${e.canal}, ${e.tipo}, ${e.persona}, ${nombre}, ${e.id},
                    ${taparTarjetas(e.texto)}, ${sql.json(e.adjuntos)}, ${e.fecha}, ${e.hilo})`;
      }
    }
    await sql`update crm.eventos_meta set procesado_en = now(), cuenta_id = ${cuenta}, objeto = ${cuerpo.object ?? null},
              error = ${notas.join("; ") || null} where id = ${id}`;
  } catch (e) {
    console.error("evento", id, e);
    // Se reintenta hasta cinco veces; después se deja marcado para revisarlo a mano.
    await sql`update crm.eventos_meta set error = ${String((e as Error).message).slice(0, 500)}, cuenta_id = coalesce(${cuenta}, cuenta_id),
              procesado_en = case when intentos >= 5 then now() end where id = ${id}`;
  }
}

/** Mensaje que alguien del equipo mandó desde la app de Instagram o Facebook: se registra y el asistente ya no contesta ese turno. */
async function guardarEco(canal: J, e: Entrante) {
  const [conv] = await sql`select id from crm.conversaciones where cuenta_id = ${canal.cuenta_id} and canal = ${canal.tipo}
                           and tipo = 'mensaje' and id_externo = ${e.persona}`;
  if (!conv) return;
  const nuevo = await sql`
    insert into crm.mensajes (cuenta_id, conversacion_id, direccion, autor, texto, id_externo, estado, creado_en, enviado_en)
    select ${canal.cuenta_id}, ${conv.id}, 'saliente', 'persona', ${e.texto}, ${e.id}, 'enviado', ${e.fecha}, ${e.fecha}
    where not exists (select 1 from crm.mensajes where cuenta_id = ${canal.cuenta_id} and id_externo = ${e.id})
      and not exists (select 1 from crm.mensajes where conversacion_id = ${conv.id} and direccion = 'saliente' and texto = ${e.texto}
                      and estado in ('por_enviar', 'enviado') and creado_en > now() - interval '15 minutes')
    returning id`;
  if (!nuevo.length) return; // era el eco de algo que mandó el propio sistema
  await sql`update crm.mensajes set atendido_en = now() where conversacion_id = ${conv.id} and direccion = 'entrante' and atendido_en is null and creado_en <= ${e.fecha}`;
  await sql`update crm.conversaciones set ultimo_mensaje_en = greatest(ultimo_mensaje_en, ${e.fecha}), siguiente_seguimiento_en = null where id = ${conv.id}`;
}

export async function procesarPendientes(limite = 25): Promise<number> {
  const filas = await sql`select id from crm.eventos_meta where procesado_en is null and intentos < 5 order by id limit ${limite}`;
  for (const f of filas) await procesarEvento(f.id);
  return filas.length;
}
