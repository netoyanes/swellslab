import { assert, como, correr, cuentaNueva, decidir, enCola, espiarFetch, igual, prueba, simular, sinError, sql } from "./ayuda.ts";
import { memoria } from "../adaptadores/almacen.ts";
import { fechasDePublicacion, molde, siguientes } from "../agentes/linkedin.ts";

prueba("linkedin: molde, rotación de pilares y fechas", () => {
  const bien = "3 agentes ya trabajan en sombra.\nPreparan borradores.\nNada sale sin aprobación.\nAsí probamos en casa.\n¿Qué tarea pondrías primero?";
  igual(molde(bien, "3 agentes"), null);
  assert(molde(bien.replace("Preparan borradores.", "¿Y si falla? Preparan borradores.")), "dos preguntas no pasan");
  assert(molde(bien + "\nGracias."), "la pregunta va al final");
  assert(molde(bien, "7 visitas"), "la primera línea lleva el dato");
  assert(molde("3 agentes.\n¿Y tú?"), "faltan frases");
  igual([siguientes(null, 2), siguientes("operacion", 2), siguientes("leer_el_mar", 2)], [["bitacora", "operacion"], ["medir", "demos"], ["bitacora", "operacion"]]);
  igual(fechasDePublicacion({}, new Date("2026-12-28T03:00:00Z")).map((d) => d.toISOString()), ["2026-12-29T16:00:00.000Z", "2026-12-31T16:00:00.000Z"], "martes y jueves, 9:00 de Mazatlán:");
  return Promise.resolve();
});

prueba("linkedin: la corrida simulada deja dos borradores en la cola; aprobado sin credencial queda listo para copiar", async () => {
  const c = await cuentaNueva("linkedin");
  sinError(await simular("linkedin", c));
  const cola = await enCola(c, "linkedin");
  igual(cola.length, 2);
  assert(cola.every((a) => a.tipo === "linkedin" && molde(a.contenido.editable.texto) === null && "prueba_ruta" in a.contenido.editable), "cumplen el molde y piden prueba");
  sinError(await simular("linkedin", c));
  igual((await enCola(c, "linkedin")).length, 2, "dos por semana:");
  igual(await decidir(c, cola[0].id, "aprobar"), { ok: true });
  sinError(await simular("linkedin", c, { paso: "ejecutar" }));
  const [b] = await sql`select estado, aviso from crm.linkedin_borradores where aprobacion_id = ${cola[0].id}`;
  igual(b.estado, "por_copiar");
  assert(/prueba/i.test(b.aviso), "avisa que falta la prueba");
});

prueba("linkedin: sin material en la bitácora no inventa; con bitácora escribe del pilar que toca y usa la noticia aprobada", async () => {
  const c = await cuentaNueva("linkedin");
  sinError(await correr({ agente: "linkedin", cuenta: c.id, paso: "semana" }));
  igual((await sql`select count(*)::int as n from crm.linkedin_borradores where cuenta_id = ${c.id}`)[0].n, 0, "sin bitácora no hay borradores:");
  await sql`insert into crm.bitacora (cuenta_id, tipo, texto, dato) values (${c.id}, 'demo', 'Enseñé la demo a un restaurante del centro.', '1 demo')`;
  const [t] = await sql`select id from crm.noticias_temas where cuenta_id = ${c.id} limit 1`;
  await sql`insert into crm.noticias (cuenta_id, tema_id, semana, titular, resumen, significado, mi_lectura, fuentes, laminas, texto_redes, texto_linkedin, estado, aprobada_en)
    values (${c.id}, ${t.id}, '2026-S53', 'T', 'R', 'S', 'Yo empezaría por los mensajes.', '[{"url": "https://a.test"}]', '["1","2","3","4","5"]', 'x',
            ${"Salió una guía para negocios pequeños.\nLa IA prepara.\nUna persona revisa.\n¿Qué revisarías tú primero?"}, 'aprobada', now())`;
  // Sin clave de Claude el texto sale del simulador aunque la corrida sea real: lo que se prueba aquí es de dónde toma el material.
  sinError(await correr({ agente: "linkedin", cuenta: c.id, paso: "semana" }));
  const b = await sql`select pilar, texto from crm.linkedin_borradores where cuenta_id = ${c.id} order by creado_en, pilar`;
  igual(b.map((x) => x.pilar).sort(), ["demos", "leer_el_mar"]);
  const mar = b.find((x) => x.pilar === "leer_el_mar")!.texto as string;
  assert(mar.includes("Yo empezaría por los mensajes.") && mar.trim().endsWith("?") && molde(mar) === null, "mi lectura entra antes de la pregunta");
  igual((await sql`select count(*)::int as n from crm.bitacora where cuenta_id = ${c.id} and usada_en is not null`)[0].n, 1);
});

prueba("linkedin: en sombra no se escribe a LinkedIn; en activo solo lo aprobado en activo y con prueba. Recordatorio diario y lista a mano", async () => {
  const c = await cuentaNueva("linkedin");
  await sql`update crm.cuentas set principal = false where principal`; await sql`update crm.cuentas set principal = true where id = ${c.id}`;
  Deno.env.set("LINKEDIN_TOKEN", "token-falso"); Deno.env.set("LINKEDIN_PERSONA", "abc123");
  const espia = espiarFetch((url) => url.includes("initializeUpload") ? new Response(JSON.stringify({ value: { uploadUrl: "https://subida.linkedin.test/x", image: "urn:li:image:1" } }))
    : new Response("{}", { status: 201, headers: { "x-restli-id": "urn:li:share:9" } }));
  const listo = async (modo: string, prueba: string) => {
    const [a] = await sql`insert into crm.aprobaciones (cuenta_id, tipo, agente, resumen, modo, contenido) values (${c.id}, 'linkedin', 'linkedin', 'LinkedIn', ${modo}, '{}') returning id`;
    const [b] = await sql`insert into crm.linkedin_borradores (cuenta_id, semana, pilar, texto, programado_para, aprobacion_id) values (${c.id}, 's', 'bitacora', 'Texto', now() - interval '1 minute', ${a.id}) returning id`;
    await sql`update crm.aprobaciones set contenido = ${sql.json({ borrador_id: b.id, editable: { texto: "1 dato.\nUno.\nDos.\nTres.\n¿Y tú?", prueba_ruta: prueba, fecha_hora: "" } })} where id = ${a.id}`;
    igual(await decidir(c, a.id), { ok: true });
    return b.id as string;
  };
  const ruta = `${c.id}/pruebas/captura.png`; memoria.set("agentes/" + ruta, new Uint8Array([1, 2, 3]));
  try {
    const sombra = await listo("sombra", ruta);
    sinError(await correr({ agente: "linkedin", cuenta: c.id, paso: "ejecutar" }));
    sinError(await correr({ agente: "linkedin", cuenta: c.id, paso: "turno" }));
    igual(espia.llamadas.filter((l) => l.url.includes("linkedin")), [], "en sombra LinkedIn no recibe nada:");
    igual((await sql`select estado from crm.linkedin_borradores where id = ${sombra}`)[0].estado, "por_copiar");
    await sql`select privado.cambiar_modo(${c.slug}, 'linkedin', 'activo')`;
    const sinPrueba = await listo("activo", ""), conPrueba = await listo("activo", ruta);
    sinError(await correr({ agente: "linkedin", cuenta: c.id, paso: "ejecutar" }));
    sinError(await correr({ agente: "linkedin", cuenta: c.id, paso: "turno" }));
    sinError(await correr({ agente: "linkedin", cuenta: c.id, paso: "turno" }));      // segunda vuelta: no repite
    const li = espia.llamadas.filter((l) => l.url.includes("linkedin"));
    igual(li.map((l) => `${l.metodo} ${new URL(l.url).pathname}`), ["POST /rest/images", "PUT /x", "POST /rest/posts"], "solo publicar, una vez:");
    assert(li.every((l) => l.metodo !== "GET"), "no hay lecturas de LinkedIn");
    assert(JSON.parse(li[2].cuerpo!).author === "urn:li:person:abc123", "perfil personal");
    igual((await sql`select estado from crm.linkedin_borradores where id in (${sinPrueba}, ${conPrueba}) order by estado`).map((x) => x.estado), ["por_copiar", "publicado"]);
    // Lista de contactos cargada a mano (tope 50) y recordatorio del día.
    const alta = (fila: unknown) => como(c.usuario, async (s) => (await s`select public.crm_linkedin_contacto(${c.id}, ${s.json(fila as never)}) as r`)[0].r);
    igual((await alta({ nombre: "Ana Ruiz", enlace: "https://www.linkedin.com/in/ana" })).ok, true);
    igual(await alta({ nombre: "Malo", enlace: "https://otro.sitio/x" }), { ok: false, error: "enlace_invalido" });
    await sql`insert into crm.contactos (cuenta_id, nombre, origen) select ${c.id}, 'Contacto ' || g, 'linkedin' from generate_series(1, 49) g`;
    igual(await alta({ nombre: "El 51" }), { ok: false, error: "lista_llena" });
    await sql`update crm.config_agentes set horarios = horarios || '{"recordar": "00:00"}' where cuenta_id = ${c.id} and agente = 'linkedin'`;
    sinError(await correr({ agente: "linkedin", cuenta: c.id, paso: "turno" }));
    const dia = new Date(Date.now() - 7 * 3600000).getUTCDay();
    const r = await sql`select jsonb_array_length(contactos) as n from crm.linkedin_recordatorios where cuenta_id = ${c.id}`;
    igual(r.map((x) => x.n), dia === 0 || dia === 6 ? [] : [5], "cinco contactos en día hábil:");
    const vista = await como(c.usuario, async (s) => (await s`select public.crm_linkedin(${c.id}) as r`)[0].r);
    igual([vista.por_copiar.length, vista.contactos.length], [2, 50]);
    igual(espia.llamadas.filter((l) => l.url.includes("linkedin")).length, 3, "el recordatorio no toca LinkedIn:");
  } finally { espia.soltar(); Deno.env.delete("LINKEDIN_TOKEN"); Deno.env.delete("LINKEDIN_PERSONA"); await sql`update crm.cuentas set principal = false where id = ${c.id}`; }
});
