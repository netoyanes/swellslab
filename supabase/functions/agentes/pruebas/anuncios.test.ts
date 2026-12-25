import { assert, correr, cuentaNueva, decidir, enCola, espiarFetch, igual, prueba, simular, sinError, sql } from "./ayuda.ts";
import { LECTURA_SIMULADA, type Lectura } from "../adaptadores/meta_anuncios.ts";
import { codigoDe, type Cruce, diasRestantes, proponerAcciones, topesDe, validarAccion } from "../agentes/anuncios.ts";

const T = topesDe({}), DIA = new Date("2027-01-26T19:00:00Z");           // quedan 6 días de enero
const sinCruce: Cruce = { conversaciones: 0, calificadas: 0, por_codigo: {} };
const lectura = (cambios: Partial<Lectura> = {}): Lectura => ({ ...structuredClone(LECTURA_SIMULADA), ...cambios });

prueba("anuncios: tope mensual, regla de paro y código de origen (reglas en código)", () => {
  igual([codigoDe("IG-Zarpe · lámina 1"), codigoDe("Campaña vieja"), diasRestantes(DIA), T.mensual_mxn], ["ig-zarpe", null, 6, 3000]);
  const mover = { tipo: "mover_presupuesto" as const, monto_mxn: 20, de_conjunto: "8002", a_conjunto: "8001" };
  igual(validarAccion(mover, lectura({ gasto_mes: 500 }), 3000, DIA), null, "cabe:");
  assert(/rebasa el tope mensual/.test(validarAccion(mover, lectura({ gasto_mes: 2900 }), 3000, DIA) ?? ""), "2,900 + 120 × 6 rebasa");
  assert(/ya se gastó/.test(validarAccion(mover, lectura({ gasto_mes: 3000 }), 3000, DIA) ?? ""));
  assert(validarAccion({ ...mover, monto_mxn: 55 }, lectura({ gasto_mes: 500 }), 3000, DIA), "no deja el origen por debajo del mínimo");
  assert(validarAccion({ ...mover, tipo: "crear_campana" as never }, lectura(), 3000, DIA), "acción desconocida");
  igual(validarAccion({ tipo: "pausar_todo", monto_mxn: 0 }, lectura({ gasto_mes: 9999 }), 3000, DIA), null, "pausar siempre cabe:");
  // Regla de paro: a los 1,000 pesos, si la conversación cuesta más de 80 o nadie calificó, se propone pausar todo.
  const cara = proponerAcciones(lectura(), { ...sinCruce, calificadas: 2 }, T, DIA);
  igual([cara.length, cara[0].tipo], [1, "pausar_todo"]);
  assert(/más de \$80 MXN/.test(cara[0].razon) && cara[0].monto_mxn === 720, "monto y razón");
  const nadie = proponerAcciones(lectura({ gasto_mes: 1000, conversaciones_mes: 20 }), sinCruce, T, DIA);
  assert(nadie[0].tipo === "pausar_todo" && /nadie calificó/.test(nadie[0].razon));
  // Antes del punto de revisión solo se juzga cada anuncio: el que gastó y no inició conversaciones se propone pausar.
  const antes = proponerAcciones(lectura({ gasto_mes: 800, conversaciones_mes: 20 }), { ...sinCruce, calificadas: 1 }, T, DIA);
  igual(antes.map((a) => [a.tipo, a.anuncio_id, a.monto_mxn]), [["pausar_anuncio", "9002", 380]]);
  assert(antes.every((a) => a.razon && a.monto_mxn >= 0) && !antes.some((a) => /campa/i.test(a.tipo)), "todas con monto y razón; ninguna crea campañas");
  return Promise.resolve();
});

prueba("anuncios: la corrida simulada termina sin error y deja propuestas con monto y razón en la cola", async () => {
  const c = await cuentaNueva("anuncios");
  sinError(await simular("anuncios", c));
  const cola = await enCola(c, "anuncios");
  assert(cola.length >= 1 && cola.every((a) => a.tipo === "anuncio" && /MXN/.test(a.resumen) && a.motivo), "propuestas con pesos y razón");
  igual((await sql`select gasto_mes_mxn::int as g, conversaciones_mes as n, costo_conversacion_mxn::int as c, calificadas from crm.anuncios_resumen where cuenta_id = ${c.id}`)[0], { g: 1120, n: 5, c: 224, calificadas: 0 });
  igual((await sql`select codigo_origen from crm.anuncios_diario where cuenta_id = ${c.id} order by 1`).map((x) => x.codigo_origen), ["fb-zarpe", "ig-zarpe"]);
  sinError(await simular("anuncios", c));
  igual((await enCola(c, "anuncios")).length, cola.length, "no duplica propuestas pendientes:");
  igual(await decidir(c, cola[0].id), { ok: true });
  sinError(await simular("anuncios", c, { paso: "ejecutar" }));
  igual((await sql`select estado from crm.anuncios_acciones where aprobacion_id = ${cola[0].id}`)[0].estado, "ensayada");
});

prueba("anuncios: cruce con el CRM por código de origen", async () => {
  const c = await cuentaNueva("anuncios");
  const persona = async (texto: string, conOportunidad: boolean) => {
    const [k] = await sql`insert into crm.contactos (cuenta_id, nombre) values (${c.id}, 'Persona') returning id`;
    const [v] = await sql`insert into crm.conversaciones (cuenta_id, contacto_id, canal, id_externo) values (${c.id}, ${k.id}, 'instagram', ${crypto.randomUUID()}) returning id`;
    await sql`insert into crm.mensajes (cuenta_id, conversacion_id, direccion, autor, texto) values (${c.id}, ${v.id}, 'entrante', 'contacto', ${texto})`;
    if (conOportunidad) {
      const [o] = await sql`insert into crm.oportunidades (cuenta_id, titulo) values (${c.id}, 'Zarpe') returning id`;
      await sql`insert into crm.oportunidad_contactos (oportunidad_id, contacto_id, cuenta_id) values (${o.id}, ${k.id}, ${c.id})`;
    }
  };
  await persona("Hola, vi el anuncio. Código IG-ZARPE", true); await persona("me interesa ig-zarpe", false); await persona("hola", true);
  sinError(await simular("anuncios", c));
  const [r] = await sql`select calificadas, por_codigo from crm.anuncios_resumen where cuenta_id = ${c.id}`;
  igual([r.calificadas, r.por_codigo["ig-zarpe"].conversaciones, r.por_codigo["ig-zarpe"].calificadas, r.por_codigo["fb-zarpe"].conversaciones], [1, 2, 1, 0]);
});

prueba("anuncios: en sombra no se escribe a Meta; en activo se ejecuta solo lo aprobado, y lo que rebasa el tope se rechaza aunque esté aprobado", async () => {
  const c = await cuentaNueva("anuncios");
  await sql`update crm.cuentas set principal = false where principal`; await sql`update crm.cuentas set principal = true where id = ${c.id}`;
  Deno.env.set("META_ADS_TOKEN", "token-falso"); Deno.env.set("META_ADS_CUENTA", "act_123456");
  let gasto = 2900;
  const fila = (a: Lectura["anuncios"][number], ayer: boolean) => ({ ad_id: a.id, ad_name: a.nombre, adset_id: a.conjunto_id, adset_name: a.conjunto, campaign_id: a.campana_id, spend: String(ayer ? a.gasto_ayer : a.gasto_7d),
    actions: [{ action_type: "onsite_conversion.messaging_conversation_started_7d", value: String(ayer ? a.conversaciones_ayer : a.conversaciones_7d) }] });
  const espia = espiarFetch((url, init) => {
    if (!url.includes("graph.facebook.com")) return null;
    const u = new URL(url), cuerpo = (d: unknown) => new Response(JSON.stringify(d));
    if ((init?.method ?? "GET") !== "GET") return cuerpo({ success: true });
    if (u.pathname.endsWith("/insights")) return cuerpo({ data: u.searchParams.get("level") === "account" ? [{ spend: String(gasto), actions: [{ action_type: "onsite_conversion.messaging_conversation_started_7d", value: "40" }] }]
      : LECTURA_SIMULADA.anuncios.map((a) => fila(a, u.searchParams.get("date_preset") === "yesterday")) });
    if (u.pathname.endsWith("/adsets")) return cuerpo({ data: LECTURA_SIMULADA.conjuntos.map((k) => ({ id: k.id, name: k.nombre, daily_budget: String(k.presupuesto_diario * 100), effective_status: "ACTIVE" })) });
    if (u.pathname.endsWith("/ads")) return cuerpo({ data: LECTURA_SIMULADA.anuncios.map((a) => ({ id: a.id, effective_status: "ACTIVE" })) });
    return cuerpo({ currency: "MXN" });
  });
  const escrituras = () => espia.llamadas.filter((l) => l.metodo !== "GET" && l.url.includes("graph.facebook.com")).map((l) => `${new URL(l.url).pathname.split("/").pop()} ${l.cuerpo}`);
  const accion = async (modo: string, tipo: string, extra: Record<string, unknown> = {}, editable?: Record<string, string>) => {
    const [f] = await sql`insert into crm.anuncios_acciones ${sql({ cuenta_id: c.id, tipo, monto_mxn: 20, razon: "prueba", ...extra })} returning id`;
    const [a] = await sql`insert into crm.aprobaciones (cuenta_id, tipo, agente, resumen, modo, contenido) values (${c.id}, 'anuncio', 'anuncios', 'Acción', ${modo}, ${sql.json({ accion_id: f.id, ...(editable ? { editable } : {}) })}) returning id`;
    await sql`update crm.anuncios_acciones set aprobacion_id = ${a.id} where id = ${f.id}`;
    igual(await decidir(c, a.id), { ok: true });
    return f.id as string;
  };
  const estado = async (id: string) => (await sql`select estado, resultado from crm.anuncios_acciones where id = ${id}`)[0];
  try {
    // Sombra: la lectura diaria usa la credencial, pero no hay ninguna escritura, ni siquiera con la acción aprobada.
    sinError(await correr({ agente: "anuncios", cuenta: c.id }));
    const enSombra = await accion("sombra", "pausar_anuncio", { anuncio_id: "9002" });
    sinError(await correr({ agente: "anuncios", cuenta: c.id, paso: "ejecutar" }));
    igual([escrituras(), (await estado(enSombra)).estado], [[], "ensayada"]);
    assert(espia.llamadas.some((l) => l.url.includes("act_123456/insights")), "sí leyó la cuenta propia");
    // Activo. Aprobada por error una acción que rebasa el tope: el código la rechaza, avisa y no toca Meta.
    await sql`select privado.cambiar_modo(${c.slug}, 'anuncios', 'activo')`;
    const rebasa = await accion("activo", "mover_presupuesto", { de_conjunto: "8002", a_conjunto: "8001" }, { monto_mxn: "20" });
    sinError(await correr({ agente: "anuncios", cuenta: c.id, paso: "ejecutar" }));
    const r = await estado(rebasa);
    igual([escrituras(), r.estado], [[], "rechazada_tope"]);
    assert(/tope mensual/.test(r.resultado), r.resultado);
    igual((await sql`select count(*)::int as n from crm.alarmas where cuenta_id = ${c.id} and tipo = 'tope_anuncios'`)[0].n, 1);
    // Con gasto bajo, lo aprobado en activo sí se ejecuta: pausar un anuncio y mover presupuesto (primero baja, luego sube).
    gasto = 300;
    const viejaSombra = await accion("sombra", "pausar_anuncio", { anuncio_id: "9001" });
    await accion("activo", "pausar_anuncio", { anuncio_id: "9002" });
    await accion("activo", "mover_presupuesto", { de_conjunto: "8002", a_conjunto: "8001" }, { monto_mxn: "20" });
    sinError(await correr({ agente: "anuncios", cuenta: c.id, paso: "ejecutar" }));
    igual(escrituras().sort(), ['8001 {"daily_budget":8000}', '8002 {"daily_budget":4000}', '9002 {"status":"PAUSED"}']);
    igual((await estado(viejaSombra)).estado, "ensayada", "aprobada en sombra, no se ejecuta aunque el agente ya esté en activo:");
    assert(!espia.llamadas.some((l) => l.metodo !== "GET" && /campaigns|adcreatives|act_/.test(l.url)), "nunca crea campañas ni anuncios");
    // El tope no se puede subir de 3,000 desde la configuración.
    let error = "";
    try { await sql`update crm.config_agentes set topes = topes || '{"mensual_mxn": 9000}' where cuenta_id = ${c.id} and agente = 'anuncios'`; } catch (e) { error = String(e); }
    assert(/anuncios_tope_mensual/.test(error), "la base no acepta un tope mayor");
  } finally { espia.soltar(); Deno.env.delete("META_ADS_TOKEN"); Deno.env.delete("META_ADS_CUENTA"); await sql`update crm.cuentas set principal = false where id = ${c.id}`; }
});
