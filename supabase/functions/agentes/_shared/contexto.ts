// Una corrida de un agente: qué cuenta, en qué modo, con qué configuración, y el registro que deja en crm.agente_corridas.
import { type J, sql } from "./bd.ts";
import { env } from "./entorno.ts";

export type Modo = "sombra" | "activo";
export interface Cuenta { id: string; slug: string; nombre: string; principal: boolean; config: J }
export interface Ctx {
  cuenta: Cuenta; agente: string; paso: string;
  /** Modo con el que corre (ya considera reglas como la de los montajes del radar). */
  modo: Modo;
  /** Corrida forzada en simulado: ningún adaptador real, ni de lectura. */
  simulado: boolean;
  topes: J; horarios: J; modelo: string; modeloRapido: string;
  corrida: { id: string; errores: J[]; detalle: J; adaptadores: Record<string, "real" | "simulado">;
             uso: Record<string, { entrada: number; salida: number; llamadas: number }> };
}

export class ErrorRestriccion extends Error { constructor(public servicio: string, msg: string) { super(msg); } }
export class SinPermiso extends Error {}

/** Elige la implementación de un adaptador y deja registro. `real()` regresa null si falta su secreto. */
export function adaptador<T>(ctx: Ctx, nombre: string, real: () => T | null, simulado: () => T): T & { simulado?: boolean } {
  const r = ctx.simulado ? null : real();
  ctx.corrida.adaptadores[nombre] = r ? "real" : "simulado";
  return (r ?? simulado()) as T & { simulado?: boolean };
}
/** Las credenciales que representan a una persona (correo, LinkedIn, pauta, WhatsApp) solo valen para la cuenta principal. */
export const secretoDeCuenta = (ctx: Ctx, nombre: string): string => (ctx.cuenta.principal ? env(nombre) : "");

/**
 * Permiso para que un adaptador real escriba (enviar, publicar, gastar). Solo existe si el agente está en activo,
 * la corrida no es simulada y hay una fila aprobada, creada también en activo (o, solo en WhatsApp, un texto seguro del guion).
 * Los adaptadores reales lo exigen.
 */
export class Permiso {
  private constructor(public readonly aprobacion: string) {}
  static para(ctx: Ctx, apr: { id: string; estado: string; modo: string } | null | undefined): Permiso | null {
    if (!apr || ctx.simulado || ctx.modo !== "activo" || apr.estado !== "aprobada" || apr.modo !== "activo") return null;
    return new Permiso(apr.id);
  }
  /**
   * La única excepción, autorizada por el dueño para WhatsApp: un texto del guion marcado como seguro.
   * Lo que se aprueba es el texto, una vez. Pide lo mismo que lo demás: agente en activo y corrida real,
   * y además que la lectura del mensaje no haya salido de datos de ejemplo.
   */
  static porGuion(ctx: Ctx, g: { clave: string; segura: boolean } | null | undefined): Permiso | null {
    if (!g?.segura || ctx.agente !== "whatsapp" || ctx.simulado || ctx.modo !== "activo" || ctx.corrida.adaptadores.claude === "simulado") return null;
    return new Permiso("guion:" + g.clave);
  }
  /**
   * La excepción de voz, autorizada por el dueño: una llamada no puede esperar una aprobación, así que lo que se aprueba
   * es cada texto del guion de voz, una vez. Pide lo mismo que la de WhatsApp: agente en activo, corrida real y Claude real.
   * Con este permiso se contesta la llamada y se dice ese texto, tal cual. Nada más.
   */
  static porVoz(ctx: Ctx, g: { clave: string; segura: boolean } | null | undefined): Permiso | null {
    if (!g?.segura || ctx.agente !== "voz" || ctx.simulado || ctx.modo !== "activo" || ctx.corrida.adaptadores.claude === "simulado") return null;
    return new Permiso("voz:" + g.clave);
  }
}
export function exigir(p: Permiso | null | undefined): asserts p is Permiso {
  if (!(p instanceof Permiso)) throw new SinPermiso("escritura real sin aprobación en modo activo");
}

type Resultado = Record<string, unknown> | "nada";
export async function cuentas(id?: string | null): Promise<Cuenta[]> {
  return await sql`select id, slug, nombre, principal, config from crm.cuentas
                   where ${id ?? null}::uuid is null or id = ${id ?? null}::uuid order by principal desc, creada_en` as unknown as Cuenta[];
}

/** Corre un paso de un agente para una cuenta y lo deja en crm.agente_corridas. Si no hubo nada que hacer, no deja fila. */
export async function corrida(cuenta: Cuenta, agente: string, paso: string, o: { simulado?: boolean; siempre?: boolean },
                              f: (ctx: Ctx) => Promise<Resultado>): Promise<J> {
  const [cfg] = await sql`select modo, topes, horarios, modelo, modelo_rapido, privado.modo_efectivo(cuenta_id, agente) as efectivo
                          from crm.config_agentes where cuenta_id = ${cuenta.id} and agente = ${agente}`;
  if (!cfg) return { cuenta: cuenta.slug, omitida: "sin configuración" };
  const simulado = Boolean(o.simulado);
  // Apagado no corre, salvo lo que no puede esperar (una queja, una baja).
  if (cfg.efectivo === "apagado" && !simulado && !o.siempre) return { cuenta: cuenta.slug, omitida: "apagado" };
  const modo: Modo = cfg.efectivo === "activo" ? "activo" : "sombra";
  const [fila] = await sql`insert into crm.agente_corridas (cuenta_id, agente, paso, modo, simulado)
                           values (${cuenta.id}, ${agente}, ${paso}, ${modo}, ${simulado}) returning id`;
  const ctx: Ctx = { cuenta, agente, paso, modo, simulado, topes: cfg.topes ?? {}, horarios: cfg.horarios ?? {},
    modelo: cfg.modelo, modeloRapido: cfg.modelo_rapido, corrida: { id: fila.id, errores: [], detalle: {}, adaptadores: {}, uso: {} } };
  let resultado: Resultado | null = null, fallo: Error | null = null;
  try { resultado = await f(ctx); } catch (e) { fallo = e as Error; }

  if (!fallo && resultado === "nada" && !ctx.corrida.errores.length) {
    await sql`delete from crm.agente_corridas where id = ${fila.id}`;
    return { cuenta: cuenta.slug, nada: true };
  }
  if (fallo) ctx.corrida.errores.push({ mensaje: String(fallo.message).slice(0, 400), fatal: true });
  const tarifas = await sql`select modelo, entrada_usd, salida_usd from crm.tarifas_modelo`;
  let entrada = 0, salida = 0, llamadas = 0, costo = 0;
  for (const [modelo, u] of Object.entries(ctx.corrida.uso)) {
    entrada += u.entrada; salida += u.salida; llamadas += u.llamadas;
    const t = tarifas.find((x) => x.modelo === modelo);
    if (t) costo += (u.entrada * Number(t.entrada_usd) + u.salida * Number(t.salida_usd)) / 1e6;
    else ctx.corrida.detalle.sin_tarifa = modelo;
  }
  const detalle = { ...ctx.corrida.detalle, ...(resultado && resultado !== "nada" ? resultado : {}), adaptadores: ctx.corrida.adaptadores };
  await sql`update crm.agente_corridas set fin = now(), resultado = ${fallo ? "error" : "ok"}, errores = ${sql.json(ctx.corrida.errores)},
            tokens_entrada = ${entrada}, tokens_salida = ${salida}, llamadas_claude = ${llamadas}, costo_usd = ${costo}, detalle = ${sql.json(detalle)}
            where id = ${fila.id}`;
  if (fallo) {
    console.error(`agente ${agente}/${paso} (${cuenta.slug}):`, fallo.message);
    if (fallo instanceof ErrorRestriccion) {
      await sql`select privado.alarmar(${cuenta.id}, 'restriccion', ${agente}, ${"Aviso de restricción de " + fallo.servicio},
                                       ${sql.json({ texto: String(fallo.message).slice(0, 300) })})`;
    }
    const n = Number((await sql`select topes->>'errores_seguidos' as n from crm.config_agentes where cuenta_id = ${cuenta.id} and agente = 'jefe'`)[0]?.n ?? 3);
    const ultimas = await sql`select resultado from crm.agente_corridas where cuenta_id = ${cuenta.id} and agente = ${agente}
                              and resultado <> 'en_curso' order by inicio desc limit ${n}`;
    if (ultimas.length >= n && ultimas.every((u) => u.resultado === "error")) {
      await sql`select privado.alarmar(${cuenta.id}, 'error_repetido', ${agente}, ${`El agente ${agente} falló ${n} veces seguidas`},
                                       ${sql.json({ texto: String(fallo.message).slice(0, 300) })})`;
    }
  }
  return { cuenta: cuenta.slug, corrida: fila.id, resultado: fallo ? "error" : "ok", ...(fallo ? { error: String(fallo.message).slice(0, 200) } : {}), detalle };
}
/**
 * Una corrida que dura varias peticiones (una llamada: contestar, cada turno, colgar). `abrirCorrida` crea la fila o retoma
 * la que ya existe; `sumarCorrida` le suma tokens, costo, errores y detalle, y la cierra cuando se le da un resultado.
 * Regresa null si el agente no tiene configuración o está apagado.
 */
export async function abrirCorrida(cuenta: Cuenta, agente: string, paso: string, id?: string | null): Promise<Ctx | null> {
  const [cfg] = await sql`select topes, horarios, modelo, modelo_rapido, privado.modo_efectivo(cuenta_id, agente) as efectivo
                          from crm.config_agentes where cuenta_id = ${cuenta.id} and agente = ${agente}`;
  if (!cfg || cfg.efectivo === "apagado") return null;
  const modo: Modo = cfg.efectivo === "activo" ? "activo" : "sombra";
  const fila = id ? { id } : (await sql`insert into crm.agente_corridas (cuenta_id, agente, paso, modo, simulado)
                                        values (${cuenta.id}, ${agente}, ${paso}, ${modo}, false) returning id`)[0];
  return { cuenta, agente, paso, modo, simulado: false, topes: cfg.topes ?? {}, horarios: cfg.horarios ?? {},
    modelo: cfg.modelo, modeloRapido: cfg.modelo_rapido, corrida: { id: fila.id, errores: [], detalle: {}, adaptadores: {}, uso: {} } };
}
export async function sumarCorrida(ctx: Ctx, cierre?: { resultado: "ok" | "error"; detalle?: J }): Promise<void> {
  const tarifas = await sql`select modelo, entrada_usd, salida_usd from crm.tarifas_modelo`;
  let entrada = 0, salida = 0, llamadas = 0, costo = 0;
  for (const [modelo, u] of Object.entries(ctx.corrida.uso)) {
    entrada += u.entrada; salida += u.salida; llamadas += u.llamadas;
    const t = tarifas.find((x) => x.modelo === modelo);
    if (t) costo += (u.entrada * Number(t.entrada_usd) + u.salida * Number(t.salida_usd)) / 1e6;
    else ctx.corrida.detalle.sin_tarifa = modelo;
  }
  const detalle = { ...ctx.corrida.detalle, ...(cierre?.detalle ?? {}), adaptadores: ctx.corrida.adaptadores };
  await sql`update crm.agente_corridas set tokens_entrada = tokens_entrada + ${entrada}, tokens_salida = tokens_salida + ${salida},
              llamadas_claude = llamadas_claude + ${llamadas}, costo_usd = costo_usd + ${costo},
              errores = errores || ${sql.json(ctx.corrida.errores)}, detalle = detalle || ${sql.json(detalle)},
              fin = case when ${Boolean(cierre)}::boolean then now() else fin end, resultado = ${cierre?.resultado ?? "en_curso"}
            where id = ${ctx.corrida.id} and resultado = 'en_curso'`;
  ctx.corrida.uso = {}; ctx.corrida.errores = [];
}
/** Un tropiezo que no detiene la corrida (por ejemplo, un prospecto de veinte). Queda en la columna de errores. */
export const anotar = (ctx: Ctx, donde: string, e: unknown) =>
  ctx.corrida.errores.push({ donde, mensaje: String((e as Error)?.message ?? e).slice(0, 300) });
