import { assert, cuentaNueva, decidir, enCola, igual, prueba, simular, sinError, sql } from "./ayuda.ts";
import { auditar, robots } from "../agentes/radar/auditar.ts";
import { permitida, SITIOS_SIMULADOS } from "../adaptadores/sitios.ts";
import { MASCARA } from "../adaptadores/lugares.ts";
import { memoria } from "../adaptadores/almacen.ts";

const lector = (pedidas: string[]) => ({ traer(url: string) { pedidas.push(url); const html = SITIOS_SIMULADOS[url];
  return Promise.resolve(html === undefined ? { estado: 404, html: "", ms: 50, url } : { estado: 200, html, ms: 500, url }); } });

prueba("radar: robots.txt se respeta y cada página se pide una sola vez, máximo cinco", async () => {
  const permite = robots("User-agent: *\nDisallow: /privado\nAllow: /privado/menu\n\nUser-agent: SwellsLabRadar\nDisallow: /solo-nosotros\n");
  igual([permite("/solo-nosotros/x"), permite("/privado"), permite("/")], [false, true, true], "grupo propio:");
  igual([robots("User-agent: *\nDisallow: /privado\nAllow: /privado/menu")("/privado/menu"), robots("User-agent: *\nDisallow: /")("/")], [true, false]);
  const pedidas: string[] = [];
  const a = await auditar("https://mariscoselfaro.ejemplo.test/", lector(pedidas), 5);
  igual(pedidas.length, new Set(pedidas).size, "sin repetir:");
  assert(pedidas.length <= 6 && !pedidas.some((u) => u.includes("/admin")), "no entra a lo que robots prohíbe");
  igual([a.tiene_sitio, a.carga_bien_celular, a.boton_whatsapp, a.pago_en_linea, a.precios_o_catalogo, a.correo_contacto],
    [true, true, true, false, true, "hola@mariscoselfaro.ejemplo.test"]);
  const b: string[] = [];
  const cerrada = await auditar("https://clinicadental.ejemplo.test/", lector(b));
  igual([cerrada.bloqueado_por_robots, b], [true, ["https://clinicadental.ejemplo.test/robots.txt"]], "sitio cerrado por robots:");
  const red: string[] = [];
  igual([(await auditar("https://www.facebook.com/panaderialupita", lector(red))).tiene_sitio, red.length], [false, 0], "las redes no se leen:");
  igual([permitida("http://localhost/x"), permitida("http://10.0.0.1/"), permitida("https://negocio.mx/")], [false, false, true]);
  igual(MASCARA, "places.id,places.websiteUri", "máscara mínima de Places:");
});

prueba("radar: la corrida simulada termina sin error y deja prospectos en la cola", async () => {
  const c = await cuentaNueva("radar");
  sinError(await simular("radar", c));
  const cola = await enCola(c, "radar");
  assert(cola.length >= 3, `esperaba prospectos en cola, hay ${cola.length}`);
  assert(cola.every((a) => a.tipo === "prospecto" && a.modo === "simulado" && a.estado === "pendiente"));
  const faro = cola.find((a) => a.contenido.para === "hola@mariscoselfaro.ejemplo.test");
  assert(faro && faro.contenido.editable.correo && faro.contenido.adjuntos[0].ruta.endsWith(".pdf"), "trae correo y hoja de ruta");
  assert(memoria.get("agentes/" + faro.contenido.adjuntos[0].ruta)!.length > 1000, "el PDF existe");
  const p = await sql`select place_id, estado, puntaje, nombre, auditoria from crm.prospectos where cuenta_id = ${c.id} order by place_id`;
  assert(p.every((x) => x.puntaje === null || (x.puntaje >= 0 && x.puntaje <= 100)));
  igual(p.find((x) => x.place_id === "sim-taqueria-sin-sitio")!.auditoria.tiene_sitio, false);
  // El radar no envía: aprobar un dato simulado solo lo marca.
  igual(await decidir(c, faro.id), { ok: true });
  sinError(await simular("radar", c, { paso: "ejecutar", aprobacion: faro.id }));
  igual((await sql`select estado, contacto_id from crm.prospectos where aprobacion_id = ${faro.id}`)[0], { estado: "aprobado", contacto_id: null });
  // Una segunda corrida no duplica.
  sinError(await simular("radar", c));
  igual((await enCola(c, "radar")).length, cola.length, "sin duplicados:");
});

prueba("radar: un contacto suprimido nunca llega a borrador", async () => {
  const c = await cuentaNueva("radar");
  await sql`select privado.suprimir(${c.id}, 'correo', 'Hola@MariscosElFaro.ejemplo.test', 'pidió baja', 'prueba')`;
  await sql`select privado.suprimir(${c.id}, 'dominio', 'hotelolasaltas.ejemplo.test', 'queja', 'prueba')`;
  await sql`select privado.suprimir(${c.id}, 'lugar', 'sim-tours-pacifico', 'no contactar', 'prueba')`;
  sinError(await simular("radar", c));
  const cola = await enCola(c, "radar");
  assert(!cola.some((a) => /mariscoselfaro|hotelolasaltas|tourspacifico/.test(JSON.stringify(a.contenido))), "ningún suprimido en la cola");
  const p = await sql`select place_id, estado, borrador from crm.prospectos where cuenta_id = ${c.id}`;
  assert(!p.some((x) => x.place_id === "sim-tours-pacifico"), "el lugar suprimido ni se guarda");
  assert(p.filter((x) => /faro|olas/.test(x.place_id)).every((x) => x.estado === "suprimido" && x.borrador === null), "sin borrador");
  // Quien entra a la lista no sale.
  let fallo = false;
  try { await sql`delete from crm.supresion where cuenta_id = ${c.id}`; } catch { fallo = true; }
  assert(fallo, "la supresión no se borra");
});

prueba("radar: con tres montajes abiertos se queda en sombra aunque esté en activo", async () => {
  const c = await cuentaNueva("radar");
  await sql`select privado.cambiar_modo(${c.slug}, 'radar', 'activo')`;
  igual((await sql`select privado.modo_efectivo(${c.id}, 'radar') as m`)[0].m, "activo");
  for (const n of ["A", "B", "C"]) await sql`insert into crm.proyectos (cuenta_id, nombre, estado) values (${c.id}, ${n}, 'montaje')`;
  igual((await sql`select privado.modo_efectivo(${c.id}, 'radar') as m`)[0].m, "sombra");
  // Una Edge Function (sin sesión de dueño) no puede cambiar el modo.
  let fallo = false;
  try { await sql`update crm.config_agentes set modo = 'activo' where cuenta_id = ${c.id} and agente = 'correo'`; } catch { fallo = true; }
  assert(fallo, "el modo solo lo cambia el dueño");
});

prueba("radar: lo anotado en la bitácora de fuera entra al CRM una sola vez; a quien ya se le escribió queda como contactado", async () => {
  const c = await cuentaNueva("bit");
  const fila = (id: number, estado: string, sitio: string, contacto: string) => sql.json({ id, estado, sitio, nombre: `Negocio ${id}`, ciudad: "Tijuana, Baja California", giro: "Clínica dental",
    puntaje: 76, hallazgos: ["Sin tienda en línea"], contacto_publicado: contacto, canal_sugerido: "Correo", creado_en: new Date().toISOString() });
  await sql`select privado.radar_traer_fila(${c.id}, ${fila(1, "correo enviado", "https://www.Dental-Uno.com/inicio", "info@dental-uno.com · Tel. 664 000 0000")})`;
  await sql`select privado.radar_traer_fila(${c.id}, ${fila(2, "nuevo", "https://dos.mx", "Tel. 664 111 1111")})`;
  await sql`select privado.radar_traer_fila(${c.id}, ${fila(3, "rebote", "https://tres.mx", "ventas@tres.mx")})`;
  await sql`select privado.radar_traer_fila(${c.id}, ${fila(2, "whatsapp enviado", "https://dos.mx", "Tel. 664 111 1111")})`;   // la misma fila, ya contactada
  const ps = await sql`select place_id, estado, dominio, correo, auditoria->>'origen' as origen from crm.prospectos where cuenta_id = ${c.id} order by place_id`;
  igual(ps.map((p) => [p.place_id, p.estado, p.dominio, p.correo]), [["bitacora:1", "contactado", "dental-uno.com", "info@dental-uno.com"], ["bitacora:2", "contactado", "dos.mx", null], ["bitacora:3", "contactado", "tres.mx", "ventas@tres.mx"]]);
  assert((await sql`select privado.suprimido(${c.id}, 'correo', 'ventas@tres.mx') as s`)[0].s, "el correo que rebotó entra a supresión");
  // El agente no les prepara primer mensaje ni los vuelve a meter.
  sinError(await simular("radar", c));
  igual((await sql`select count(*)::int as n from crm.prospectos where cuenta_id = ${c.id} and place_id like 'bitacora:%' and estado <> 'contactado'`)[0].n, 0);
  igual((await sql`select count(*)::int as n from crm.aprobaciones a join crm.prospectos p on p.aprobacion_id = a.id where p.cuenta_id = ${c.id} and p.place_id like 'bitacora:%'`)[0].n, 0);
});
