import { assert, correr, cuentaNueva, decidir, enCola, espiarFetch, igual, prueba, simular, sinError, sql } from "./ayuda.ts";
import { memoria } from "../adaptadores/almacen.ts";
import { extraer } from "../adaptadores/figma_tokens.ts";
import { publicadoSimulado } from "../adaptadores/meta_publicar.ts";
import { codigoOrigen, leerFechaHora } from "../agentes/diseno.ts";
import { conTokens, dibujar, partir } from "../diseno/plantillas.ts";

/** Lee el tamaño de un JPEG de su cabecera (marcador SOF). */
function tamano(j: Uint8Array): [number, number] {
  for (let i = 2; i < j.length;) { const m = j[i + 1], largo = (j[i + 2] << 8) | j[i + 3]; if (m >= 0xc0 && m <= 0xc2) return [(j[i + 7] << 8) | j[i + 8], (j[i + 5] << 8) | j[i + 6]]; i += 2 + largo; }
  return [0, 0];
}

prueba("diseño: plantillas, tokens y código de origen", () => {
  igual([codigoOrigen("instagram", "zarpe"), codigoOrigen("facebook", "Marea")], ["ig-zarpe", "fb-marea"]);
  assert(dibujar({ plantilla: "oferta", texto: "Zarpe", codigo: "IG-ZARPE" }).includes("CÓDIGO IG-ZARPE"), "la oferta lleva su código");
  assert(!dibujar({ plantilla: "portada", texto: "<script>" }).includes("<script>"), "el texto se escapa");
  assert(partir("uno dos tres cuatro cinco seis", "Geist", 50, 300).length > 1);
  const t = conTokens({ color: { coral: "#112233", inventado: "#000000", ink: "rojo" }, tamano: { portada: 120 } });
  igual([t.color.coral, t.color.ink, t.tipografia.tamano.portada, "inventado" in t.color], ["#112233", "#0A1A1F", 120, false]);
  const f = extraer({ children: [{ name: "color/coral", fills: [{ type: "SOLID", color: { r: 1, g: 0, b: 0 } }] }, { name: "Tamaño / portada", style: { fontSize: 140, fontFamily: "Instrument Serif" } }, { name: "otra cosa" }] });
  igual([f.color, f.tamano, f.familias], [{ coral: "#FF0000" }, { portada: 140 }, ["Instrument Serif"]]);
  igual(leerFechaHora("2026-12-28 10:00")?.toISOString(), "2026-12-28T17:00:00.000Z", "hora de Mazatlán:");
  igual(leerFechaHora("mañana"), null);
  return Promise.resolve();
});

prueba("diseño: la corrida simulada dibuja láminas de 1080 × 1350 en JPEG y deja las piezas en la cola", async () => {
  const c = await cuentaNueva("diseno");
  sinError(await simular("noticias", c));
  for (const a of await enCola(c, "noticias")) igual(await decidir(c, a.id, "aprobar", { mi_lectura: "Yo empezaría por los mensajes." }), { ok: true });
  sinError(await simular("noticias", c, { paso: "ejecutar" }));
  sinError(await simular("diseno", c));
  const cola = await enCola(c, "diseno");
  igual(cola.length, 4, "dos noticias y la oferta de ejemplo en dos redes:");
  const carrusel = cola.find((a) => a.contenido.adjuntos.length === 5)!, oferta = cola.find((a) => a.contenido.adjuntos.length === 1)!;
  for (const adj of [...carrusel.contenido.adjuntos, ...oferta.contenido.adjuntos]) {
    const j = memoria.get("piezas/" + adj.ruta)!;
    assert(j && j[0] === 0xff && j[1] === 0xd8, "es JPEG");
    igual(tamano(j), [1080, 1350]);
  }
  const piezas = await sql`select tipo, codigo_origen, redes from crm.diseno_piezas where cuenta_id = ${c.id} and tipo = 'oferta' order by codigo_origen`;
  igual(piezas.map((p) => p.codigo_origen), ["fb-zarpe", "ig-zarpe"], "cada pieza de oferta lleva su código de origen:");
  // Aprobar: en simulado se ensaya, no se publica; y nada llega al publicador que ya existía.
  igual(await decidir(c, carrusel.id, "aprobar", { fecha_hora: "2027-01-04 09:30" }), { ok: true });
  sinError(await simular("diseno", c, { paso: "ejecutar" }));
  igual((await sql`select programada_para from crm.diseno_piezas where aprobacion_id = ${carrusel.id}`)[0].programada_para.toISOString(), "2027-01-04T16:30:00.000Z");
  publicadoSimulado.length = 0;
  sinError(await simular("diseno", c));
  igual((await sql`select estado from crm.diseno_piezas where aprobacion_id = ${carrusel.id}`)[0].estado, "ensayada");
  igual([(await sql`select count(*)::int as n from crm.publicaciones where cuenta_id = ${c.id}`)[0].n, (await sql`select count(*)::int as n from crm.piezas where cuenta_id = ${c.id}`)[0].n, publicadoSimulado.length], [0, 0, 0]);
});

prueba("diseño: en sombra no hay escrituras a Meta; en activo, solo lo aprobado en activo, y como carrusel", async () => {
  const c = await cuentaNueva("diseno");
  // Canales conectados (con acceso de mentira en Vault) y dos piezas listas: una aprobada en sombra y otra en activo.
  for (const red of ["instagram", "facebook"]) {
    const [s] = await sql`insert into vault.secrets (secret) values ('token-falso') returning id`;
    await sql`insert into crm.canales (cuenta_id, tipo, id_externo, nombre, estado, secreto_id) values (${c.id}, ${red}, ${"id-" + red}, ${red}, 'activo', ${s.id})`;
  }
  const lista = async (modo: string) => {
    const [a] = await sql`insert into crm.aprobaciones (cuenta_id, tipo, agente, resumen, modo, contenido) values (${c.id}, 'diseno', 'diseno', 'Pieza', ${modo}, '{}') returning id`;
    await sql`insert into crm.diseno_piezas (cuenta_id, tipo, redes, titulo, plan, laminas, texto, estado, programada_para, aprobacion_id)
      values (${c.id}, 'noticia', '{instagram,facebook}', ${"Pieza " + modo}, '[]', ${[`${c.id}/codigo/x/1.jpg`, `${c.id}/codigo/x/2.jpg`]}, 'Texto', 'en_cola', now() - interval '1 minute', ${a.id})`;
    await sql`update crm.aprobaciones set contenido = ${sql.json({ pieza_id: (await sql`select id from crm.diseno_piezas where aprobacion_id = ${a.id}`)[0].id, editable: { texto: "Texto", fecha_hora: "" } })} where id = ${a.id}`;
    igual(await decidir(c, a.id), { ok: true });
    return a.id as string;
  };
  const espia = espiarFetch((url, init) => new Response(JSON.stringify(url.includes("api.figma.com") ? { document: { children: [] } } : (init?.method ?? "GET") === "GET" ? { status_code: "FINISHED", permalink: "https://instagram.com/p/x" } : { id: "meta-1" })));
  try {
    await lista("sombra");
    sinError(await correr({ agente: "diseno", cuenta: c.id, paso: "ejecutar" }));
    sinError(await correr({ agente: "diseno", cuenta: c.id }));                       // agente en sombra
    igual(espia.llamadas.filter((l) => l.metodo !== "GET"), [], "ninguna escritura en sombra:");
    await sql`select privado.cambiar_modo(${c.slug}, 'diseno', 'activo')`;
    const sombra = await lista("sombra"), activo = await lista("activo");
    sinError(await correr({ agente: "diseno", cuenta: c.id, paso: "ejecutar" }));
    sinError(await correr({ agente: "diseno", cuenta: c.id }));
    const escrituras = espia.llamadas.filter((l) => l.metodo !== "GET" && l.url.includes("graph.facebook.com")).map((l) => l.url.split("/").slice(-2).join("/"));
    // Instagram: dos hijos + carrusel + publicar. Facebook: dos fotos sin publicar + la publicación.
    igual(escrituras, ["id-instagram/media", "id-instagram/media", "id-instagram/media", "id-instagram/media_publish", "id-facebook/photos", "id-facebook/photos", "id-facebook/feed"]);
    igual((await sql`select d.estado from crm.diseno_piezas d where d.aprobacion_id in (${sombra}, ${activo}) order by d.titulo`).map((x) => x.estado), ["publicada", "ensayada"]);
    const pub = await sql`select red, estado, id_externo from crm.publicaciones where cuenta_id = ${c.id} order by red`;
    igual(pub.map((u) => [u.red, u.estado, u.id_externo]), [["facebook", "publicada", "meta-1"], ["instagram", "publicada", "meta-1"]], "queda en el registro de siempre:");
    // Segunda vuelta: no se publica dos veces.
    const antes = espia.llamadas.length;
    sinError(await correr({ agente: "diseno", cuenta: c.id }));
    igual(espia.llamadas.filter((l, i) => i >= antes && l.metodo !== "GET").length, 0);
    // Foto diaria de resultados a partir de lo que ya recoge el recolector existente.
    await sql`insert into crm.metricas (publicacion_id, cuenta_id, alcance, comentarios, completo) select id, cuenta_id, 120, 3, true from crm.publicaciones where cuenta_id = ${c.id}`;
    sinError(await correr({ agente: "diseno", cuenta: c.id, paso: "metricas" }));
    igual((await sql`select count(*)::int as n, min(alcance) as alcance from crm.metricas_diarias where cuenta_id = ${c.id}`)[0], { n: 2, alcance: 120 });
  } finally { espia.soltar(); }
});
