// Pruebas del sistema completo: todos los agentes en simulado, aislamiento entre cuentas y cero escrituras en sombra.
import { assert, como, correr, cuentaNueva, enCola, espiarFetch, igual, prueba, simular, sinError, sql } from "./ayuda.ts";

const AGENTES = ["radar", "correo", "noticias", "diseno", "linkedin", "anuncios", "jefe", "whatsapp", "voz"];

prueba("general: todos los agentes nacen en sombra; la corrida simulada de cada uno termina sin error y deja filas en la cola, sin ninguna credencial", async () => {
  const c = await cuentaNueva("general");
  igual((await sql`select agente, modo from crm.config_agentes where cuenta_id = ${c.id} order by agente`).map((a) => `${a.agente}:${a.modo}`), [...AGENTES].sort().map((a) => a + ":sombra"));
  const espia = espiarFetch();
  try {
    for (const a of AGENTES) sinError(await simular(a, c));
    // El correo y el diseño trabajan sobre lo aprobado: se aprueba todo y se da otra vuelta.
    for (const f of await sql`select id from crm.aprobaciones where cuenta_id = ${c.id} and estado = 'pendiente'`)
      await como(c.usuario, async (s) => await s`select public.crm_cola_decidir(${f.id}, 'aprobar', null)`);
    for (const a of AGENTES) sinError(await simular(a, c, { paso: "ejecutar" }));
    for (const a of ["correo", "diseno", "linkedin"]) sinError(await simular(a, c, a === "linkedin" ? { paso: "turno" } : {}));
    igual(espia.llamadas, [], "en simulado no sale ni una llamada a internet:");
  } finally { espia.soltar(); }
  const porAgente = await sql`select agente, count(*)::int as n from crm.aprobaciones where cuenta_id = ${c.id} group by 1`;
  for (const a of ["radar", "noticias", "diseno", "linkedin", "anuncios"]) assert(porAgente.some((f) => f.agente === a && f.n > 0), `${a} dejó filas en la cola`);
  assert((await sql`select count(*)::int as n from crm.correos where cuenta_id = ${c.id}`)[0].n > 0, "el correo trabajó sobre lo aprobado");
  igual((await sql`select distinct modo from crm.aprobaciones where cuenta_id = ${c.id}`).map((f) => f.modo), ["simulado"]);
  const corridas = await sql`select agente, count(*)::int as n, bool_and(fin is not null and resultado <> 'error') as bien from crm.agente_corridas where cuenta_id = ${c.id} group by 1`;
  assert(corridas.length === AGENTES.length && corridas.every((k) => k.bien), "cada corrida quedó registrada con inicio, fin y resultado");
});

prueba("general: RLS. Una segunda cuenta no ve nada de la primera, en ninguna tabla ni por las funciones del portal", async () => {
  const a = await cuentaNueva("rls-a"), b = await cuentaNueva("rls-b");
  for (const agente of AGENTES) sinError(await simular(agente, a));
  await sql`insert into crm.bitacora (cuenta_id, texto) values (${a.id}, 'Nota privada de la cuenta A')`;
  await sql`select privado.suprimir(${a.id}, 'correo', 'alguien@ejemplo.test', 'baja', 'prueba')`;
  const tablas = (await sql`select table_name as t from information_schema.columns where table_schema = 'crm' and column_name = 'cuenta_id'
                            and table_name in (select tablename from pg_tables where schemaname = 'crm') order by 1`).map((f) => f.t as string);
  assert(tablas.length >= 30, "se revisan todas las tablas con cuenta");
  let conDatos = 0;
  for (const t of tablas) {
    if ((await sql`select count(*)::int as n from crm.${sql(t)} where cuenta_id = ${a.id}`)[0].n > 0) conDatos++;
    // Sin permiso sobre la tabla también vale: lo que no puede pasar es que regrese filas.
    const ver = (condicion: "de_a" | "ajenas") => como(b.usuario, async (s) => (condicion === "de_a"
      ? await s`select count(*)::int as n from crm.${s(t)} where cuenta_id = ${a.id}` : await s`select count(*)::int as n from crm.${s(t)} where cuenta_id <> ${b.id}`)[0].n as number).catch(() => 0);
    igual(await ver("de_a"), 0, `crm.${t}: la cuenta B ve filas de la cuenta A.`);
    igual(await ver("ajenas"), 0, `crm.${t}: la cuenta B ve filas ajenas.`);
  }
  assert(conDatos >= 12, "la cuenta A sí tenía datos en muchas tablas: " + conDatos);
  assert(await como(a.usuario, async (s) => (await s`select count(*)::int as n from crm.aprobaciones where cuenta_id = ${a.id}`)[0].n) > 0, "A sí ve lo suyo");
  // Las funciones del portal tampoco entregan ni cambian nada ajeno.
  const [apr] = await enCola(a, "noticias");
  for (const [nombre, llamar] of Object.entries({
    crm_cola: (s: typeof sql) => s`select public.crm_cola(${a.id})`, crm_agentes: (s: typeof sql) => s`select public.crm_agentes(${a.id})`, crm_turno: (s: typeof sql) => s`select public.crm_turno(${a.id})`,
    crm_linkedin: (s: typeof sql) => s`select public.crm_linkedin(${a.id})`, crm_admin_lista: (s: typeof sql) => s`select public.crm_admin_lista(${a.id}, 'bitacora')`,
    crm_cola_decidir: (s: typeof sql) => s`select public.crm_cola_decidir(${apr.id}, 'aprobar', null)`, crm_agente_modo: (s: typeof sql) => s`select public.crm_agente_modo(${a.id}, 'correo', 'activo')`,
    crm_reloj: (s: typeof sql) => s`select public.crm_reloj(${a.id}, true)`, crm_limpiar_simulados: (s: typeof sql) => s`select public.crm_limpiar_simulados(${a.id})`,
  })) {
    let negado = false;
    try { const r = await como(b.usuario, async (s) => Object.values((await llamar(s as typeof sql))[0])[0] as { ok?: boolean } | unknown[] | null); negado = Array.isArray(r) ? r.length === 0 : r?.ok === false; } catch { negado = true; }   // vale: vacío, rechazo o error
    assert(negado, `${nombre} dejó pasar a la cuenta B`);
  }
  igual((await sql`select estado from crm.aprobaciones where id = ${apr.id}`)[0].estado, "pendiente");
  igual((await sql`select modo from crm.config_agentes where cuenta_id = ${a.id} and agente = 'correo'`)[0].modo, "sombra");
});

prueba("general: en sombra, con todas las credenciales puestas y todo aprobado, ningún adaptador real recibe una escritura", async () => {
  const c = await cuentaNueva("sombra");
  await sql`update crm.cuentas set principal = false where principal`; await sql`update crm.cuentas set principal = true where id = ${c.id}`;
  const secretos = { RESEND_API_KEY: "re_falsa", LINKEDIN_TOKEN: "falso", LINKEDIN_PERSONA: "abc", META_ADS_TOKEN: "falso", META_ADS_CUENTA: "act_123456", WHATSAPP_TOKEN: "falso", WHATSAPP_NUMERO_ID: "123",
    IMAGENES_PROVEEDOR: "openai", OPENAI_API_KEY: "falsa" };
  for (const [k, v] of Object.entries(secretos)) Deno.env.set(k, v);
  for (const red of ["instagram", "facebook"]) {
    const [s] = await sql`insert into vault.secrets (secret) values ('token-falso') returning id`;
    await sql`insert into crm.canales (cuenta_id, tipo, id_externo, nombre, estado, secreto_id) values (${c.id}, ${red}, ${`id-${red}-${c.id}`}, ${red}, 'activo', ${s.id})`;
  }
  await sql`update crm.config_agentes set horarios = horarios || '{"dias": [1,2,3,4,5,6,7], "desde": "00:00", "hasta": "23:59", "recordar": "00:00"}' where cuenta_id = ${c.id}`;
  await sql`insert into crm.bitacora (cuenta_id, tipo, texto, dato) values (${c.id}, 'visita', 'Visité dos negocios del centro.', '2 visitas')`;
  // Material listo para salir, creado en sombra: un correo, una pieza, una publicación de LinkedIn y una acción de anuncios.
  const fila = async (tipo: string, agente: string, contenido: Record<string, unknown>) => (await sql`insert into crm.aprobaciones (cuenta_id, tipo, agente, resumen, modo, contenido) values (${c.id}, ${tipo}, ${agente}, 'Lista', 'sombra', ${sql.json(contenido as never)}) returning id`)[0].id as string;
  const d = await fila("diseno", "diseno", {});
  await sql`insert into crm.diseno_piezas (cuenta_id, tipo, redes, titulo, plan, laminas, texto, estado, programada_para, aprobacion_id) values (${c.id}, 'noticia', '{instagram,facebook}', 'Pieza', '[]', ${[`${c.id}/codigo/x/1.jpg`]}, 'Texto', 'en_cola', now() - interval '1 minute', ${d})`;
  await sql`update crm.aprobaciones set contenido = ${sql.json({ pieza_id: (await sql`select id from crm.diseno_piezas where aprobacion_id = ${d}`)[0].id, editable: { texto: "Texto", fecha_hora: "" } })} where id = ${d}`;
  const [acc] = await sql`insert into crm.anuncios_acciones (cuenta_id, tipo, anuncio_id, monto_mxn, razon) values (${c.id}, 'pausar_anuncio', '9002', 10, 'prueba') returning id`;
  await sql`update crm.anuncios_acciones set aprobacion_id = ${await fila("anuncio", "anuncios", { accion_id: acc.id })} where id = ${acc.id}`;
  const espia = espiarFetch((url) => new Response(JSON.stringify(url.includes("/insights") ? { data: [] } : url.includes("graph.facebook.com") ? { currency: "MXN", data: [] } : url.includes("dns-query") ? { Answer: [] } : { data: [] })));
  try {
    for (let vuelta = 0; vuelta < 2; vuelta++) {
      for (const a of AGENTES) sinError(await correr({ agente: a, cuenta: c.id }));
      for (const f of await sql`select id from crm.aprobaciones where cuenta_id = ${c.id} and estado = 'pendiente'`)
        await como(c.usuario, async (s) => await s`select public.crm_cola_decidir(${f.id}, 'aprobar', null)`);
      for (const a of AGENTES) sinError(await correr({ agente: a, cuenta: c.id, paso: "ejecutar" }));
      for (const a of ["correo", "diseno", "linkedin"]) sinError(await correr({ agente: a, cuenta: c.id, ...(a === "linkedin" ? { paso: "turno" } : {}) }));
    }
    assert((await sql`select count(*)::int as n from crm.aprobaciones where cuenta_id = ${c.id} and estado = 'aprobada'`)[0].n >= 4, "sí había cosas aprobadas");
    assert(espia.llamadas.some((l) => l.metodo === "GET"), "los adaptadores reales sí se usaron para leer");
    igual(espia.llamadas.filter((l) => l.metodo !== "GET").map((l) => l.url), [], "escrituras en sombra:");
    igual((await sql`select count(*)::int as n from crm.publicaciones where cuenta_id = ${c.id}`)[0].n, 0);
  } finally {
    espia.soltar(); for (const k of Object.keys(secretos)) Deno.env.delete(k);
    await sql`update crm.cuentas set principal = false where id = ${c.id}`;
  }
});
