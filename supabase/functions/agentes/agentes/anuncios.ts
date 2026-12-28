// Agente 8 · Anuncios. Lee cada día la cuenta publicitaria propia, cruza con el CRM por código de origen y propone acciones a la cola.
// Las cifras y las razones salen de cuentas hechas en código, no del modelo. Ejecuta solo lo aprobado y nunca crea campañas.
// El tope mensual vive en la configuración y se revisa otra vez al ejecutar: una acción que lo rebase se rechaza aunque esté aprobada.
import { type J, sql } from "../_shared/bd.ts";
import { anotar, type Ctx, ErrorRestriccion, Permiso } from "../_shared/contexto.ts";
import { actividad, alarmar, atendida, campo, decididas, proponer } from "../_shared/cola.ts";
import { dinero } from "../_shared/guardas.ts";
import { inicioDelMes, mazatlan } from "../_shared/tiempo.ts";
import { type Lectura, metaAnuncios } from "../adaptadores/meta_anuncios.ts";
import { registrar } from "../registro.ts";

export type Tipo = "pausar_anuncio" | "mover_presupuesto" | "cambiar_pieza" | "pausar_todo";
export interface Accion { tipo: Tipo; monto_mxn: number; razon: string; anuncio_id?: string; anuncio?: string; de_conjunto?: string; a_conjunto?: string }
export interface Cruce { conversaciones: number; calificadas: number; por_codigo: Record<string, { conversaciones: number; calificadas: number }> }
export interface Topes { mensual_mxn: number; paro_gasto_mxn: number; paro_costo_conversacion_mxn: number; minimo_para_juzgar_mxn: number }
export const topesDe = (t: J): Topes => ({ mensual_mxn: Number(t.mensual_mxn ?? 3000), paro_gasto_mxn: Number(t.paro_gasto_mxn ?? 1000),
  paro_costo_conversacion_mxn: Number(t.paro_costo_conversacion_mxn ?? 80), minimo_para_juzgar_mxn: Number(t.minimo_para_juzgar_mxn ?? 150) });

export const codigoDe = (nombre: string) => nombre.toLowerCase().match(/\b(ig|fb)-(zarpe|corriente|oleaje|marea)\b/)?.[0] ?? null;
/** Días que le quedan al mes, contando hoy, en hora de Mazatlán. */
export function diasRestantes(d = new Date()): number {
  const [a, m, dia] = mazatlan(d).fecha.split("-").map(Number);
  return new Date(Date.UTC(a, m, 0)).getUTCDate() - dia + 1;
}
const diarioActivo = (l: Lectura) => l.conjuntos.filter((c) => c.activo).reduce((s, c) => s + c.presupuesto_diario, 0);

/**
 * El candado del tope mensual. Regresa el motivo del rechazo, o null si la acción cabe.
 * Pausar siempre cabe (solo baja el gasto). Mover presupuesto no puede subir el total diario, y lo que falta por gastar
 * en el mes, sumado a lo ya gastado, no puede pasar del tope.
 */
export function validarAccion(a: Pick<Accion, "tipo" | "monto_mxn" | "de_conjunto" | "a_conjunto">, l: Lectura, tope: number, hoy = new Date()): string | null {
  if (a.tipo === "pausar_anuncio" || a.tipo === "pausar_todo" || a.tipo === "cambiar_pieza") return null;
  if (a.tipo !== "mover_presupuesto") return "acción desconocida";
  if (!(a.monto_mxn > 0)) return "el monto debe ser mayor que cero";
  const de = l.conjuntos.find((c) => c.id === a.de_conjunto), hacia = l.conjuntos.find((c) => c.id === a.a_conjunto);
  if (!de || !hacia || de.id === hacia.id) return "los conjuntos no existen en la cuenta";
  if (l.gasto_mes >= tope) return `ya se gastó el tope mensual de ${dinero(tope)}`;
  if (de.presupuesto_diario - a.monto_mxn < 20) return `el conjunto de origen solo tiene ${dinero(de.presupuesto_diario)} al día`;
  // Si el origen está en pausa, moverle dinero a uno activo sí sube el gasto: se cuenta el total que quedaría activo.
  const despues = diarioActivo(l) - (de.activo ? a.monto_mxn : 0) + (hacia.activo ? a.monto_mxn : 0);
  const proyectado = l.gasto_mes + despues * diasRestantes(hoy);
  if (proyectado > tope) return `rebasa el tope mensual: con ${dinero(l.gasto_mes)} gastados y ${dinero(despues)} al día, el mes cerraría en ${dinero(proyectado)} (tope ${dinero(tope)})`;
  return null;
}

/** Las propuestas del día. Reglas fijas, con monto en pesos y razón. */
export function proponerAcciones(l: Lectura, x: Cruce, t: Topes, hoy = new Date()): Accion[] {
  const activos = l.anuncios.filter((a) => a.activo), diario = diarioActivo(l), dias = diasRestantes(hoy);
  const costo = l.conversaciones_mes > 0 ? l.gasto_mes / l.conversaciones_mes : null;
  const cifra = `Van ${dinero(l.gasto_mes)} gastados en el mes, ${l.conversaciones_mes} conversaciones iniciadas${costo ? ` (${dinero(costo)} por conversación)` : ""} y ${x.calificadas} calificadas.`;
  if (!activos.length) return [];
  if (l.gasto_mes >= t.mensual_mxn) return [{ tipo: "pausar_todo", monto_mxn: Math.round(diario * dias), razon: `Se llegó al tope mensual de ${dinero(t.mensual_mxn)}. ${cifra}` }];
  // Regla de paro: al llegar al punto de revisión, si la conversación sale cara o nadie calificó, se propone pausar todo.
  if (l.gasto_mes >= t.paro_gasto_mxn && (costo === null || costo > t.paro_costo_conversacion_mxn || x.calificadas === 0)) {
    const porque = costo === null ? "no hay conversaciones" : costo > t.paro_costo_conversacion_mxn ? `la conversación cuesta más de ${dinero(t.paro_costo_conversacion_mxn)}` : "nadie calificó";
    return [{ tipo: "pausar_todo", monto_mxn: Math.round(diario * dias), razon: `Regla de paro: ${porque}. ${cifra} El monto es lo que se dejaría de gastar en lo que queda del mes.` }];
  }
  const sal: Accion[] = [];
  if (l.gasto_mes + diario * dias > t.mensual_mxn)
    sal.push({ tipo: "pausar_todo", monto_mxn: Math.round(l.gasto_mes + diario * dias - t.mensual_mxn), razon: `Con ${dinero(diario)} al día el mes cerraría en ${dinero(l.gasto_mes + diario * dias)}, arriba del tope de ${dinero(t.mensual_mxn)}. Pausa todo o baja el presupuesto en Meta. El monto es lo que se pasaría.` });
  const medio = activos.reduce((s, a) => s + a.gasto_7d, 0) / Math.max(1, activos.reduce((s, a) => s + a.conversaciones_7d, 0));
  for (const a of activos) {
    if (a.gasto_7d < t.minimo_para_juzgar_mxn) continue;
    if (a.conversaciones_7d === 0) sal.push({ tipo: "pausar_anuncio", anuncio_id: a.id, anuncio: a.nombre, monto_mxn: Math.round(a.gasto_7d), razon: `«${a.nombre}» gastó ${dinero(a.gasto_7d)} en 7 días y no inició ninguna conversación.` });
    else if (activos.length > 1 && a.gasto_7d / a.conversaciones_7d > 2 * medio)
      sal.push({ tipo: "cambiar_pieza", anuncio_id: a.id, anuncio: a.nombre, monto_mxn: Math.round(a.gasto_7d), razon: `«${a.nombre}» paga ${dinero(a.gasto_7d / a.conversaciones_7d)} por conversación, más del doble del promedio (${dinero(medio)}). Se pausa esta pieza y tú subes la nueva.` });
  }
  // Mover presupuesto: del conjunto más caro al más barato, una quinta parte, si los dos tienen datos suficientes.
  const porConjunto = l.conjuntos.filter((c) => c.activo).map((c) => {
    const suyos = activos.filter((a) => a.conjunto_id === c.id);
    return { c, gasto: suyos.reduce((s, a) => s + a.gasto_7d, 0), conv: suyos.reduce((s, a) => s + a.conversaciones_7d, 0) };
  }).filter((k) => k.gasto >= t.minimo_para_juzgar_mxn && k.conv >= 2).sort((p, q) => p.gasto / p.conv - q.gasto / q.conv);
  if (porConjunto.length >= 2) {
    const mejor = porConjunto[0], peor = porConjunto.at(-1)!;
    if (mejor.gasto / mejor.conv < 0.6 * (peor.gasto / peor.conv)) {
      const mover: Accion = { tipo: "mover_presupuesto", de_conjunto: peor.c.id, a_conjunto: mejor.c.id, monto_mxn: Math.max(10, Math.floor(peor.c.presupuesto_diario * 0.2 / 10) * 10),
        razon: `«${mejor.c.nombre}» paga ${dinero(mejor.gasto / mejor.conv)} por conversación y «${peor.c.nombre}» paga ${dinero(peor.gasto / peor.conv)}. Se pasan pesos diarios del segundo al primero; el total diario no cambia.` };
      if (!validarAccion(mover, l, t.mensual_mxn, hoy)) sal.push(mover);
    }
  }
  return sal;
}

/** Cruce con el CRM: conversaciones del mes donde la persona escribió el código de origen, y cuántas de esas personas ya tienen una oportunidad. */
async function cruzar(ctx: Ctx, codigos: string[]): Promise<Cruce> {
  const x: Cruce = { conversaciones: 0, calificadas: 0, por_codigo: {} };
  for (const codigo of codigos) {
    const [r] = await sql`with c as (
        select distinct v.contacto_id from crm.conversaciones v join crm.mensajes m on m.conversacion_id = v.id
        where v.cuenta_id = ${ctx.cuenta.id} and v.canal in ('instagram', 'facebook') and m.direccion = 'entrante' and m.creado_en >= ${inicioDelMes()} and m.texto ilike ${"%" + codigo + "%"})
      select count(*)::int as conversaciones, count(*) filter (where exists (select 1 from crm.oportunidad_contactos o where o.contacto_id = c.contacto_id))::int as calificadas from c`;
    x.por_codigo[codigo] = { conversaciones: r.conversaciones, calificadas: r.calificadas };
    x.conversaciones += r.conversaciones; x.calificadas += r.calificadas;
  }
  return x;
}

const TITULO: Record<Tipo, (a: Accion) => string> = {
  pausar_todo: () => "Pausar todos los anuncios", pausar_anuncio: (a) => `Pausar «${a.anuncio}»`, cambiar_pieza: (a) => `Cambiar la pieza de «${a.anuncio}»`,
  mover_presupuesto: (a) => `Mover ${dinero(a.monto_mxn)} diarios entre conjuntos`,
};

async function dia(ctx: Ctx) {
  const ads = metaAnuncios(ctx), l = await ads.leer(), t = topesDe(ctx.topes), hoy = mazatlan();
  if (l.moneda !== "MXN") throw new Error(`La cuenta publicitaria está en ${l.moneda || "otra moneda"}, no en pesos: no se calcula nada para no confundir montos.`);
  const ayer = mazatlan(new Date(Date.now() - 86400000)).fecha;
  for (const a of l.anuncios) {
    await sql`insert into crm.anuncios_diario (cuenta_id, fecha, anuncio_id, anuncio, conjunto_id, conjunto, codigo_origen, activo, gasto_mxn, conversaciones, gasto_7d_mxn, conversaciones_7d, simulado)
      values (${ctx.cuenta.id}, ${ayer}, ${a.id}, ${a.nombre}, ${a.conjunto_id}, ${a.conjunto}, ${codigoDe(a.nombre)}, ${a.activo}, ${a.gasto_ayer}, ${a.conversaciones_ayer}, ${a.gasto_7d}, ${a.conversaciones_7d}, ${ctx.simulado})
      on conflict (cuenta_id, fecha, anuncio_id, simulado) do update set gasto_mxn = excluded.gasto_mxn, conversaciones = excluded.conversaciones, gasto_7d_mxn = excluded.gasto_7d_mxn,
        conversaciones_7d = excluded.conversaciones_7d, activo = excluded.activo`;
  }
  const x = await cruzar(ctx, [...new Set(l.anuncios.map((a) => codigoDe(a.nombre)).filter(Boolean) as string[])]);
  const costo = l.conversaciones_mes > 0 ? Math.round(l.gasto_mes / l.conversaciones_mes * 100) / 100 : null;
  await sql`insert into crm.anuncios_resumen (cuenta_id, fecha, gasto_mes_mxn, conversaciones_mes, costo_conversacion_mxn, calificadas, por_codigo, simulado)
    values (${ctx.cuenta.id}, ${hoy.fecha}, ${l.gasto_mes}, ${l.conversaciones_mes}, ${costo}, ${x.calificadas}, ${sql.json(x.por_codigo)}, ${ctx.simulado})
    on conflict (cuenta_id, fecha, simulado) do update set gasto_mes_mxn = excluded.gasto_mes_mxn, conversaciones_mes = excluded.conversaciones_mes,
      costo_conversacion_mxn = excluded.costo_conversacion_mxn, calificadas = excluded.calificadas, por_codigo = excluded.por_codigo`;
  if (l.gasto_mes >= t.mensual_mxn && !ctx.simulado) {
    await sql`select privado.pausar(${ctx.cuenta.id}, 'anuncios', 'se llegó al tope mensual de anuncios', ${sql.json({ gasto: l.gasto_mes, tope: t.mensual_mxn })})`;
    await alarmar(ctx.cuenta.id, "tope_anuncios", "anuncios", "Se llegó al tope mensual de anuncios", `Gastado: ${dinero(l.gasto_mes)}. Tope: ${dinero(t.mensual_mxn)}. Aprueba «Pausar todo» en la cola o pausa en Meta.`);
  }
  const resumen = [`Gasto del mes: ${dinero(l.gasto_mes)} de ${dinero(t.mensual_mxn)}`, `Conversaciones iniciadas: ${l.conversaciones_mes}`, `Costo por conversación: ${costo === null ? "sin datos" : dinero(costo)}`,
    `Calificadas según el CRM: ${x.calificadas}`, ...l.anuncios.map((a) => `${a.nombre}: ${dinero(a.gasto_7d)} y ${a.conversaciones_7d} conversaciones en 7 días${a.activo ? "" : " (en pausa)"}`)].join("\n");
  let propuestas = 0;
  for (const a of proponerAcciones(l, x, t)) {
    const [f] = await sql`insert into crm.anuncios_acciones (cuenta_id, tipo, anuncio_id, de_conjunto, a_conjunto, monto_mxn, razon, simulado)
      values (${ctx.cuenta.id}, ${a.tipo}, ${a.anuncio_id ?? null}, ${a.de_conjunto ?? null}, ${a.a_conjunto ?? null}, ${a.monto_mxn}, ${a.razon}, ${ctx.simulado}) returning id`;
    const id = await proponer(ctx, { tipo: "anuncio", objeto: `anuncio:${a.tipo}:${a.anuncio_id ?? a.de_conjunto ?? hoy.mes}`, resumen: `${TITULO[a.tipo](a)} · ${dinero(a.monto_mxn)}`, motivo: a.razon, vista_previa: resumen, venceEnDias: 3,
      contenido: { accion_id: f.id, ...(a.tipo === "mover_presupuesto" ? { editable: { monto_mxn: String(a.monto_mxn) }, etiquetas: { monto_mxn: "Pesos diarios que se mueven" } } : {}) } });
    if (id) { await sql`update crm.anuncios_acciones set aprobacion_id = ${id} where id = ${f.id}`; propuestas++; }
    else await sql`delete from crm.anuncios_acciones where id = ${f.id}`;   // ya había una igual esperando en la cola
  }
  return { gasto_mes: l.gasto_mes, conversaciones: l.conversaciones_mes, costo_conversacion: costo, calificadas: x.calificadas, propuestas };
}

async function ejecutar(ctx: Ctx, cuerpo: J) {
  const lote = await decididas(ctx, cuerpo.aprobacion);
  if (!lote.length) return "nada" as const;
  const ads = metaAnuncios(ctx), t = topesDe(ctx.topes);
  let l: Lectura | null = null;
  for (const a of lote) {
    const [f] = await sql`select * from crm.anuncios_acciones where id = ${a.contenido.accion_id}`;
    if (!f) { await atendida(a.id, { texto: "La acción ya no existe." }); continue; }
    const cerrar = async (estado: string, texto: string) => { await sql`update crm.anuncios_acciones set estado = ${estado}, resultado = ${texto}, ejecutada_en = now() where id = ${f.id}`; await atendida(a.id, { texto }); };
    if (a.estado === "rechazada") { await cerrar("descartada", "Descartada."); continue; }
    const monto = f.tipo === "mover_presupuesto" ? Number(campo(a, "monto_mxn").replace(/[^0-9.]/g, "")) : Number(f.monto_mxn);
    try {
      l ??= await ads.leer();           // el gasto se vuelve a leer en el momento de ejecutar
      const falla = validarAccion({ tipo: f.tipo, monto_mxn: monto, de_conjunto: f.de_conjunto, a_conjunto: f.a_conjunto }, l, t.mensual_mxn);
      if (falla) {
        await cerrar("rechazada_tope", `No se ejecutó: ${falla}.`);
        if (!ctx.simulado) await alarmar(ctx.cuenta.id, "tope_anuncios", "anuncios", "Se rechazó una acción de anuncios aprobada", `${a.resumen}. Motivo: ${falla}.`);
        continue;
      }
      const permiso = Permiso.para(ctx, a as J);
      if (!permiso || ads.simulado) { await cerrar("ensayada", "Ensayo: no se tocó la cuenta publicitaria (el agente no está en activo, la fila no se aprobó en activo o falta la credencial)."); continue; }
      if (f.tipo === "mover_presupuesto") {
        const de = l.conjuntos.find((c) => c.id === f.de_conjunto)!, hacia = l.conjuntos.find((c) => c.id === f.a_conjunto)!;
        await ads.presupuesto(permiso, de.id, de.presupuesto_diario - monto);        // primero se baja: si algo falla a medias, el total queda abajo, nunca arriba
        await ads.presupuesto(permiso, hacia.id, hacia.presupuesto_diario + monto);
        de.presupuesto_diario -= monto; hacia.presupuesto_diario += monto;
        await sql`update crm.anuncios_acciones set monto_mxn = ${monto} where id = ${f.id}`;
      } else {
        const cuales = f.tipo === "pausar_todo" ? l.anuncios.filter((x) => x.activo).map((x) => x.id) : [f.anuncio_id as string];
        for (const id of cuales) await ads.pausar(permiso, id);
        for (const x of l.anuncios) if (cuales.includes(x.id)) x.activo = false;
      }
      await cerrar("ejecutada", f.tipo === "cambiar_pieza" ? "Pieza en pausa. Sube la nueva en el administrador de anuncios: el sistema no crea anuncios." : "Hecho en Meta.");
      await actividad(ctx.cuenta.id, "anuncios", a.resumen, { accion: f.id });
    } catch (e) {
      const msg = String((e as Error).message).slice(0, 300);
      await cerrar("error", "No se pudo ejecutar: " + msg);
      if (e instanceof ErrorRestriccion) { await sql`select privado.pausar(${ctx.cuenta.id}, 'anuncios', 'aviso de restricción de Meta en anuncios', ${sql.json({ texto: msg })})`; throw e; }
      anotar(ctx, "ejecutar", e);
    }
  }
  return { atendidas: lote.length };
}

registrar("anuncios", { porDefecto: "dia", pasos: { dia, ejecutar } });
