// Agente 7 · LinkedIn. El domingo en la noche deja dos borradores a partir de la bitácora y de lo que pasó en el CRM.
// Publica solo borradores aprobados, en el perfil personal y por la API oficial. Sin credencial deja el texto listo para copiar.
// Cada día recuerda a quién comentar, de una lista cargada a mano. No lee LinkedIn.
import { type J, sql } from "../_shared/bd.ts";
import { anotar, type Ctx, ErrorRestriccion, Permiso } from "../_shared/contexto.ts";
import { actividad, atendida, campo, decididas, proponer } from "../_shared/cola.ts";
import { comoDatos, objeto, pedir, texto as cadena, TONO } from "../_shared/claude.ts";
import { revisar } from "../_shared/guardas.ts";
import { instante, mazatlan } from "../_shared/tiempo.ts";
import { almacen } from "../adaptadores/almacen.ts";
import { linkedin } from "../adaptadores/linkedin.ts";
import { registrar } from "../registro.ts";
import { leerFechaHora } from "./diseno.ts";
import { semanaSiguiente } from "./noticias.ts";

export const PILARES = ["bitacora", "operacion", "medir", "demos", "leer_el_mar"] as const;
type Pilar = typeof PILARES[number];
const NOMBRE: Record<Pilar, string> = { bitacora: "Bitácora de construcción", operacion: "Operación real", medir: "Medir", demos: "Demos", leer_el_mar: "Leer el mar" };
// Qué entradas de la bitácora alimentan cada pilar.
const TIPOS: Record<Pilar, string[]> = { bitacora: ["nota", "visita"], operacion: ["operacion", "visita"], medir: ["medicion"], demos: ["demo"], leer_el_mar: [] };
/** Los pilares rotan: se sigue después del último que se usó. */
export function siguientes(ultimo: string | null | undefined, n: number): Pilar[] {
  const i = PILARES.indexOf(ultimo as Pilar);
  return Array.from({ length: Math.min(n, PILARES.length) }, (_, k) => PILARES[(i + 1 + k) % PILARES.length]);
}
/** El molde: primera línea con un dato, tres o cuatro frases cortas y una sola pregunta, al final. */
export function molde(t: string, dato?: string | null): string | null {
  const s = t.trim(), preguntas = (s.match(/\?/g) ?? []).length;
  if (preguntas !== 1 || !s.endsWith("?")) return "debe llevar una sola pregunta y va al final";
  const lineas = s.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  if (dato && !lineas[0].toLowerCase().includes(dato.trim().toLowerCase())) return "la primera línea debe llevar el dato";
  const frases = lineas.slice(1).join(" ").split(/(?<=[.?])\s+/).filter((f) => f.trim()).length - 1;   // sin contar la pregunta
  if (frases < 2 || frases > 5) return "después del dato van tres o cuatro frases cortas";
  return null;
}
/** Martes y jueves a las 9:00 por omisión («2 09:00», «4 09:00»): día de la semana y hora de Mazatlán, en la semana que empieza. */
export function fechasDePublicacion(horarios: J, desde = new Date()): Date[] {
  const hoy = new Date(mazatlan(desde).fecha + "T12:00:00Z");
  const lunes = new Date(hoy); lunes.setUTCDate(hoy.getUTCDate() + ((8 - (hoy.getUTCDay() || 7)) % 7 || 7));
  return ((horarios?.publicar ?? ["2 09:00", "4 09:00"]) as string[]).map((h) => {
    const [dia, hora] = h.split(" "), d = new Date(lunes); d.setUTCDate(lunes.getUTCDate() + (Number(dia) || 1) - 1);
    return instante(d.toISOString().slice(0, 10), hora ?? "09:00");
  });
}

const EJEMPLO: Record<string, { dato: string; texto: string; prueba: string; material: string }> = {
  bitacora: { dato: "3 agentes", material: "Esta semana quedaron 3 agentes trabajando en sombra.", prueba: "Captura de la cola de aprobaciones con los borradores de la semana.",
    texto: "3 agentes ya trabajan en sombra en nuestro propio sistema de ventas.\nPreparan borradores y los dejan en una sola cola.\nNada sale sin que yo lo apruebe.\nAsí probamos primero en casa lo que después instalamos.\n¿Qué tarea de tu negocio pondrías primero en una cola así?" },
  operacion: { dato: "2 visitas", material: "Hice 2 visitas a negocios del centro.", prueba: "Foto de la libreta de la visita, sin nombres.",
    texto: "2 visitas esta semana a negocios del centro.\nEn las dos el problema fue el mismo: mensajes sin contestar.\nNo falta gente, falta orden.\nLa IA prepara la respuesta y una persona la manda.\n¿Cuántos mensajes se te quedan sin contestar en un día normal?" },
};

async function borrador(ctx: Ctx, pilar: Pilar, semana: string, cuando: Date): Promise<boolean> {
  let textoFinal: string, dato: string | null = null, prueba = "", noticia: string | null = null, usadas: string[] = [];
  if (pilar === "leer_el_mar") {
    const [n] = await sql`select id, texto_linkedin, mi_lectura from crm.noticias n where cuenta_id = ${ctx.cuenta.id} and estado in ('aprobada', 'disenada', 'publicada') and simulado = ${ctx.simulado}
      and not exists (select 1 from crm.linkedin_borradores b where b.noticia_id = n.id) order by aprobada_en desc limit 1`;
    if (!n) return false;
    // «Mi lectura» va antes de la pregunta, para que la pregunta siga al final.
    const partes = String(n.texto_linkedin).trim().split("\n");
    textoFinal = n.mi_lectura ? [...partes.slice(0, -1), n.mi_lectura, partes.at(-1)].join("\n") : partes.join("\n");
    noticia = n.id; prueba = "La portada del carrusel de esta noticia.";
  } else {
    const entradas = ctx.simulado ? [] : await sql`select id, fecha::text as fecha, tipo, texto, dato from crm.bitacora where cuenta_id = ${ctx.cuenta.id} and tipo = any(${TIPOS[pilar]})
      and fecha >= current_date - 14 and usada_en is null order by fecha desc limit 6`;
    const crm = await sql`select tipo, count(*)::int as n from crm.actividades where cuenta_id = ${ctx.cuenta.id} and ocurrio_en >= now() - interval '7 days' group by 1 order by 2 desc limit 8`;
    const ej = EJEMPLO[pilar] ?? EJEMPLO.bitacora;
    if (!entradas.length && !ctx.simulado) return false;          // sin material propio no se inventa una publicación
    dato = entradas.find((e) => e.dato)?.dato ?? (ctx.simulado ? ej.dato : null);
    const material = ctx.simulado ? ej.material : entradas.map((e) => `${e.fecha} · ${e.tipo}: ${e.texto}${e.dato ? ` (dato: ${e.dato})` : ""}`).join("\n");
    const hechos = `${material}\nActividad de la semana en el CRM: ${crm.map((a) => `${a.tipo}: ${a.n}`).join(", ") || "sin registros"}`;
    const r = await pedir<{ texto: string; prueba: string }>(ctx, {
      sistema: `Escribes una publicación de LinkedIn en primera persona para el dueño de Swells Lab, del pilar «${NOMBRE[pilar]}».\n${TONO}\nMOLDE OBLIGATORIO: la primera línea lleva un dato tomado tal cual del material${dato ? ` (usa este: ${dato})` : ""}. Después, tres o cuatro frases cortas, una por línea. Al final, una sola pregunta. No hay ninguna otra pregunta en el texto. Sin etiquetas ni listas.\nUsa solo hechos y cifras del material; no agregues precios, porcentajes ni resultados. No nombres clientes ni personas.\nEn «prueba» describe en una frase la captura o el video que conviene adjuntar.`,
      contenido: comoDatos("datos", hechos), esquema: objeto({ texto: cadena, prueba: cadena }), // Sin clave de Claude, el borrador de relleno usa tu dato tal cual; queda marcado como simulado en la corrida.
      simulada: () => ctx.simulado ? { texto: ej.texto, prueba: ej.prueba } : { prueba: ej.prueba,
        texto: `${dato ?? "Una nota"} en la bitácora de esta semana.\nLo anoté tal como pasó.\nLa IA prepara y una persona decide.\nAsí trabajamos en Swells Lab.\n¿Qué anotarías tú de tu semana?` } });
    const rev = revisar(r.texto, { hechos, maximo: 1300 });
    if (!rev.ok) { anotar(ctx, `borrador ${pilar}`, new Error("texto rechazado: " + rev.motivo)); return false; }
    textoFinal = rev.texto; prueba = r.prueba; usadas = entradas.map((e) => e.id);
  }
  const falla = molde(textoFinal, dato);
  if (falla) { anotar(ctx, `borrador ${pilar}`, new Error("no cumple el molde: " + falla)); return false; }
  const [b] = await sql`insert into crm.linkedin_borradores (cuenta_id, semana, pilar, texto, noticia_id, programado_para, simulado)
    values (${ctx.cuenta.id}, ${semana}, ${pilar}, ${textoFinal}, ${noticia}, ${cuando}, ${ctx.simulado}) returning id`;
  const m = mazatlan(cuando);
  const id = await proponer(ctx, { tipo: "linkedin", objeto: `linkedin:${b.id}`, lote: `linkedin ${semana}`, resumen: `LinkedIn · ${NOMBRE[pilar]}`, vista_previa: textoFinal,
    motivo: `Prueba sugerida: ${prueba} Adjunta la captura aquí; si es video, publícalo tú a mano.`,
    contenido: { borrador_id: b.id, pilar, editable: { texto: textoFinal, prueba_ruta: "", fecha_hora: `${m.fecha} ${m.hora}` }, etiquetas: { texto: "Texto", fecha_hora: "Fecha y hora de Mazatlán (AAAA-MM-DD HH:MM)" } } });
  await sql`update crm.linkedin_borradores set aprobacion_id = ${id} where id = ${b.id}`;
  if (usadas.length) await sql`update crm.bitacora set usada_en = now() where id = any(${usadas})`;
  return true;
}

async function semana(ctx: Ctx) {
  const s = semanaSiguiente(), meta = Number(ctx.topes.borradores_por_semana ?? 2);
  let hechos = Number((await sql`select count(*) as n from crm.linkedin_borradores where cuenta_id = ${ctx.cuenta.id} and semana = ${s} and simulado = ${ctx.simulado}`)[0].n);
  if (hechos >= meta) return "nada" as const;
  const [ultimo] = await sql`select pilar from crm.linkedin_borradores where cuenta_id = ${ctx.cuenta.id} and simulado = ${ctx.simulado} order by creado_en desc, id desc limit 1`;
  const fechas = fechasDePublicacion(ctx.horarios);
  // Se recorren los cinco pilares en su orden; el que no tiene material esta semana cede el lugar al siguiente.
  for (const pilar of siguientes(ultimo?.pilar, PILARES.length)) {
    if (hechos >= meta) break;
    try { if (await borrador(ctx, pilar, s, fechas[hechos % fechas.length] ?? fechas[0])) hechos++; } catch (e) { anotar(ctx, `pilar ${pilar}`, e); }
  }
  return { semana: s, borradores: hechos, ...(hechos < meta ? { aviso: "Faltó material: escribe en la bitácora lo que pasó en la semana." } : {}) };
}

async function ejecutar(ctx: Ctx, cuerpo: J) {
  const lote = await decididas(ctx, cuerpo.aprobacion);
  for (const a of lote) {
    const id = a.contenido.borrador_id;
    if (a.estado === "rechazada") { await sql`update crm.linkedin_borradores set estado = 'descartado' where id = ${id}`; await atendida(a.id, { texto: "Descartado." }); continue; }
    const t = campo(a, "texto").trim(), prueba = campo(a, "prueba_ruta") || null, cuando = leerFechaHora(campo(a, "fecha_hora"));
    const falla = molde(t), puede = !linkedin(ctx).simulado && Permiso.para(ctx, a as J) && prueba;
    const aviso = !prueba ? "Falta la prueba: publícalo tú con tu captura o video." : puede ? null : "No se publica solo (falta la credencial de LinkedIn o el agente no está en activo): cópialo y publícalo tú.";
    await sql`update crm.linkedin_borradores set estado = ${puede ? "aprobado" : "por_copiar"}, texto = ${t}, prueba_ruta = ${prueba}, aviso = ${[aviso, falla && `Ojo: ${falla}.`].filter(Boolean).join(" ") || null},
      programado_para = coalesce(${cuando}, programado_para) where id = ${id} and estado = 'en_cola'`;
    await atendida(a.id, { texto: puede ? "Aprobado. Se publica a su hora." : `Aprobado y listo para copiar en Bitácora. ${aviso}` });
  }
  return lote.length ? { atendidas: lote.length } : "nada" as const;
}

async function publicar(ctx: Ctx) {
  if ((await sql`select privado.en_pausa(${ctx.cuenta.id}, 'linkedin') as p`)[0].p) return 0;
  const listos = await sql`select b.*, a.estado as apr_estado, a.modo as apr_modo from crm.linkedin_borradores b join crm.aprobaciones a on a.id = b.aprobacion_id
    where b.cuenta_id = ${ctx.cuenta.id} and b.estado = 'aprobado' and a.estado = 'aprobada' and b.programado_para <= now() and b.simulado = ${ctx.simulado} order by b.programado_para limit 2`;
  let n = 0;
  for (const b of listos) {
    const permiso = Permiso.para(ctx, { id: b.aprobacion_id, estado: b.apr_estado, modo: b.apr_modo }), li = linkedin(ctx);
    if (!permiso || li.simulado) { await sql`update crm.linkedin_borradores set estado = 'por_copiar', aviso = 'No se publicó solo: cópialo y publícalo tú.' where id = ${b.id}`; continue; }
    // Se marca antes de llamar: si la corrida muere a medias no se publica dos veces.
    const [mio] = await sql`update crm.linkedin_borradores set estado = 'publicando' where id = ${b.id} and estado = 'aprobado' returning id`;
    if (!mio) continue;
    try {
      const datos = b.prueba_ruta ? await almacen(ctx).bajar("agentes", b.prueba_ruta) : null;
      const r = await li.publicar(permiso, b.texto, datos ? { datos, tipo: /\.png$/i.test(b.prueba_ruta) ? "image/png" : "image/jpeg" } : null);
      await sql`update crm.linkedin_borradores set estado = 'publicado', publicado_en = now(), id_externo = ${r.id}, enlace = ${r.enlace} where id = ${b.id}`;
      await actividad(ctx.cuenta.id, "publicacion", `Publicado en LinkedIn: ${String(b.texto).split("\n")[0].slice(0, 80)}`, { enlace: r.enlace });
      n++;
    } catch (e) {
      const msg = String((e as Error).message).slice(0, 300);
      await sql`update crm.linkedin_borradores set estado = 'por_copiar', aviso = ${"No se pudo publicar solo. Revisa LinkedIn antes de publicarlo a mano, por si sí salió. " + msg} where id = ${b.id}`;
      if (e instanceof ErrorRestriccion) { await sql`select privado.pausar(${ctx.cuenta.id}, 'linkedin', 'aviso de restricción de LinkedIn', ${sql.json({ texto: msg })})`; throw e; }
      anotar(ctx, "publicar", e);
    }
  }
  return n;
}

/** A quién comentar hoy: de la lista cargada a mano (origen «linkedin»), a quienes hace más tiempo no se recuerda. Solo es un recordatorio. */
async function recordar(ctx: Ctx) {
  const hoy = mazatlan();
  if (hoy.dia === 0 || hoy.dia === 6 || hoy.hora < String(ctx.horarios.recordar ?? "08:00")) return 0;
  if ((await sql`select 1 from crm.linkedin_recordatorios where cuenta_id = ${ctx.cuenta.id} and fecha = ${hoy.fecha}`).length) return 0;
  const lista = await sql`select k.id, k.nombre, k.enlace from crm.contactos k
    left join lateral (select max(r.fecha) as ultima from crm.linkedin_recordatorios r, jsonb_array_elements(r.contactos) x where r.cuenta_id = k.cuenta_id and x->>'id' = k.id::text) u on true
    where k.cuenta_id = ${ctx.cuenta.id} and k.origen = 'linkedin' and k.baja_en is null order by u.ultima nulls first, k.creado_en limit ${Number(ctx.topes.contactos_por_dia ?? 5)}`;
  if (!lista.length) return 0;
  await sql`insert into crm.linkedin_recordatorios (cuenta_id, fecha, contactos) values (${ctx.cuenta.id}, ${hoy.fecha}, ${sql.json(lista as unknown as J)}) on conflict do nothing`;
  return lista.length;
}

async function turno(ctx: Ctx) {
  const recordados = ctx.simulado ? 0 : await recordar(ctx), publicados = await publicar(ctx);
  return recordados || publicados ? { recordados, publicados } : "nada" as const;
}

registrar("linkedin", { porDefecto: "semana", pasos: { semana, turno, ejecutar } });
