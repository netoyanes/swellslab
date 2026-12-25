// Agente 9 · Jefe de turno. Resumen diario, tablero semanal, alarmas, informes del día 30 y vigilancia del gasto de Claude.
// Las cifras salen de tablas, no del modelo.
import { type J, sql } from "../_shared/bd.ts";
import type { Ctx } from "../_shared/contexto.ts";
import { atendida, decididas, proponer } from "../_shared/cola.ts";
import { comoDatos, objeto, pedir, texto, TONO } from "../_shared/claude.ts";
import { LINEA_MARCA, revisarTodos } from "../_shared/guardas.ts";
import { fechaLarga, inicioDelMes, mazatlan } from "../_shared/tiempo.ts";
import { aviso } from "../adaptadores/aviso.ts";
import { whatsapp } from "../adaptadores/whatsapp.ts";
import { registrar } from "../registro.ts";

const NOMBRE: Record<string, string> = { radar: "Radar", correo: "Correo", noticias: "Noticias", diseno: "Diseño", linkedin: "LinkedIn", anuncios: "Anuncios",
  jefe: "Jefe de turno", mensajes: "Mensajes", publicador: "Publicador" };
const existe = async (tabla: string) => Boolean((await sql`select to_regclass(${"crm." + tabla}) as t`)[0].t);
/** Cuenta filas de una tabla que quizá aún no existe (los agentes se instalan uno por uno). */
async function contar(tabla: string, cuenta: string, condicion: string, args: unknown[] = []): Promise<number> {
  if (!(await existe(tabla))) return 0;
  return Number((await sql.unsafe(`select count(*) as n from crm.${tabla} where cuenta_id = $1 and ${condicion}`, [cuenta, ...args] as J))[0].n);
}
async function filas(tabla: string, consulta: string, args: unknown[]): Promise<J[]> {
  return (await existe(tabla)) ? await sql.unsafe(consulta, args as J) as J[] : [];
}
const lista = (titulo: string, renglones: string[]) => renglones.length ? `${titulo}\n${renglones.map((r) => "· " + r).join("\n")}` : "";

async function avisar(ctx: Ctx, asunto: string, cuerpo: string): Promise<boolean> {
  const para = ctx.topes.correo_resumen;
  if (!para || ctx.modo !== "activo" || ctx.simulado) return false;
  await aviso(ctx).enviar(String(para), asunto, cuerpo);
  if (ctx.topes.whatsapp && ctx.topes.whatsapp_telefono) await whatsapp(ctx).avisar(String(ctx.topes.whatsapp_telefono), "aviso_swells", [asunto]);
  return true;
}

async function resumenDiario(ctx: Ctx): Promise<J> {
  const c = ctx.cuenta.id, hoy = mazatlan();
  const alto = Number(ctx.topes.puntaje_alto ?? 70), horas = Number(ctx.topes.propuesta_sin_respuesta_horas ?? 48);
  const prospectos = await filas("prospectos", `select nombre, puntaje from crm.prospectos where cuenta_id = $1 and puntaje >= $2 and preparado_en >= now() - interval '24 hours'
                                                and not simulado order by puntaje desc limit 10`, [c, alto]);
  const propuestas = await sql`select titulo, etapa_desde from crm.oportunidades where cuenta_id = ${c} and etapa = 'vista'
                               and etapa_desde <= now() - make_interval(hours => ${horas}) order by etapa_desde limit 10`;
  const respuestas = await filas("correo_eventos", `select e.detalle->>'de' as de, k.asunto from crm.correo_eventos e left join crm.correos k on k.id = e.correo_id
                                 where e.cuenta_id = $1 and e.tipo = 'respuesta' and e.creado_en >= now() - interval '24 hours' order by e.creado_en desc limit 10`, [c]);
  const cola = await sql`select coalesce(agente, case tipo when 'respuesta' then 'mensajes' else 'publicador' end) as agente, count(*)::int as n
                         from crm.aprobaciones where cuenta_id = ${c} and estado = 'pendiente' and modo <> 'simulado' group by 1 order by 2 desc`;
  const alarmas = await sql`select titulo from crm.alarmas where cuenta_id = ${c} and atendida_en is null order by creada_en desc limit 10`;
  const pausas = await sql`select alcance, motivo from crm.pausas where cuenta_id = ${c} and levantada_en is null`;
  const comentar = await filas("linkedin_recordatorios", `select contactos from crm.linkedin_recordatorios where cuenta_id = $1 and fecha = $2`, [c, hoy.fecha]);
  const porCopiar = await filas("linkedin_borradores", `select left(texto, 60) as inicio from crm.linkedin_borradores where cuenta_id = $1 and estado = 'por_copiar' and not simulado limit 5`, [c]);
  const enCola = cola.reduce((s, f) => s + f.n, 0);

  const partes = [
    lista("Alarmas sin atender", alarmas.map((a) => a.titulo)),
    lista("En pausa", pausas.map((p) => `${p.alcance}: ${p.motivo}`)),
    lista(`Prospectos con puntaje de ${alto} o más`, prospectos.map((p) => `${p.nombre} (${p.puntaje})`)),
    lista(`Propuestas abiertas sin respuesta a las ${horas} h`, propuestas.map((p) => p.titulo)),
    lista("Respuestas de correo", respuestas.map((r) => `${r.de ?? "Alguien"} respondió${r.asunto ? ` a «${r.asunto}»` : ""}`)),
    lista("En la cola", cola.map((f) => `${NOMBRE[f.agente] ?? f.agente}: ${f.n}`)),
    lista("Comenta hoy en LinkedIn a", ((comentar[0]?.contactos ?? []) as J[]).map((k) => k.nombre)),
    lista("LinkedIn aprobado, listo para copiar", porCopiar.map((b) => b.inicio + "…")),
  ].filter(Boolean);
  const titular = [alarmas.length ? `${alarmas.length} alarma${alarmas.length > 1 ? "s" : ""}` : "", `${enCola} en cola`,
    prospectos.length ? `${prospectos.length} prospecto${prospectos.length > 1 ? "s" : ""} de puntaje alto` : "", respuestas.length ? `${respuestas.length} respuesta${respuestas.length > 1 ? "s" : ""}` : ""]
    .filter(Boolean).join(" · ");
  const cuerpo = `Resumen del ${fechaLarga(hoy.fecha)}\n\n${partes.join("\n\n") || "Sin novedades."}\n\nPara decidir: /admin/cola\n${LINEA_MARCA}`;
  return { titular, texto: cuerpo, datos: { alarmas: alarmas.length, en_cola: enCola, prospectos: prospectos.length, propuestas: propuestas.length, respuestas: respuestas.length } };
}

/** Tablero de los últimos siete días. Cada número sale de una tabla. */
export async function tablero(cuenta: string): Promise<Record<string, number>> {
  const s = "now() - interval '7 days'";
  return {
    "Mensualidades activas": await contar("proyectos", cuenta, "mensualidad and estado in ('montaje', 'operando')"),
    "Conversaciones iniciadas por el prospecto": Number((await sql`select count(*) as n from crm.conversaciones v where v.cuenta_id = ${cuenta} and v.creada_en >= now() - interval '7 days'
        and exists (select 1 from crm.mensajes m where m.conversacion_id = v.id and m.direccion = 'entrante')`)[0].n),
    "Propuestas enviadas": Number((await sql`select count(*) as n from crm.oportunidades where cuenta_id = ${cuenta} and propuesta_slug is not null and creada_en >= now() - interval '7 days'`)[0].n),
    "Negocios auditados": await contar("prospectos", cuenta, `auditado_en >= ${s} and not simulado`),
    "Correos enviados": await contar("correos", cuenta, `estado = 'enviado' and enviado_en >= ${s}`),
    "Quejas": await contar("correo_eventos", cuenta, `tipo = 'queja' and creado_en >= ${s} and not simulado`),
    "Rebotes": await contar("correo_eventos", cuenta, `tipo = 'rebote' and creado_en >= ${s} and not simulado`),
    "Visitas": await contar("bitacora", cuenta, `tipo = 'visita' and fecha >= (${s})::date`),
    "Publicaciones": await contar("publicaciones", cuenta, `estado = 'publicada' and publicada_en >= ${s}`)
      + await contar("linkedin_borradores", cuenta, `estado = 'publicado' and publicado_en >= ${s} and not simulado`),
    "Montajes abiertos": await contar("proyectos", cuenta, "estado = 'montaje'"),
  };
}

async function guardar(ctx: Ctx, tipo: "diario" | "semanal", r: { titular: string; texto: string; datos: J }) {
  const hoy = mazatlan().fecha;
  const [fila] = await sql`
    insert into crm.resumenes (cuenta_id, tipo, fecha, titular, texto, datos, simulado)
    values (${ctx.cuenta.id}, ${tipo}, ${hoy}, ${r.titular}, ${r.texto}, ${sql.json(r.datos)}, ${ctx.simulado})
    on conflict (cuenta_id, tipo, fecha, simulado) do update set titular = excluded.titular, texto = excluded.texto, datos = excluded.datos, creado_en = now()
    returning id, enviado_en`;
  if (!ctx.simulado) await sql`select privado.crm_avisar(${ctx.cuenta.id}, 'resumen_diario', ${tipo === "diario" ? "Resumen de hoy" : "Tablero de la semana"}, ${r.titular}, '/admin/cola')`;
  if (!fila.enviado_en && await avisar(ctx, `Swells Lab · ${tipo === "diario" ? "resumen de hoy" : "tablero de la semana"}`, r.texto)) {
    await sql`update crm.resumenes set enviado_en = now() where id = ${fila.id}`;
  }
}

async function resumen(ctx: Ctx, cuerpo: J) {
  const d = await resumenDiario(ctx);
  await guardar(ctx, "diario", d);
  let semanal = false;
  if (cuerpo.semanal || mazatlan().dia === Number(ctx.horarios.tablero_dia ?? 5)) {
    const t = await tablero(ctx.cuenta.id);
    const textoT = `Tablero de la semana al ${fechaLarga(mazatlan().fecha)}\n\n${Object.entries(t).map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${LINEA_MARCA}`;
    await guardar(ctx, "semanal", { titular: `${t["Mensualidades activas"]} mensualidades activas · ${t["Propuestas enviadas"]} propuestas enviadas`, texto: textoT, datos: t });
    semanal = true;
  }
  return { ...d.datos, semanal };
}

/** Avisa por correo las alarmas nuevas. En sombra quedan solo en el portal. */
async function alarmas(ctx: Ctx) {
  const nuevas = await sql`select id, titulo, detalle from crm.alarmas where cuenta_id = ${ctx.cuenta.id} and avisada_en is null and atendida_en is null order by creada_en limit 20`;
  if (!nuevas.length) return "nada" as const;
  let enviadas = 0;
  for (const a of nuevas) {
    if (await avisar(ctx, `Swells Lab · alarma: ${a.titulo}`, `${a.titulo}\n\n${a.detalle?.texto ?? ""}\n\nQué hacer: docs/OPERACION.md, sección de alarmas.\nPara verla: /admin/cola`)) enviadas++;
    await sql`update crm.alarmas set avisada_en = now() where id = ${a.id}`;
  }
  return { alarmas: nuevas.length, enviadas };
}

async function informes(ctx: Ctx) {
  const proyectos = await sql`select p.id, p.nombre, p.bundle, p.inicio_en::text as inicio_en, p.contacto_id, ((now() at time zone 'America/Mazatlan')::date - p.inicio_en) as dias
                              from crm.proyectos p where p.cuenta_id = ${ctx.cuenta.id} and p.estado in ('montaje', 'operando')
                              and (now() at time zone 'America/Mazatlan')::date - p.inicio_en >= 30`;
  let hechos = 0;
  for (const p of proyectos) {
    const n = Math.floor(Number(p.dias) / 30), objetoInf = `reporte:${p.id}:${n}`;
    const [ya] = await sql`select 1 from crm.aprobaciones where cuenta_id = ${ctx.cuenta.id} and objeto = ${objetoInf} limit 1`;
    if (ya) continue;
    const acts = await sql`select titulo, ocurrio_en::date as dia from crm.actividades where cuenta_id = ${ctx.cuenta.id}
                           and (${p.contacto_id}::uuid is null or contacto_id = ${p.contacto_id}) and ocurrio_en >= now() - interval '30 days' order by ocurrio_en desc limit 30`;
    const datos = `Cliente: ${p.nombre}\nPaquete: ${p.bundle ?? "sin definir"}\nInicio: ${fechaLarga(String(p.inicio_en).slice(0, 10))}\nActividad registrada en 30 días:\n${acts.map((a) => "- " + a.titulo).join("\n") || "- (sin registros)"}`;
    const base = { informe: `Hola. Este es el informe del mes ${n} de trabajo con ${p.nombre}.\n\nLo que se hizo:\n${acts.slice(0, 8).map((a) => "· " + a.titulo).join("\n") || "· (completa aquí lo que se hizo)"}\n\nLo que sigue: (complétalo antes de enviar)\n\n${LINEA_MARCA}`,
      referido: `Hola. Ya llevamos un mes trabajando juntos. Si conoces a alguien con un negocio a quien le sirva algo así, ¿me lo presentas? Con un mensaje tuyo basta.` };
    let r = await pedir<{ informe: string; referido: string }>(ctx, {
      sistema: `Redactas para Swells Lab dos borradores que una persona revisará: el informe mensual para un cliente y un mensaje corto para pedirle un referido.\n${TONO}\nEl informe: saludo, lo que se hizo (solo con la actividad registrada), lo que sigue (deja el renglón «Lo que sigue: (complétalo antes de enviar)»), y cierra con la línea «${LINEA_MARCA}». El referido: tres frases como máximo.`,
      contenido: comoDatos("datos", datos), esquema: objeto({ informe: texto, referido: texto }), simulada: () => base });
    if (revisarTodos([r.informe, r.referido], { hechos: datos + base.informe })) r = base;
    const comun = { proyecto_id: p.id, contacto_id: p.contacto_id, mes: n };
    await proponer(ctx, { tipo: "reporte", objeto: objetoInf, resumen: `Informe del mes ${n} para ${p.nombre}`, vista_previa: r.informe, motivo: "Se cumplió un mes más del proyecto.",
      contenido: { ...comun, editable: { texto: r.informe }, etiquetas: { texto: "Informe" } } });
    if (n === 1) await proponer(ctx, { tipo: "referido", objeto: `referido:${p.id}`, resumen: `Pedir un referido a ${p.nombre}`, vista_previa: r.referido, motivo: "Día 30 del cliente.",
      contenido: { ...comun, editable: { texto: r.referido }, etiquetas: { texto: "Mensaje" } } });
    hechos++;
  }
  return hechos;
}

async function vigilar(ctx: Ctx) {
  const c = ctx.cuenta.id;
  // Gasto de Claude del mes, por agente, contra el tope.
  const gasto = await sql`select agente, sum(costo_usd)::float as usd from crm.agente_corridas where cuenta_id = ${c} and inicio >= ${inicioDelMes()} and not simulado group by agente`;
  const total = gasto.reduce((s, g) => s + g.usd, 0), tope = Number(ctx.topes.gasto_claude_mensual_usd ?? 20);
  if (total > tope && !ctx.simulado) {
    await sql`select privado.alarmar(${c}, 'gasto_claude', 'jefe', ${`El gasto de Claude del mes pasó el tope de ${tope} USD`},
      ${sql.json({ texto: gasto.map((g) => `${NOMBRE[g.agente] ?? g.agente}: ${g.usd.toFixed(2)} USD`).join(" · "), total })})`;
  }
  // Conexiones de Meta que ya dan error (las usan los agentes 1, 2 y 6).
  const canales = await sql`select tipo, nombre, estado, ultimo_error from crm.canales where cuenta_id = ${c} and estado in ('error', 'vencido')`;
  for (const k of canales) {
    if (!ctx.simulado) await sql`select privado.alarmar(${c}, 'restriccion', ${k.tipo}, ${`La conexión de ${k.tipo} está ${k.estado === "vencido" ? "vencida" : "con error"}`}, ${sql.json({ texto: String(k.ultimo_error ?? "").slice(0, 300) })})`;
  }
  const informados = await informes(ctx);
  const a = await alarmas(ctx);
  if (!informados && a === "nada" && total <= tope && !canales.length) return "nada" as const;
  return { gasto_claude_usd: Number(total.toFixed(4)), informes: informados, canales_con_error: canales.length, ...(a === "nada" ? {} : a) };
}

/** Informes y referidos aprobados: quedan listos para que los envíes tú. Este agente no le escribe a clientes. */
async function ejecutar(ctx: Ctx, cuerpo: J) {
  const pendientes = await decididas(ctx, cuerpo.aprobacion);
  for (const a of pendientes) await atendida(a.id, { texto: a.estado === "aprobada" ? "Aprobado. Queda listo para que lo envíes tú." : "Descartado." });
  return pendientes.length ? { atendidas: pendientes.length } : "nada" as const;
}

registrar("jefe", { porDefecto: "resumen", pasos: { resumen, vigilar, alarmas: (ctx) => alarmas(ctx), ejecutar } });
