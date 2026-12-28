// Agente 6 · Diseño y publicación. Arma las láminas en código (1080 × 1350, JPEG) y publica en Instagram y Facebook solo lo aprobado.
// Mientras una pieza no se publica de verdad vive en crm.diseno_piezas, fuera del alcance del publicador que ya existía.
// Al publicarse queda registrada en crm.piezas y crm.publicaciones, así que los resultados salen en la misma pantalla de siempre.
import { type J, sql } from "../_shared/bd.ts";
import { anotar, type Ctx, ErrorRestriccion, Permiso } from "../_shared/contexto.ts";
import { actividad, atendida, campo, decididas, proponer } from "../_shared/cola.ts";
import { instante, mazatlan } from "../_shared/tiempo.ts";
import { almacen } from "../adaptadores/almacen.ts";
import { figmaTokens } from "../adaptadores/figma_tokens.ts";
import { imagenes } from "../adaptadores/imagenes.ts";
import { metaPublicar } from "../adaptadores/meta_publicar.ts";
import { conTokens, dibujar, type Lamina, type Tokens } from "../diseno/plantillas.ts";
import { aJpeg } from "../diseno/render.ts";
import { registrar } from "../registro.ts";

const PILAR: Record<string, string> = { ia: "Leer el mar · IA", sustentabilidad: "Leer el mar · Sustentabilidad" };
const RED_CORTA: Record<string, string> = { instagram: "ig", facebook: "fb" };
/** Código de origen de una pieza de oferta: red + paquete. Con él se cruzan anuncios y conversaciones. */
export const codigoOrigen = (red: string, bundle: string) => `${RED_CORTA[red] ?? red}-${bundle}`.toLowerCase();

async function tokensDe(ctx: Ctx): Promise<Tokens> {
  const [g] = await sql`select tokens, leido_en from crm.diseno_tokens where cuenta_id = ${ctx.cuenta.id}`;
  if (!ctx.simulado && (!g || Date.now() - new Date(g.leido_en).getTime() > 7 * 86400000)) {
    let leidos = null, aviso = "No hay token de Figma o no existe la página «01 Sistema»: se usan los tokens provisionales del código.";
    try { leidos = await (await figmaTokens(ctx)).leer(); } catch (e) { aviso = "No se pudo leer Figma: " + String((e as Error).message).slice(0, 150); }
    if (leidos && Object.keys(leidos.color).length) aviso = leidos.familias.length ? `Tipografías en Figma: ${leidos.familias.join(", ")}. Las láminas usan las que trae el código.` : "";
    const tokens = leidos && Object.keys(leidos.color).length ? { ...leidos, origen: "figma" } : { origen: "provisional" };
    await sql`insert into crm.diseno_tokens (cuenta_id, tokens, origen, aviso) values (${ctx.cuenta.id}, ${sql.json(tokens as J)}, ${tokens.origen}, ${aviso})
              on conflict (cuenta_id) do update set tokens = excluded.tokens, origen = excluded.origen, aviso = excluded.aviso, leido_en = now()`;
    return conTokens(tokens);
  }
  return conTokens(g?.tokens);
}
const horaPorOmision = (ctx: Ctx, dias: number) => {
  const d = new Date(Date.now() + dias * 86400000);
  return instante(mazatlan(d).fecha, String(ctx.horarios.publicar_hora ?? "10:00"));
};

/** Qué piezas hay que armar: noticias aprobadas sin diseño y ofertas que pidieron pieza. */
async function planear(ctx: Ctx) {
  const noticias = await sql`select n.* , t.pilar from crm.noticias n left join crm.noticias_temas t on t.id = n.tema_id
    where n.cuenta_id = ${ctx.cuenta.id} and n.estado = 'aprobada' and n.simulado = ${ctx.simulado} and not exists (select 1 from crm.diseno_piezas d where d.noticia_id = n.id) limit 5`;
  let n = 0;
  for (const [i, x] of noticias.entries()) {
    const l = x.laminas as string[];
    const plan: Lamina[] = [
      { plantilla: "portada", texto: l[0], etiqueta: PILAR[x.pilar] ?? "Leer el mar", numero: 1, total: 5 },
      ...[1, 2, 3].map((k) => ({ plantilla: "interior" as const, texto: l[k], numero: k + 1, total: 5 })),
      { plantilla: "cierre", texto: l[4], apoyo: x.mi_lectura ? `Mi lectura: ${x.mi_lectura}` : undefined, numero: 5, total: 5 }];
    await sql`insert into crm.diseno_piezas (cuenta_id, tipo, noticia_id, redes, titulo, plan, texto, ilustracion, programada_para, simulado)
      values (${ctx.cuenta.id}, 'noticia', ${x.id}, ${["instagram", "facebook"]}, ${x.titular}, ${sql.json(plan as J)},
              ${x.texto_redes + (x.mi_lectura ? `\n\nMi lectura: ${x.mi_lectura}` : "")}, ${x.ilustracion}, ${horaPorOmision(ctx, 1 + i * 2)}, ${ctx.simulado})`;
    n++;
  }
  const ofertas = ctx.simulado
    ? [{ id: null, bundle: "zarpe", titular: "Zarpe", texto: "Tu negocio contesta mensajes a toda hora. La IA prepara, una persona responde y tú apruebas.", precio: null, llamada: null }]
    : await sql`select * from crm.ofertas where cuenta_id = ${ctx.cuenta.id} and activa and pedir_pieza limit 3`;
  for (const o of ofertas) {
    if (ctx.simulado && (await sql`select 1 from crm.diseno_piezas where cuenta_id = ${ctx.cuenta.id} and tipo = 'oferta' and simulado limit 1`).length) break;
    for (const red of ["instagram", "facebook"]) {
      const codigo = codigoOrigen(red, o.bundle), CODIGO = codigo.toUpperCase();
      const plan: Lamina[] = [{ plantilla: "oferta", texto: o.titular, apoyo: o.texto, precio: o.precio, llamada: o.llamada ?? "Escríbenos y menciona el código.", codigo: CODIGO, etiqueta: `Swells Lab · ${o.bundle}` }];
      await sql`insert into crm.diseno_piezas (cuenta_id, tipo, oferta_id, redes, titulo, plan, texto, codigo_origen, programada_para, simulado)
        values (${ctx.cuenta.id}, 'oferta', ${o.id}, ${[red]}, ${`Oferta ${o.titular} · ${red}`}, ${sql.json(plan as J)},
                ${`${o.titular}\n${o.texto}${o.precio ? `\n${o.precio}` : ""}\n\nEscríbenos y menciona el código ${CODIGO}.`}, ${codigo}, ${horaPorOmision(ctx, 1)}, ${ctx.simulado})`;
      n++;
    }
    if (o.id) await sql`update crm.ofertas set pedir_pieza = false where id = ${o.id}`;
  }
  return n;
}

/** Dibuja las láminas que falten (una por corrida, para no pasarse del tiempo de la función) y manda a la cola las piezas completas. */
async function armar(ctx: Ctx, t: Tokens) {
  let cupo = ctx.simulado ? 99 : Number(ctx.topes.laminas_por_corrida ?? 1), dibujadas = 0, completas = 0;
  const pendientes = await sql`select * from crm.diseno_piezas where cuenta_id = ${ctx.cuenta.id} and estado = 'armando' and simulado = ${ctx.simulado} order by creada_en limit 6`;
  for (const p of pendientes) {
    const plan = p.plan as Lamina[], rutas = [...(p.laminas as string[])];
    try {
      while (rutas.length < plan.length && cupo > 0) {
        const l = { ...plan[rutas.length] };
        if (l.plantilla === "portada" && p.ilustracion) {
          const img = await imagenes(ctx).generar(p.ilustracion).catch((e) => { anotar(ctx, "ilustración", e); return null; });
          if (img) l.imagen = `data:${img.tipo};base64,${img.base64}`;
        }
        const { jpeg } = await aJpeg(dibujar(l, t));
        const ruta = `${ctx.cuenta.id}/codigo/${p.id}/${rutas.length + 1}.jpg`;
        await almacen(ctx).subir("piezas", ruta, jpeg, "image/jpeg");
        rutas.push(ruta); cupo--; dibujadas++;
        await sql`update crm.diseno_piezas set laminas = ${rutas} where id = ${p.id}`;
      }
      if (rutas.length < plan.length) continue;
      const cuando = mazatlan(new Date(p.programada_para));
      const id = await proponer(ctx, {
        tipo: "diseno", objeto: `diseno:${p.id}`, resumen: `Publicar: ${p.titulo}`, vista_previa: p.texto,
        motivo: `${rutas.length > 1 ? `Carrusel de ${rutas.length} láminas` : "Una lámina"} para ${(p.redes as string[]).join(" y ")}.${p.codigo_origen ? ` Código de origen: ${p.codigo_origen}.` : ""}`,
        contenido: { pieza_id: p.id, redes: p.redes, adjuntos: rutas.map((ruta, i) => ({ tipo: "imagen", bucket: "piezas", ruta, etiqueta: `Lámina ${i + 1}` })),
          editable: { texto: p.texto, fecha_hora: `${cuando.fecha} ${cuando.hora}` }, etiquetas: { texto: "Texto de la publicación", fecha_hora: "Fecha y hora de Mazatlán (AAAA-MM-DD HH:MM)" } } });
      await sql`update crm.diseno_piezas set estado = 'en_cola', aprobacion_id = ${id} where id = ${p.id}`;
      if (p.noticia_id) await sql`update crm.noticias set estado = 'disenada' where id = ${p.noticia_id} and estado = 'aprobada'`;
      completas++;
    } catch (e) { anotar(ctx, `pieza ${p.titulo}`, e); await sql`update crm.diseno_piezas set estado = 'error', aviso = ${String((e as Error).message).slice(0, 300)} where id = ${p.id}`; }
    if (cupo <= 0) break;
  }
  return { dibujadas, completas };
}

/** Publica lo aprobado que ya llegó a su hora. Sin permiso (sombra, simulado o aprobado fuera de activo) queda como ensayo. */
async function publicar(ctx: Ctx) {
  if ((await sql`select privado.en_pausa(${ctx.cuenta.id}, 'publicacion') as p`)[0].p) return { publicadas: 0, ensayadas: 0, en_pausa: true };
  const listas = await sql`select d.*, a.id as apr_id, a.estado as apr_estado, a.modo as apr_modo from crm.diseno_piezas d join crm.aprobaciones a on a.id = d.aprobacion_id
    where d.cuenta_id = ${ctx.cuenta.id} and d.estado = 'aprobada' and a.estado = 'aprobada' and d.simulado = ${ctx.simulado}
      and (d.programada_para <= now() or d.simulado) order by d.programada_para limit 3`;
  let publicadas = 0, ensayadas = 0;
  for (const p of listas) {
    const permiso = Permiso.para(ctx, { id: p.apr_id, estado: p.apr_estado, modo: p.apr_modo });
    if (!permiso) {
      await sql`update crm.diseno_piezas set estado = 'ensayada', aviso = 'Ensayo: no se publicó (agente fuera de activo o aprobada fuera de activo).' where id = ${p.id}`;
      await sql`update crm.aprobaciones set resultado = coalesce(resultado, '{}'::jsonb) || '{"publicacion": "Ensayo: no se publicó."}' where id = ${p.apr_id}`;
      ensayadas++; continue;
    }
    const rutas = p.laminas as string[], fotos = await Promise.all(rutas.map((r) => almacen(ctx).firmar("piezas", r, 3600)));
    let alguna = false;
    for (const red of p.redes as ("instagram" | "facebook")[]) {
      const meta = await metaPublicar(ctx, red);
      if (meta.simulado) { anotar(ctx, red, new Error(`${red} no está conectado: no se publicó ahí`)); continue; }
      // La pieza entra al registro de siempre (crm.piezas, crm.publicaciones) en el momento de publicarse.
      const [pieza] = await sql`insert into crm.piezas (cuenta_id, figma_archivo, figma_nodo, nombre, fecha, redes, tema, ruta, estado, texto)
        values (${ctx.cuenta.id}, 'codigo', ${p.id}, ${p.titulo}, ${mazatlan().fecha}, ${p.redes}, ${p.titulo}, ${rutas[0]}, 'aprobada', ${p.texto})
        on conflict (cuenta_id, figma_archivo, figma_nodo) do update set texto = excluded.texto returning id`;
      const [u] = await sql`insert into crm.publicaciones (cuenta_id, pieza_id, canal_id, red, estado, texto, programada_para, aprobacion_id, intentos, tomada_en)
        values (${ctx.cuenta.id}, ${pieza.id}, ${meta.canal}, ${red}, 'publicando', ${p.texto}, ${p.programada_para}, ${p.apr_id}, 1, now())
        on conflict (pieza_id, red) do nothing returning id`;
      if (!u) continue;   // ya se intentó: no se publica dos veces
      try {
        const r = await meta.publicar(permiso, fotos, p.texto);
        await sql`update crm.publicaciones set estado = 'publicada', id_externo = ${r.id}, enlace = ${r.enlace}, publicada_en = now() where id = ${u.id}`;
        await sql`update crm.piezas set estado = 'publicada' where id = ${pieza.id}`;
        await sql`update crm.diseno_piezas set pieza_id = ${pieza.id} where id = ${p.id}`;
        await actividad(ctx.cuenta.id, "publicacion", `Publicado en ${red}: ${p.titulo}`, { enlace: r.enlace, pieza: pieza.id, codigo_origen: p.codigo_origen });
        alguna = true; publicadas++;
      } catch (e) {
        const msg = String((e as Error).message).slice(0, 300);
        await sql`update crm.publicaciones set estado = 'error', error = ${msg} where id = ${u.id}`;
        await sql`update crm.diseno_piezas set estado = 'error', aviso = ${msg} where id = ${p.id}`;
        if (e instanceof ErrorRestriccion) { await sql`select privado.pausar(${ctx.cuenta.id}, 'publicacion', ${"aviso de restricción de " + red}, ${sql.json({ texto: msg })})`; throw e; }
        anotar(ctx, `publicar en ${red}`, e);
      }
    }
    if (alguna) {
      await sql`update crm.diseno_piezas set estado = 'publicada' where id = ${p.id} and estado = 'aprobada'`;
      if (p.noticia_id) await sql`update crm.noticias set estado = 'publicada' where id = ${p.noticia_id}`;
    } else await sql`update crm.diseno_piezas set estado = 'error', aviso = coalesce(aviso, 'No hay red conectada para publicar.') where id = ${p.id} and estado = 'aprobada'`;
  }
  return { publicadas, ensayadas };
}

async function turno(ctx: Ctx) {
  const t = await tokensDe(ctx);
  const planeadas = await planear(ctx), a = await armar(ctx, t), p = await publicar(ctx);
  if (!planeadas && !a.dibujadas && !a.completas && !p.publicadas && !p.ensayadas) return "nada" as const;
  return { planeadas, ...a, ...p, tokens: t.origen };
}

/** Fecha y hora escritas por la persona («2026-12-28 10:00», hora de Mazatlán). Si no se entiende, se conserva la que había. */
export function leerFechaHora(s: string): Date | null {
  const m = s.trim().match(/^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const d = instante(m[1], `${m[2].padStart(2, "0")}:${m[3]}`);
  return Number.isNaN(d.getTime()) ? null : d;
}
async function ejecutar(ctx: Ctx, cuerpo: J) {
  const lote = await decididas(ctx, cuerpo.aprobacion);
  for (const a of lote) {
    if (a.estado === "rechazada") { await sql`update crm.diseno_piezas set estado = 'descartada' where id = ${a.contenido.pieza_id}`; await atendida(a.id, { texto: "Descartada." }); continue; }
    const cuando = leerFechaHora(campo(a, "fecha_hora"));
    await sql`update crm.diseno_piezas set estado = 'aprobada', texto = ${campo(a, "texto")}, programada_para = coalesce(${cuando}, programada_para) where id = ${a.contenido.pieza_id} and estado = 'en_cola'`;
    await atendida(a.id, { texto: `Aprobada.${cuando ? "" : " No entendí la fecha: se queda la que tenía."} Se publica a su hora solo si el agente de diseño está en activo.` });
  }
  return lote.length ? { atendidas: lote.length } : "nada" as const;
}

/** Foto diaria de alcance y comentarios. Los números los lee de Meta el recolector que ya existía; aquí solo se guarda el día. */
async function metricas(ctx: Ctx) {
  const r = await sql`insert into crm.metricas_diarias (publicacion_id, cuenta_id, fecha, alcance, comentarios, me_gusta, compartidos, guardados)
    select m.publicacion_id, m.cuenta_id, ${mazatlan().fecha}, m.alcance, m.comentarios, m.me_gusta, m.compartidos, m.guardados
    from crm.metricas m where m.cuenta_id = ${ctx.cuenta.id} and m.tomada_en >= now() - interval '2 days'
    on conflict (publicacion_id, fecha) do update set alcance = excluded.alcance, comentarios = excluded.comentarios, me_gusta = excluded.me_gusta,
      compartidos = excluded.compartidos, guardados = excluded.guardados returning 1`;
  return r.length ? { publicaciones: r.length } : "nada" as const;
}

registrar("diseno", { porDefecto: "turno", pasos: { turno, ejecutar, metricas } });
