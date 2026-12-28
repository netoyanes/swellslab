// La cola única. Todo lo que un agente prepara termina aquí, y nada sale sin una fila aprobada.
import { type J, sql } from "./bd.ts";
import type { Ctx } from "./contexto.ts";

export const suprimido = async (cuenta: string, canal: string, valor: string | null | undefined): Promise<boolean> =>
  Boolean(valor) && (await sql`select privado.suprimido(${cuenta}, ${canal}, ${valor!}) as s`)[0].s;
export const suprimir = (cuenta: string, canal: string, valor: string, motivo: string, origen: string) =>
  sql`select privado.suprimir(${cuenta}, ${canal}, ${valor}, ${motivo}, ${origen})`;

export interface Propuesta {
  tipo: "prospecto" | "correo" | "noticia" | "diseno" | "linkedin" | "anuncio" | "reporte" | "referido" | "whatsapp";
  resumen: string; vista_previa: string;
  /** `editable`: campos de texto que la persona puede cambiar antes de aprobar. `para` + `canal`: destinatario (se revisa la supresión). */
  contenido: J; motivo?: string | null; lote?: string | null;
  /** Referencia estable ("prospecto:<id>"): evita duplicar una propuesta que sigue pendiente. */
  objeto?: string | null; venceEnDias?: number | null;
}
/** Deja una propuesta en la cola. Regresa null si el destinatario está suprimido o si ya hay una igual pendiente. */
/** Adaptadores de los que sale el contenido de una propuesta. */
const FUENTES = ["claude", "busqueda_web", "google_places", "meta_anuncios"];
export async function proponer(ctx: Ctx, p: Propuesta): Promise<string | null> {
  const canal = p.contenido?.canal ?? "correo";
  if (p.contenido?.para && await suprimido(ctx.cuenta.id, canal, p.contenido.para)) {
    ctx.corrida.detalle.suprimidos = (ctx.corrida.detalle.suprimidos ?? 0) + 1;
    return null;
  }
  if (p.objeto) {
    const [ya] = await sql`select id from crm.aprobaciones where cuenta_id = ${ctx.cuenta.id} and objeto = ${p.objeto} and estado = 'pendiente' limit 1`;
    if (ya) return null;
  }
  // Si a una corrida real le faltó una credencial y el contenido salió de datos de ejemplo, la fila entra como simulada:
  // se puede ver y aprobar, pero nunca dará permiso para enviar, publicar ni gastar.
  const deEjemplo = ctx.simulado ? [] : FUENTES.filter((f) => ctx.corrida.adaptadores[f] === "simulado");
  const modo = ctx.simulado || deEjemplo.length ? "simulado" : ctx.modo;
  if (deEjemplo.length) p = { ...p, motivo: `Datos de ejemplo: faltó la credencial de ${deEjemplo.join(", ")}. ${p.motivo ?? ""}`.trim() };
  const [a] = await sql`
    insert into crm.aprobaciones (cuenta_id, tipo, agente, resumen, motivo, vista_previa, contenido, modo, lote, objeto, vence_en)
    values (${ctx.cuenta.id}, ${p.tipo}, ${ctx.agente}, ${p.resumen.slice(0, 300)}, ${p.motivo ?? null}, ${p.vista_previa}, ${sql.json(p.contenido)},
            ${modo}, ${p.lote ?? null}, ${p.objeto ?? null}, ${p.venceEnDias ? sql`now() + make_interval(days => ${p.venceEnDias})` : null})
    returning id`;
  ctx.corrida.detalle.propuestas = (ctx.corrida.detalle.propuestas ?? 0) + 1;
  return a.id;
}

export interface Aprobacion { id: string; cuenta_id: string; tipo: string; agente: string; estado: string; modo: string; contenido: J; objeto: string | null; resumen: string }
/** Lo que una persona ya decidió y todavía no se atiende (aprobado o descartado). */
export async function decididas(ctx: Ctx, solo?: string | null): Promise<Aprobacion[]> {
  return await sql`select id, cuenta_id, tipo, agente, estado, modo, contenido, objeto, resumen from crm.aprobaciones
                   where cuenta_id = ${ctx.cuenta.id} and agente = ${ctx.agente} and estado in ('aprobada', 'rechazada') and ejecutada_en is null
                     and (${solo ?? null}::uuid is null or id = ${solo ?? null}::uuid)
                   order by decidida_en limit 50` as unknown as Aprobacion[];
}
export const atendida = (id: string, resultado: J) =>
  sql`update crm.aprobaciones set ejecutada_en = now(), resultado = ${sql.json(resultado)} where id = ${id} and ejecutada_en is null`;
/** El campo editable ya con lo que la persona haya cambiado. */
export const campo = (a: Aprobacion, clave: string): string => String(a.contenido?.editable?.[clave] ?? "");

export const actividad = (cuenta: string, tipo: string, titulo: string, detalle: J = {}, ids: { contacto?: string | null; oportunidad?: string | null } = {}, origen = "agente") =>
  sql`insert into crm.actividades (cuenta_id, tipo, origen, titulo, detalle, contacto_id, oportunidad_id)
      values (${cuenta}, ${tipo}, ${origen}, ${titulo.slice(0, 200)}, ${sql.json(detalle)}, ${ids.contacto ?? null}, ${ids.oportunidad ?? null})`;
export const alarmar = (cuenta: string, tipo: string, agente: string, titulo: string, texto = "") =>
  sql`select privado.alarmar(${cuenta}, ${tipo}, ${agente}, ${titulo}, ${sql.json({ texto: texto.slice(0, 400) })}) as id`;
