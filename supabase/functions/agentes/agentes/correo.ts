// Agente 4 · Correo. Envía solo filas aprobadas, desde un subdominio de envío, con tope diario y horario hábil de Mazatlán.
// Un solo seguimiento a los cuatro días hábiles, nunca un tercero. Una queja, demasiados rebotes o DNS mal: se pausa todo.
import { type J, sql } from "../_shared/bd.ts";
import { corrida, type Ctx, type Cuenta, Permiso } from "../_shared/contexto.ts";
import { actividad, atendida, campo, decididas, proponer, suprimido, suprimir } from "../_shared/cola.ts";
import { comoDatos, objeto, pedir, texto, TONO } from "../_shared/claude.ts";
import { env, json } from "../_shared/entorno.ts";
import { LINEA_MARCA, revisar } from "../_shared/guardas.ts";
import { diasHabilesEntre, enHorario } from "../_shared/tiempo.ts";
import { correo as proveedor, dmarc, firmaValida } from "../adaptadores/correo.ts";
import { ENTRADAS } from "../entradas.ts";
import { registrar } from "../registro.ts";

interface Config { dominio: string; principal: string; de: string; responderA: string; privacidad: string; firma: string }
/** Sin subdominio de envío propio (distinto del dominio principal) y sin aviso de privacidad, no sale nada. */
export function configuracion(ctx: Ctx): Config | string {
  const t = ctx.simulado ? { dominio_envio: "envios.ejemplo.test", dominio_principal: "ejemplo.test", remitente_nombre: "Neto de Swells Lab",
    aviso_privacidad_url: "https://ejemplo.test/privacidad", ...Object.fromEntries(Object.entries(ctx.topes).filter(([, v]) => v !== null)) } as J : ctx.topes;
  const dominio = String(t.dominio_envio ?? "").toLowerCase(), principal = String(t.dominio_principal ?? "").toLowerCase();
  if (!dominio || !principal) return "falta el dominio de envío o el dominio principal";
  if (dominio === principal || !dominio.endsWith("." + principal)) return "el dominio de envío debe ser un subdominio distinto del dominio principal";
  if (!t.aviso_privacidad_url) return "falta la liga del aviso de privacidad";
  if (!t.remitente_nombre) return "falta el nombre del remitente";
  return { dominio, principal, de: `${t.remitente_nombre} <${t.remitente_usuario ?? "hola"}@${dominio}>`, responderA: `respuestas@${dominio}`,
    privacidad: String(t.aviso_privacidad_url), firma: String(t.firma ?? t.remitente_nombre) };
}
const ligaBaja = (token: string) => `${(env("SUPABASE_URL") || "https://proyecto.ejemplo.test").replace(/\/$/, "")}/functions/v1/agentes/baja?t=${token}`;
export function armar(c: J, cfg: Config) {
  const baja = ligaBaja(c.token_baja);
  return { id: c.id, de: cfg.de, para: c.para, asunto: c.asunto, responderA: cfg.responderA,
    texto: `${c.cuerpo.trim()}\n\n${cfg.firma}\n\n--\nSi no quieres recibir más correos, responde BAJA o entra aquí: ${baja}\nAviso de privacidad: ${cfg.privacidad}`,
    cabeceras: { "List-Unsubscribe": `<${baja}>, <mailto:baja@${cfg.dominio}?subject=BAJA>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } };
}

/** Lo aprobado en la cola se vuelve correo por enviar. Cada correo nace de una fila aprobada, sin excepción. */
async function recoger(ctx: Ctx) {
  // Primer correo: sale de un prospecto aprobado (agente 3) que publica su correo.
  const prospectos = await sql`select a.id, a.contenido from crm.aprobaciones a where a.cuenta_id = ${ctx.cuenta.id} and a.tipo = 'prospecto' and a.estado = 'aprobada'
    and (a.modo = 'simulado') = ${ctx.simulado} and nullif(a.contenido->>'para', '') is not null and a.contenido->'editable' ? 'correo'
    and not exists (select 1 from crm.correos k where k.aprobacion_id = a.id) limit 50`;
  for (const a of prospectos) {
    const [p] = await sql`select contacto_id from crm.prospectos where id = ${a.contenido.prospecto_id ?? null}`;
    await sql`insert into crm.correos (cuenta_id, aprobacion_id, prospecto_id, contacto_id, tipo, para, asunto, cuerpo, estado, simulado)
      values (${ctx.cuenta.id}, ${a.id}, ${a.contenido.prospecto_id ?? null}, ${p?.contacto_id ?? null}, 'primero', ${String(a.contenido.para).toLowerCase()},
              ${a.contenido.editable.asunto ?? ""}, ${a.contenido.editable.correo}, 'por_enviar', ${ctx.simulado}) on conflict (aprobacion_id) do nothing`;
  }
  // Seguimientos: el borrador ya existe; al aprobarse pasa a por enviar con lo que la persona haya editado.
  const seguimientos = (await decididas(ctx)).filter((a) => (a.modo === "simulado") === ctx.simulado);
  for (const a of seguimientos) {
    if (a.estado === "aprobada") {
      await sql`update crm.correos set estado = 'por_enviar', asunto = ${campo(a, "asunto")}, cuerpo = ${campo(a, "correo")} where aprobacion_id = ${a.id} and estado = 'borrador'`;
      await atendida(a.id, { texto: "Aprobado. Sale en el siguiente horario hábil, dentro del tope diario." });
    } else {
      await sql`update crm.correos set estado = 'cancelado', motivo = 'descartado en la cola' where aprobacion_id = ${a.id} and estado = 'borrador'`;
      await atendida(a.id, { texto: "Descartado." });
    }
  }
  return prospectos.length + seguimientos.length;
}

/** SPF, DKIM y DMARC del dominio de envío, una vez al día. Si algo falla, se pausa. */
async function autenticacion(ctx: Ctx, cfg: Config): Promise<boolean> {
  const [previa] = await sql`select spf and dkim and dmarc as bien, revisado_en from crm.correo_dominio where cuenta_id = ${ctx.cuenta.id} and dominio = ${cfg.dominio} and simulado = ${ctx.simulado}`;
  if (previa && Date.now() - new Date(previa.revisado_en).getTime() < 24 * 3600 * 1000 && !ctx.simulado) return previa.bien;
  const d = await proveedor(ctx).dominio(cfg.dominio), m = await dmarc(ctx, [cfg.dominio, cfg.principal]);
  await sql`insert into crm.correo_dominio (cuenta_id, dominio, spf, dkim, dmarc, detalle, simulado) values (${ctx.cuenta.id}, ${cfg.dominio}, ${d.spf}, ${d.dkim}, ${m}, ${d.detalle}, ${ctx.simulado})
            on conflict (cuenta_id, dominio, simulado) do update set spf = excluded.spf, dkim = excluded.dkim, dmarc = excluded.dmarc, detalle = excluded.detalle, revisado_en = now()`;
  if (d.spf && d.dkim && m) return true;
  const faltan = [!d.spf && "SPF", !d.dkim && "DKIM", !m && "DMARC"].filter(Boolean).join(", ");
  await sql`select privado.pausar(${ctx.cuenta.id}, 'correo', ${"falla " + faltan + " en " + cfg.dominio}, ${sql.json({ texto: `Revisa los registros DNS de ${cfg.dominio}. ${d.detalle}` })})`;
  return false;
}

async function seguimientos(ctx: Ctx) {
  const dias = Number(ctx.topes.seguimiento_dias_habiles ?? 4);
  const candidatos = await sql`select k.* from crm.correos k where k.cuenta_id = ${ctx.cuenta.id} and k.tipo = 'primero' and k.estado in ('enviado', 'ensayado') and k.simulado = ${ctx.simulado}
    and k.enviado_en < now() - make_interval(days => ${dias}) and not exists (select 1 from crm.correos s where s.seguimiento_de = k.id) limit 20`;
  let n = 0;
  for (const k of candidatos) {
    if (diasHabilesEntre(new Date(k.enviado_en)) < dias) continue;
    if (await suprimido(ctx.cuenta.id, "correo", k.para)) continue;   // antes de cualquier borrador
    const base = { asunto: `Re: ${k.asunto}`, correo: `Hola. Te escribí hace unos días con una idea para tu negocio. Si te interesa, te comparto la propuesta. Si no es buen momento, no vuelvo a escribir.\n\n${LINEA_MARCA}` };
    let b = await pedir<typeof base>(ctx, {
      sistema: `Escribes un único correo de seguimiento para alguien que no respondió el primero. Una persona lo revisará.\n${TONO}\nMáximo cuatro frases. Recuerda la idea sin repetir todo, ofrece compartir la propuesta y deja claro que no habrá más correos. No incluyas ligas.`,
      contenido: comoDatos("datos", `Asunto del primer correo: ${k.asunto}\nPrimer correo:\n${k.cuerpo}`), esquema: objeto({ asunto: texto, correo: texto }), simulada: () => base });
    if (!revisar(b.correo, { hechos: k.cuerpo }).ok || !revisar(b.asunto, { hechos: k.asunto, maximo: 150 }).ok) b = base;
    const id = await proponer(ctx, { tipo: "correo", objeto: `seguimiento:${k.id}`, resumen: `Seguimiento único para ${k.para}`, venceEnDias: 10,
      vista_previa: `Para ${k.para}\nAsunto: ${b.asunto}\n\n${b.correo}`, motivo: `Pasaron ${dias} días hábiles sin respuesta. Es el único seguimiento: no habrá un tercero.`,
      contenido: { para: k.para, canal: "correo", correo_de_origen: k.id, editable: { asunto: b.asunto, correo: b.correo }, etiquetas: { asunto: "Asunto", correo: "Correo" } } });
    if (!id) continue;
    await sql`insert into crm.correos (cuenta_id, aprobacion_id, prospecto_id, contacto_id, tipo, seguimiento_de, para, asunto, cuerpo, estado, simulado)
              values (${ctx.cuenta.id}, ${id}, ${k.prospecto_id}, ${k.contacto_id}, 'seguimiento', ${k.id}, ${k.para}, ${b.asunto}, ${b.correo}, 'borrador', ${ctx.simulado})`;
    n++;
  }
  return n;
}

async function enviar(ctx: Ctx) {
  const r: J = { recogidos: await recoger(ctx), enviados: 0, ensayados: 0 };
  r.seguimientos = await seguimientos(ctx);
  const nada = () => (r.recogidos || r.seguimientos || r.motivo ? r : "nada" as const);
  if ((await sql`select privado.en_pausa(${ctx.cuenta.id}, 'correo') as p`)[0].p) { r.en_pausa = true; return nada(); }
  const [hay] = await sql`select 1 from crm.correos where cuenta_id = ${ctx.cuenta.id} and estado = 'por_enviar' and simulado = ${ctx.simulado} limit 1`;
  if (!hay) return nada();
  const cfg = configuracion(ctx);
  if (typeof cfg === "string") { r.motivo = "Sin configurar: " + cfg; return r; }
  if (!ctx.simulado && !enHorario(ctx.horarios)) { r.fuera_de_horario = true; return nada(); }
  if (!(await autenticacion(ctx, cfg))) { r.en_pausa = true; return r; }

  for (let i = 0; i < Number(ctx.topes.por_corrida ?? 5); i++) {
    // El tope diario vive en la base: privado.correo_tomar no entrega un correo más allá del tope.
    const [k] = await sql`select * from privado.correo_tomar(${ctx.cuenta.id}, ${ctx.simulado})`;
    if (!k?.id) { r.tope_o_vacio = true; break; }
    if (await suprimido(ctx.cuenta.id, "correo", k.para)) {   // la supresión se consulta otra vez justo antes de enviar
      await sql`update crm.correos set estado = 'cancelado', motivo = 'está en la lista de supresión', tomado_en = null where id = ${k.id}`;
      continue;
    }
    const [apr] = await sql`select id, estado, modo from crm.aprobaciones where id = ${k.aprobacion_id}`;
    if (apr?.estado !== "aprobada") { await sql`update crm.correos set estado = 'cancelado', motivo = 'sin fila aprobada', tomado_en = null where id = ${k.id}`; continue; }
    const permiso = Permiso.para(ctx, apr as J), m = armar(k, cfg);
    try {
      // Sin permiso (sombra, simulado o aprobado fuera de activo) no se llama al proveedor: queda como ensayo.
      const salida = permiso ? await proveedor(ctx).enviar(permiso, m) : null;
      const real = Boolean(salida) && !salida!.id.startsWith("sim-");
      await sql`update crm.correos set estado = ${real ? "enviado" : "ensayado"}, proveedor_id = ${salida?.id ?? null}, enviado_en = now(), texto_final = ${m.texto} where id = ${k.id}`;
      if (real) { r.enviados++; await actividad(ctx.cuenta.id, "correo_enviado", `Correo enviado a ${k.para}`, { asunto: k.asunto, correo: k.id }, { contacto: k.contacto_id }, "correo"); }
      else r.ensayados++;
      if (k.tipo === "primero") await sql`update crm.aprobaciones set ejecutada_en = coalesce(ejecutada_en, now()), resultado = coalesce(resultado, '{}'::jsonb) || ${sql.json({ correo: real ? `Correo enviado a ${k.para}.` : `Ensayo: el correo a ${k.para} no salió (agente fuera de activo).` })} where id = ${apr.id} and tipo = 'prospecto'`;
    } catch (e) {
      await sql`update crm.correos set estado = 'por_enviar', tomado_en = null, motivo = ${String((e as Error).message).slice(0, 200)} where id = ${k.id}`;
      throw e;
    }
  }
  return r;
}

export interface Evento { tipo: "entregado" | "respuesta" | "rebote" | "queja" | "baja"; correo_id?: string; proveedor_id?: string; token?: string; de?: string; asunto?: string; texto?: string; evento_id?: string }
/** Lo que llega del proveedor (o de la liga de baja). Una queja pausa todo; un rebote suprime y revisa la tasa de 7 días. */
async function procesar(ctx: Ctx, ev: Evento) {
  const [k] = ev.correo_id ? await sql`select * from crm.correos where id = ${ev.correo_id} and cuenta_id = ${ctx.cuenta.id}`
    : ev.token ? await sql`select * from crm.correos where token_baja = ${ev.token} and cuenta_id = ${ctx.cuenta.id}`
    : ev.proveedor_id ? await sql`select * from crm.correos where proveedor_id = ${ev.proveedor_id} and cuenta_id = ${ctx.cuenta.id}`
    : await sql`select * from crm.correos where cuenta_id = ${ctx.cuenta.id} and para = ${String(ev.de ?? "").toLowerCase()} and estado <> 'borrador' order by enviado_en desc nulls last limit 1`;
  if (!k) return "nada" as const;
  let tipo = ev.tipo;
  if (tipo === "respuesta" && /^\s*(re:\s*)*baja\b|\bbaja\s*$/im.test(`${ev.asunto ?? ""}\n${(ev.texto ?? "").split("\n").slice(0, 3).join("\n")}`)) tipo = "baja";
  const [nuevo] = await sql`insert into crm.correo_eventos (cuenta_id, correo_id, tipo, proveedor_evento_id, detalle, simulado)
    values (${ctx.cuenta.id}, ${k.id}, ${tipo}, ${ev.evento_id ?? null}, ${sql.json({ de: ev.de ?? k.para, asunto: ev.asunto ?? null, texto: (ev.texto ?? "").slice(0, 2000) })}, ${k.simulado})
    on conflict (proveedor_evento_id) do nothing returning id`;
  if (!nuevo) return { repetido: true };
  const c = ctx.cuenta.id;
  if (tipo === "entregado") return { tipo };
  if (tipo === "queja") {
    await sql`update crm.correos set estado = 'quejado' where id = ${k.id}`;
    await suprimir(c, "correo", k.para, "queja de spam", "correo");
    await sql`select privado.alarmar(${c}, 'queja_spam', 'correo', ${`Queja de spam de ${k.para}`}, ${sql.json({ texto: "Se pausó todo el envío de correo. Solo tú levantas la pausa." })})`;
    await sql`select privado.pausar(${c}, 'correo', 'queja de spam', ${sql.json({ texto: `Queja de ${k.para}` })})`;
  } else if (tipo === "rebote") {
    await sql`update crm.correos set estado = 'rebotado' where id = ${k.id}`;
    await suprimir(c, "correo", k.para, "rebote", "correo");
    const [t] = await sql`select count(*) filter (where estado = 'rebotado')::float as rebotes, count(*)::float as enviados from crm.correos
      where cuenta_id = ${c} and simulado = ${k.simulado} and enviado_en >= now() - interval '7 days' and estado in ('enviado', 'ensayado', 'respondido', 'rebotado', 'quejado', 'baja')`;
    const pct = t.enviados ? (t.rebotes / t.enviados) * 100 : 0;
    if (pct > Number(ctx.topes.rebotes_max_pct ?? 3)) await sql`select privado.pausar(${c}, 'correo', 'rebotes de 7 días arriba del tope', ${sql.json({ texto: `${t.rebotes} rebotes de ${t.enviados} correos en 7 días.` })})`;
  } else if (tipo === "baja") {
    await sql`update crm.correos set estado = 'baja' where id = ${k.id}`;
    await suprimir(c, "correo", k.para, "pidió baja", "correo");
    if (k.contacto_id) await sql`update crm.contactos set baja_en = coalesce(baja_en, now()) where id = ${k.contacto_id}`;
  } else {
    await sql`update crm.correos set estado = 'respondido', respondido_en = now() where id = ${k.id}`;
    if (!k.simulado) {
      await actividad(c, "correo_respuesta", `${k.para} respondió tu correo`, { asunto: ev.asunto ?? k.asunto, correo: k.id, texto: (ev.texto ?? "").slice(0, 500) }, { contacto: k.contacto_id }, "correo");
      await sql`select privado.crm_avisar(${c}, 'respuesta_correo', 'Respondieron tu correo', ${k.para}, '/admin/cola')`;
    }
  }
  // Con respuesta, baja, queja o rebote ya no hay seguimiento: lo pendiente se vence.
  await sql`update crm.aprobaciones a set estado = 'vencida', motivo = ${"ya no aplica: " + tipo} from crm.correos s
            where s.aprobacion_id = a.id and (s.seguimiento_de = ${k.id} or s.id = ${k.id}) and a.estado = 'pendiente'`;
  await sql`update crm.correos set estado = 'cancelado', motivo = ${"ya no aplica: " + tipo} where seguimiento_de = ${k.id} and estado in ('borrador', 'por_enviar')`;
  return { tipo, correo: k.id };
}

async function cuentaDe(donde: ReturnType<typeof sql>): Promise<Cuenta | null> {
  const [f] = await donde as unknown as J[];
  if (!f) return null;
  return (await sql`select id, slug, nombre, principal, config from crm.cuentas where id = ${f.cuenta_id}`)[0] as unknown as Cuenta ?? null;
}
const TIPOS: Record<string, Evento["tipo"]> = { "email.bounced": "rebote", "email.complained": "queja", "email.delivered": "entregado", "email.received": "respuesta" };
ENTRADAS["/webhook-correo"] = async (req) => {
  const cuerpo = await req.text();
  if (!(await firmaValida(env("RESEND_WEBHOOK_SECRETO"), req.headers, cuerpo))) return json({ error: "firma inválida" }, 401);
  const j = JSON.parse(cuerpo), tipo = TIPOS[j.type];
  if (!tipo) return json({ ok: true, ignorado: j.type });
  const d = j.data ?? {}, de = String(d.from ?? "").match(/[^\s<>]+@[^\s<>]+/)?.[0]?.toLowerCase();
  const ev: Evento = tipo === "respuesta" ? { tipo, de, asunto: d.subject, texto: d.text ?? "", evento_id: req.headers.get("svix-id")! }
    : { tipo, proveedor_id: d.email_id, evento_id: req.headers.get("svix-id")! };
  const cuenta = await cuentaDe(ev.proveedor_id ? sql`select cuenta_id from crm.correos where proveedor_id = ${ev.proveedor_id}`
    : sql`select cuenta_id from crm.correos where para = ${de ?? ""} and not simulado order by enviado_en desc nulls last limit 1`);
  if (!cuenta) return json({ ok: true, sin_correo: true });
  await corrida(cuenta, "correo", "evento", { siempre: true }, (ctx) => procesar(ctx, ev));
  return json({ ok: true });
};
// Baja de un clic (RFC 8058: POST) y también al abrir la liga. Contesta en texto llano.
ENTRADAS["/baja"] = async (req) => {
  const token = new URL(req.url).searchParams.get("t") ?? "";
  const cuenta = /^[a-f0-9]{32,80}$/.test(token) ? await cuentaDe(sql`select cuenta_id from crm.correos where token_baja = ${token}`) : null;
  if (cuenta) await corrida(cuenta, "correo", "evento", { siempre: true }, (ctx) => procesar(ctx, { tipo: "baja", token }));
  return new Response("Listo. No volverás a recibir correos de Swells Lab.", { status: 200, headers: { "content-type": "text/plain; charset=utf-8" } });
};

registrar("correo", { porDefecto: "enviar", pasos: { enviar, evento: (ctx, cuerpo) => procesar(ctx, cuerpo.evento), ejecutar: async (ctx) => ((await recoger(ctx)) ? { recogidos: true } : "nada") } });
