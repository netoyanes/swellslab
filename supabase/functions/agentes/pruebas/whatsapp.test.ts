import { assert, como, correr, cuentaNueva, decidir as decidirCola, enCola, espiarFetch, igual, prueba, simular, sinError, sql } from "./ayuda.ts";
import { decidir, elegir, type Estado, type Lectura, origenDe, recibir, reglas, rellenar, sinSensibles } from "../agentes/whatsapp.ts";
import { ENTRADAS } from "../entradas.ts";
import { hmac } from "../_shared/entorno.ts";

const lectura = (x: Partial<Lectura> = {}): Lectura => ({ ruta: "servicio", molesto: false, pide_precio: false, pregunta_si_es_ia: false, paquete: "sin_dato", tema: "", datos: {}, ...x });
const estado = (x: Partial<Estado> = {}): Estado => ({ exp: {}, paso: null, esCliente: false, primera: false, deAnuncio: false, precios: {}, minimo: 4, ...x });
let n = 0;
// El cliente de Claude se queda con el primer fetch que ve: la lectura simulada se comparte entre pruebas.
let lee: Lectura;
const aviso = (telefono: string, texto: string, extra: Record<string, unknown> = {}) => ({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: {
  metadata: { phone_number_id: "999" }, contacts: [{ wa_id: telefono, profile: { name: "Perfil" } }],
  messages: [{ id: `wamid.${Date.now()}.${n++}`, from: telefono, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: texto }, ...extra }] } }] }] });
async function principal(prefijo: string) {
  const c = await cuentaNueva(prefijo);
  await sql`update crm.cuentas set principal = false where principal`; await sql`update crm.cuentas set principal = true where id = ${c.id}`;
  Deno.env.set("WHATSAPP_NUMERO_ID", "999");
  return c;
}
const soltar = async (id: string) => { for (const k of ["WHATSAPP_NUMERO_ID", "WHATSAPP_TOKEN", "ANTHROPIC_API_KEY", "META_APP_SECRET", "WHATSAPP_VERIFY_TOKEN"]) Deno.env.delete(k); await sql`update crm.cuentas set principal = false where id = ${id}`; };
const tel = () => `52155${String(Date.now()).slice(-6)}${n++}`.slice(0, 14);

prueba("whatsapp: la corrida simulada termina sin error y deja en la cola cómo contestaría", async () => {
  const c = await cuentaNueva("wa");
  sinError(await simular("whatsapp", c));
  const cola = await enCola(c, "whatsapp");
  igual(cola.length, 3);
  assert(cola.every((a) => a.modo === "simulado" && a.tipo === "whatsapp"));
  assert(cola.some((a) => a.vista_previa.includes("neto@swells.mx")), "el otro tema se manda al correo");
  igual((await sql`select count(*)::int as n from crm.contactos where cuenta_id = ${c.id}`)[0].n, 0, "en simulado no se crean personas:");
});

prueba("whatsapp: el guion escucha — cuatro datos de a uno, resumen confirmado, oferta, y cierra cuando dicen que sí", () => {
  const paso = (d: { exp: Record<string, unknown> }, x: Partial<Lectura>, e: Partial<Estado> = {}) => decidir(lectura(x), estado({ exp: d.exp, paso: "llego", plazo: "un máximo de 2 días hábiles", ...e }));
  let d = decidir(lectura({ datos: {} }), estado({ primera: true }));
  igual(d.clave, "saludo_servicio");
  d = paso(d, { datos: { negocio: "Mariscos El Faro" } });
  igual(d.clave, "pregunta_nombre");
  d = paso(d, { datos: { nombre: "Laura", ciudad: "Mazatlán" } });
  igual(d.clave, "pregunta_dolor", "la ciudad ya no se pide antes de ofrecer:");
  d = paso(d, { paquete: "corriente", tipo_dolor: "mensajes", datos: { dolor: "no me doy abasto" } });
  igual(d.clave, "pregunta_como_vende_mensajes", "la pregunta reconoce lo que le duele:");
  d = paso(d, { canales: ["whatsapp", "redes"], datos: { como_vende: "WhatsApp e Instagram" } });
  igual([d.clave, d.exp.canal], ["resumen", "WhatsApp y redes"], "con los cuatro datos va el resumen, no la oferta:");
  // Corrige una vez: se vuelve a resumir con el dato nuevo. A la segunda corrección pasa a una persona.
  let c = paso(d, { afirma: "no" });
  igual(c.clave, "resumen_corrige");
  c = paso(c, { datos: { negocio: "Mariscos La Puntilla" } });
  igual([c.clave, c.exp.negocio], ["resumen", "Mariscos La Puntilla"]);
  igual(paso(c, { afirma: "no" }).clave, "persona");
  d = paso(d, { afirma: "si" });
  igual(d.clave, "oferta_corriente");
  igual(paso(d, {}).espera, true, "si no queda claro que aceptó, sigue una persona:");
  let no = paso(d, { afirma: "no" });
  igual(no.clave, "oferta_no");
  igual(paso(no, { afirma: "no" }).clave, "persona");
  d = paso(d, { afirma: "si" });
  igual(d.clave, "pregunta_para_cuando");
  d = paso(d, { datos: { para_cuando: "febrero" } });
  igual(d.clave, "pregunta_correo", "la ciudad ya la dio; falta el correo:");
  const sin = paso(d, { datos: { correo: "no tengo" } });
  igual([sin.clave, sin.paso], ["cierre_sin_correo", "calificado"], "el correo se pide una sola vez:");
  igual(paso(d, { datos: { correo: "laura@elfaro.mx" } }, { plazo: "" }).clave, "cierre_sin_correo", "sin plazo fijado no se promete plazo:");
  d = paso(d, { datos: { correo: "laura@elfaro.mx" } });
  igual([d.clave, d.paso, Boolean(d.avisar)], ["cierre", "calificado", true]);
  igual(decidir(lectura(), estado({ exp: d.exp, paso: "calificado" })).espera, true, "después del cierre sigue una persona:");
  return Promise.resolve();
});

prueba("whatsapp: servicios, objeciones, otro idioma, quien llega del radar y las variantes de un texto", () => {
  const listo = { negocio: "Tours Bahía", nombre: "Raúl", dolor: "contestar de noche", como_vende: "WhatsApp", _resumen: "ok", paquete: "corriente", tipo_negocio: "servicio" };
  let d = decidir(lectura(), estado({ exp: listo, paso: "llego" }));
  igual(d.clave, "oferta_corriente_servicios", "a un servicio con reservas se le ofrece la versión de servicios:");
  d = decidir(lectura({ afirma: "si" }), estado({ exp: d.exp, paso: "llego" }));
  igual(d.clave, "pregunta_para_cuando");
  d = decidir(lectura({ datos: { para_cuando: "ya", ciudad: "Mazatlán" } }), estado({ exp: d.exp, paso: "llego" }));
  igual([d.clave, d.paso], ["cierre_demo", "calificado"], "la demostración no pide correo:");
  igual(decidir(lectura(), estado({ exp: { ...listo, paquete: "a_medida" }, paso: "llego" })).clave, "oferta_a_medida");
  igual(decidir(lectura(), estado({ exp: { ...listo, paquete: "sin_dato" }, paso: "llego" })).clave, "oferta_ninguno");
  // Una objeción se contesta una vez; si la repite, pasa a una persona.
  let o = decidir(lectura({ objecion: "caro" }), estado({ exp: listo, paso: "llego" }));
  igual(o.clave, "objecion_caro");
  igual(decidir(lectura({ objecion: "lo_pienso" }), estado({ exp: o.exp, paso: "llego" })).clave, "objecion_lo_pienso");
  o = decidir(lectura({ objecion: "caro" }), estado({ exp: o.exp, paso: "llego" }));
  igual([o.clave, o.espera], ["persona", true]);
  // El precio sin cifra se explica una vez.
  let p = decidir(lectura({ pide_precio: true }), estado({ paso: "llego" }));
  igual(p.clave, "precio_sin");
  igual(decidir(lectura({ pide_precio: true }), estado({ exp: p.exp, paso: "llego" })).clave, "persona");
  const en = decidir(lectura({ idioma: "en" }), estado({ primera: true }));
  igual([en.clave, en.espera], ["persona_ingles", true]);
  const r = decidir(lectura(), estado({ primera: true, origen: "radar" }));
  igual([r.clave, Boolean(r.avisar)], ["saludo_radar", true], "a quien tú contactaste primero se te avisa de inmediato:");
  igual(decidir(lectura(), estado({ primera: true, origen: "taller" })).clave, "saludo_taller");
  igual(decidir(lectura({ datos: { negocio: "tu panadería" } }), estado({ primera: true })).clave, "saludo_conocido", "aunque ya diga su negocio, el primer mensaje se presenta:");
  igual(origenDe(["Hola, vengo por radar-mzt4rent"], null).origen, "radar");
  // Variantes: solo cuentan las que tienen sus huecos llenos; entre esas se alterna.
  const g = new Map([["q", "Gracias, {nombre}. ¿Qué vendes?"], ["q_b", "Cuéntame de {negocio}."], ["q_c", "¿Qué vendes?"]].map(([clave, texto]) => [clave, { clave, texto, segura: true }]));
  igual(elegir(g, "q", {}, 0)!.clave, "q_c", "sin datos sale la que no tiene huecos:");
  igual([0, 1, 2].map((n) => elegir(g, "q", { nombre: "Ana" }, n)!.clave), ["q", "q_c", "q"]);
  igual(elegir(g, "no_existe", {}, 0), null);
  return Promise.resolve();
});

prueba("whatsapp: otro tema va al correo, no se insiste, y el precio nunca lo inventa el agente", () => {
  let d = decidir(lectura({ ruta: "otro_tema", tema: "contratar DJ" }), estado({ primera: true }));
  igual([d.clave, d.paso], ["otro_tema", "otro_tema"]);
  d = decidir(lectura({ ruta: "no_claro" }), estado({ exp: d.exp, paso: "otro_tema" }));
  igual(d.clave, "otro_tema_insiste");
  igual(decidir(lectura({ ruta: "otro_tema" }), estado({ exp: d.exp, paso: "otro_tema" })).clave, null, "a la tercera ya no contesta:");
  igual(decidir(lectura({ pide_precio: true, paquete: "zarpe" }), estado()).clave, "precio_sin");
  igual(decidir(lectura({ pide_precio: true, paquete: "zarpe" }), estado({ precios: { zarpe: "$1 al mes" } })).clave, "precio_con");
  igual(decidir(lectura({ ruta: "pide_persona" }), estado()).espera, true);
  igual(decidir(lectura(), estado({ esCliente: true })).clave, "cliente");
  // Tres veces la misma pregunta: mejor una persona.
  let e = decidir(lectura(), estado({ paso: "llego", exp: { negocio: "x" } }));
  igual(e.clave, "pregunta_nombre");
  e = decidir(lectura(), estado({ paso: "llego", exp: e.exp }));
  igual(decidir(lectura(), estado({ paso: "llego", exp: e.exp })).clave, "persona");
  igual(rellenar("Listo, {nombre}. Propuesta para {negocio}.", { negocio: "El Faro" }), "Listo. Propuesta para El Faro.");
  igual(origenDe(["Hola, vengo por ig-zarpe"], null), { origen: "pieza", codigo: "ig-zarpe", paquete: "zarpe" });
  igual(origenDe(["hola"], { source_id: "123", headline: "Conoce Corriente" }), { origen: "anuncio", codigo: "anuncio-123", paquete: "corriente" });
  igual(reglas("¿sigues tocando de DJ?").ruta, "otro_tema");
  assert(!sinSensibles("mi tarjeta es 4242 4242 4242 4242").includes("4242"), "una tarjeta no se guarda");
  return Promise.resolve();
});

prueba("whatsapp: en sombra llena el expediente y deja la respuesta en la cola; BAJA entra a supresión y no se le vuelve a contestar", async () => {
  const c = await principal("wa");
  try {
    const t = tel();
    igual((await recibir(aviso(t, "Hola, soy Laura. Tengo una panadería y quiero una tienda en línea, vengo por ig-zarpe"))).nuevos, 1);
    igual((await recibir({ ...aviso(t, "x"), entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: "otro" }, messages: [{ id: "a", from: t, type: "text", text: { body: "x" } }] } }] }] })).nuevos, 0, "otro número se ignora:");
    sinError(await correr({ agente: "whatsapp", cuenta: c.id }));
    const [k] = await sql`select k.* from crm.contactos k join crm.identidades i on i.contacto_id = k.id where i.cuenta_id = ${c.id} and i.valor = ${t}`;
    igual([k.paso, k.origen, k.codigo_origen, k.expediente.paquete, k.nombre], ["llego", "pieza", "ig-zarpe", "zarpe", "Laura"]);
    const [m] = await sql`select atendido_en, direccion from crm.mensajes where cuenta_id = ${c.id}`;
    assert(m.atendido_en && m.direccion === "entrante", "el respondedor de Instagram y Facebook no lo toma");
    let cola = await enCola(c, "whatsapp");
    igual(cola.length, 1);
    igual(cola[0].modo, "simulado", "sin clave de Claude la fila entra como de ejemplo:");
    // Un mensaje nuevo vence la respuesta anterior: nunca hay dos pendientes para la misma persona.
    await recibir(aviso(t, "¿Cuánto cuesta?"));
    sinError(await correr({ agente: "whatsapp", cuenta: c.id }));
    cola = await enCola(c, "whatsapp");
    igual(cola.map((a) => a.estado), ["vencida", "pendiente"]);
    assert(cola[1].vista_previa.includes("propuesta") && !/\$\s?\d/.test(cola[1].vista_previa), "sin precio cargado no dice ningún precio");
    await recibir(aviso(t, "BAJA"));
    sinError(await correr({ agente: "whatsapp", cuenta: c.id }));
    assert((await sql`select privado.suprimido(${c.id}, 'whatsapp', ${t}) as s`)[0].s, "quedó en la lista de supresión");
    igual((await enCola(c, "whatsapp")).filter((a) => a.estado === "pendiente").length, 0);
    await recibir(aviso(t, "Hola de nuevo"));
    sinError(await correr({ agente: "whatsapp", cuenta: c.id }));
    igual((await enCola(c, "whatsapp")).filter((a) => a.estado === "pendiente").length, 0, "a un suprimido no se le prepara nada:");
    // Otra cuenta no ve nada de esta.
    const otra = await cuentaNueva("wa-otra");
    for (const tabla of ["whatsapp_entrantes", "whatsapp_guion"]) {
      igual(await como(otra.usuario, async (s) => (await s.unsafe(`select count(*)::int as n from crm.${tabla} where cuenta_id = '${c.id}'`))[0].n), 0, `${tabla} de otra cuenta:`);
    }
  } finally { await soltar(c.id); }
});

prueba("whatsapp: la entrada rechaza una firma inválida y contesta la verificación de Meta", async () => {
  const c = await principal("wa");
  Deno.env.set("META_APP_SECRET", "secreto-de-prueba"); Deno.env.set("WHATSAPP_VERIFY_TOKEN", "mi-token");
  try {
    const entrada = ENTRADAS["/webhook-whatsapp"], url = "https://x.test/functions/v1/agentes/webhook-whatsapp", cuerpo = JSON.stringify(aviso(tel(), "Buenas tardes"));
    igual((await entrada(new Request(url, { method: "POST", body: cuerpo, headers: { "x-hub-signature-256": "sha256=" + "0".repeat(64) } }))).status, 401);
    igual((await entrada(new Request(url, { method: "POST", body: cuerpo }))).status, 401);
    igual((await sql`select count(*)::int as n from crm.whatsapp_entrantes where cuenta_id = ${c.id}`)[0].n, 0, "un aviso falso no entra:");
    const buena = await entrada(new Request(url, { method: "POST", body: cuerpo, headers: { "x-hub-signature-256": "sha256=" + await hmac("secreto-de-prueba", cuerpo) } }));
    igual(buena.status, 200);
    igual((await enCola(c, "whatsapp")).length, 1, "con firma buena se atiende:");
    igual((await entrada(new Request(url + "?hub.mode=subscribe&hub.verify_token=otro&hub.challenge=123"))).status, 403);
    igual(await (await entrada(new Request(url + "?hub.mode=subscribe&hub.verify_token=mi-token&hub.challenge=123"))).text(), "123");
  } finally { await soltar(c.id); }
});

prueba("whatsapp: en sombra Meta no recibe nada; en activo sale solo lo seguro, lo demás espera aprobación y respeta las 24 horas", async () => {
  const c = await principal("wa");
  Deno.env.set("WHATSAPP_TOKEN", "token-falso"); Deno.env.set("ANTHROPIC_API_KEY", "sk-falsa");
  lee = lectura({ ruta: "no_claro" });
  const espia = espiarFetch((url) => url.includes("graph.facebook.com") ? new Response(JSON.stringify({ messages: [{ id: `wamid.salida.${n++}` }] }), { headers: { "content-type": "application/json" } })
    : new Response(JSON.stringify({ id: "msg_1", type: "message", role: "assistant", model: "claude-haiku-5-5", content: [{ type: "text", text: JSON.stringify(lee) }],
        stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 10, output_tokens: 5 } }), { headers: { "content-type": "application/json" } }));
  const aMeta = () => espia.llamadas.filter((l) => l.url.includes("graph.facebook.com"));
  try {
    const t = tel();
    await recibir(aviso(t, "Buenas"));
    sinError(await correr({ agente: "whatsapp", cuenta: c.id }));
    let cola = await enCola(c, "whatsapp");
    igual([cola.length, cola[0].modo, aMeta().length], [1, "sombra", 0], "en sombra va a la cola y Meta no recibe nada:");
    // Aprobado en sombra: ensayo. Ni pasando a activo sale.
    igual(await decidirCola(c, cola[0].id), { ok: true });
    await sql`select privado.cambiar_modo(${c.slug}, 'whatsapp', 'activo')`;
    sinError(await correr({ agente: "whatsapp", cuenta: c.id, paso: "ejecutar" }));
    igual(aMeta().length, 0, "lo aprobado en sombra no sale:");
    // En activo, un texto seguro del guion sale solo y queda en la conversación.
    lee = lectura({ ruta: "otro_tema", tema: "contratar DJ" });
    await recibir(aviso(t, "¿Sigues de DJ?"));
    sinError(await correr({ agente: "whatsapp", cuenta: c.id }));
    igual(aMeta().length, 1);
    assert(JSON.parse(aMeta()[0].cuerpo!).text.body.includes("neto@swells.mx") && JSON.parse(aMeta()[0].cuerpo!).to === t, "sale el texto del guion, a quien escribió");
    igual((await sql`select count(*)::int as n from crm.mensajes where cuenta_id = ${c.id} and direccion = 'saliente' and estado = 'enviado'`)[0].n, 1);
    // Un texto que no es seguro espera en la cola aunque el agente esté en activo.
    await sql`update crm.whatsapp_guion set segura = false where cuenta_id = ${c.id} and clave = 'otro_tema_insiste'`;
    await recibir(aviso(t, "Ándale, pásame su número"));
    sinError(await correr({ agente: "whatsapp", cuenta: c.id }));
    igual(aMeta().length, 1, "lo no seguro no sale solo:");
    cola = (await enCola(c, "whatsapp")).filter((a) => a.estado === "pendiente");
    igual([cola.length, cola[0].modo], [1, "activo"]);
    igual(await decidirCola(c, cola[0].id), { ok: true });
    sinError(await correr({ agente: "whatsapp", cuenta: c.id, paso: "ejecutar", aprobacion: cola[0].id }));
    igual(aMeta().length, 2, "aprobado en activo sí sale:");
    // Pasadas 24 horas desde su último mensaje, ni aprobado sale.
    const otro = tel();
    lee = lectura({ ruta: "pide_persona" });
    await sql`update crm.whatsapp_guion set segura = false where cuenta_id = ${c.id} and clave = 'persona'`;
    await recibir(aviso(otro, "Quiero hablar con alguien"));
    sinError(await correr({ agente: "whatsapp", cuenta: c.id }));
    cola = (await enCola(c, "whatsapp")).filter((a) => a.estado === "pendiente");
    await sql`update crm.conversaciones set ultimo_entrante_en = now() - interval '25 hours' where cuenta_id = ${c.id} and id_externo = ${otro}`;
    igual(await decidirCola(c, cola[0].id), { ok: true });
    sinError(await correr({ agente: "whatsapp", cuenta: c.id, paso: "ejecutar", aprobacion: cola[0].id }));
    igual(aMeta().length, 2, "fuera de la ventana no sale:");
    assert((await enCola(c, "whatsapp")).find((a) => a.id === cola[0].id)!.resultado.fuera_de_ventana);
    assert(aMeta().every((l) => !l.cuerpo!.includes("template")), "nunca una plantilla a un prospecto");
  } finally { espia.soltar(); await soltar(c.id); await sql`select privado.cambiar_modo(${c.slug}, 'whatsapp', 'sombra')`; }
});

prueba("whatsapp · evento: información, nombre, cuántos, liga de pago; sin liga o sin cupo pasa a una persona", async () => {
  const { decidirEvento } = await import("../agentes/whatsapp.ts");
  const ev = { id: "x", clave: "taller", nombre: "Taller de IA", cuando: "martes", lugar: "Perla", precio: "$1 de prueba", cupo: 15, liga_info: null, liga_1: "https://pago.test/1", liga_2: "https://pago.test/2" };
  let p = decidirEvento(lectura({ quiere_evento: true }), { exp: {}, ev, libres: 15, abierto: null });
  igual(p.clave, "evento_info");
  p = decidirEvento(lectura({ datos: { nombre: "Laura" } }), { exp: p.exp, ev, libres: 15, abierto: null });
  igual(p.clave, "evento_cuantos");
  const dos = decidirEvento(lectura({ lugares: 2 }), { exp: p.exp, ev, libres: 15, abierto: null });
  igual([dos.clave, dos.apartar], ["evento_pago", 2]);
  igual(decidirEvento(lectura({ lugares: 3 }), { exp: p.exp, ev, libres: 15, abierto: null }).espera, true, "sin liga para 3, te llega a ti:");
  igual(decidirEvento(lectura({ lugares: 2 }), { exp: p.exp, ev, libres: 1, abierto: null }).clave, "evento_lleno");
  igual(decidirEvento(lectura({ lugares: 6 }), { exp: p.exp, ev, libres: 15, abierto: null }).clave, "evento_persona");
  igual(decidirEvento(lectura(), { exp: p.exp, ev, libres: 15, abierto: { estado: "apartado", lugares: 2 } }).clave, "evento_pago", "si ya apartó, se le repite la liga:");
});

prueba("whatsapp · evento: aparta, el comprobante va a tu cola y el boleto solo sale cuando tú apruebas", async () => {
  const c = await principal("wa");
  Deno.env.set("WHATSAPP_TOKEN", "token-falso"); Deno.env.set("ANTHROPIC_API_KEY", "sk-falsa");
  lee = lectura({ quiere_evento: true, lugares: 2, datos: { nombre: "Laura" } });
  const espia = espiarFetch((url) => url.includes("graph.facebook.com") ? new Response(JSON.stringify({ messages: [{ id: `wamid.salida.${n++}` }] }), { headers: { "content-type": "application/json" } })
    : new Response(JSON.stringify({ id: "msg_1", type: "message", role: "assistant", model: "claude-haiku-5-5", content: [{ type: "text", text: JSON.stringify(lee) }],
        stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 10, output_tokens: 5 } }), { headers: { "content-type": "application/json" } }));
  const aMeta = () => espia.llamadas.filter((l) => l.url.includes("graph.facebook.com")).map((l) => JSON.parse(l.cuerpo!).text.body as string);
  try {
    await sql`insert into crm.eventos (cuenta_id, clave, nombre, cuando, lugar, precio, cupo, liga_2, activa) values (${c.id}, 'taller', 'Taller de IA', 'martes 19 de enero', 'Perla Escondida', '$1 de prueba', 3, 'https://pago.test/dos', true)`;
    await sql`select privado.cambiar_modo(${c.slug}, 'whatsapp', 'activo')`;
    const t = tel();
    await recibir(aviso(t, "Hola, soy Laura, quiero 2 lugares para el taller"));
    sinError(await correr({ agente: "whatsapp", cuenta: c.id }));
    assert(aMeta()[0].includes("https://pago.test/dos") && aMeta()[0].includes("2 lugares"), "sale la liga de dos lugares");
    igual((await sql`select estado, lugares, nombre from crm.boletos where cuenta_id = ${c.id}`).map((b) => [b.estado, b.lugares, b.nombre]), [["apartado", 2, "Laura"]]);
    // Otra persona pide 2 y solo queda 1.
    const otro = tel();
    await recibir(aviso(otro, "Soy Memo, quiero 2 lugares para el taller"));
    lee = lectura({ quiere_evento: true, lugares: 2, datos: { nombre: "Memo" } });
    sinError(await correr({ agente: "whatsapp", cuenta: c.id }));
    igual((await sql`select count(*)::int as n from crm.boletos where cuenta_id = ${c.id}`)[0].n, 1, "no se aparta más que el cupo:");
    // Llega la foto del comprobante: no sale boleto, queda en la cola.
    await recibir(aviso(t, "", { type: "image", text: undefined, image: { id: "media-1" } }));
    sinError(await correr({ agente: "whatsapp", cuenta: c.id }));
    assert(!aMeta().some((m) => m.includes("SW-")), "el boleto no sale sin tu aprobación");
    const fila = (await enCola(c, "whatsapp")).find((a) => a.estado === "pendiente" && a.contenido.accion === "boleto")!;
    assert(fila, "el comprobante quedó en la cola");
    igual((await sql`select estado from crm.boletos where cuenta_id = ${c.id}`)[0].estado, "comprobante");
    assert(!espia.llamadas.some((l) => l.url.includes("media-1")), "el comprobante no se descarga");
    igual(await decidirCola(c, fila.id), { ok: true });
    sinError(await correr({ agente: "whatsapp", cuenta: c.id, paso: "ejecutar", aprobacion: fila.id }));
    const [b] = await sql`select estado, codigo from crm.boletos where cuenta_id = ${c.id}`;
    igual(b.estado, "pagado");
    assert(aMeta().at(-1)!.includes(b.codigo) && aMeta().at(-1)!.includes("Laura"), "sale el boleto con su código");
  } finally { espia.soltar(); await soltar(c.id); await sql`select privado.cambiar_modo(${c.slug}, 'whatsapp', 'sombra')`; }
});

prueba("whatsapp · dueño: su número consulta el portal y no entra a ventas; en sombra no sale nada y a nadie más se le contesta así", async () => {
  const c = await principal("wa");
  const dueno = "19705550101";
  Deno.env.set("WHATSAPP_TOKEN", "token-falso"); Deno.env.set("ANTHROPIC_API_KEY", "sk-falsa"); Deno.env.set("WHATSAPP_DUENO", "+1 (970) 555-0101");
  lee = { respuesta: "Tienes 1 pendiente en la cola." } as unknown as Lectura;
  const espia = espiarFetch((url) => url.includes("graph.facebook.com") ? new Response(JSON.stringify({ messages: [{ id: `wamid.salida.${n++}` }] }), { headers: { "content-type": "application/json" } })
    : new Response(JSON.stringify({ id: "msg_1", type: "message", role: "assistant", model: "claude-haiku-5-5", content: [{ type: "text", text: JSON.stringify(lee) }],
        stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 10, output_tokens: 5 } }), { headers: { "content-type": "application/json" } }));
  const aMeta = () => espia.llamadas.filter((l) => l.url.includes("graph.facebook.com"));
  try {
    // En sombra: se lee, pero no sale nada. Tampoco se vuelve prospecto.
    await recibir(aviso(dueno, "¿Qué hay pendiente?"));
    sinError(await correr({ agente: "whatsapp", cuenta: c.id }));
    igual(aMeta().length, 0, "en sombra no sale:");
    // En activo: la respuesta va a su número y a nadie más.
    await sql`select privado.cambiar_modo(${c.slug}, 'whatsapp', 'activo')`;
    await recibir(aviso(dueno, "¿Qué hay pendiente?"));
    sinError(await correr({ agente: "whatsapp", cuenta: c.id }));
    igual(aMeta().length, 1);
    const cuerpo = JSON.parse(aMeta()[0].cuerpo!);
    igual([cuerpo.to, cuerpo.text.body], [dueno, "Tienes 1 pendiente en la cola."]);
    igual((await sql`select count(*)::int as n from crm.contactos where cuenta_id = ${c.id}`)[0].n, 0, "el dueño no se vuelve contacto:");
    igual((await enCola(c, "whatsapp")).length, 0, "ni deja nada en la cola:");
    // Otra persona sigue por el guion de siempre.
    lee = lectura({ ruta: "otro_tema", tema: "DJ" });
    const t = tel();
    await recibir(aviso(t, "¿Sigues de DJ?"));
    sinError(await correr({ agente: "whatsapp", cuenta: c.id }));
    igual(aMeta().length, 2);
    assert(JSON.parse(aMeta()[1].cuerpo!).text.body.includes("neto@swells.mx"), "a los demás, el guion");
    igual((await sql`select count(*)::int as n from crm.contactos where cuenta_id = ${c.id}`)[0].n, 1);
  } finally { espia.soltar(); Deno.env.delete("WHATSAPP_DUENO"); await soltar(c.id); await sql`select privado.cambiar_modo(${c.slug}, 'whatsapp', 'sombra')`; }
});
