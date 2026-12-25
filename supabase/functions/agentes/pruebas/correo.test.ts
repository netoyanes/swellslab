import { assert, como, cuentaNueva, type Cuenta, decidir, enCola, espiarFetch, igual, prueba, simular, sinError, sql, correr } from "./ayuda.ts";
import { bandejaSimulada, dnsSimulado, firmaValida } from "../adaptadores/correo.ts";
import { enHorario, diasHabilesEntre, instante } from "../_shared/tiempo.ts";

/** Deja n correos aprobados y listos, como si vinieran de prospectos aprobados. */
async function aprobados(c: Cuenta, n: number, modo = "simulado") {
  for (let i = 0; i < n; i++) {
    const [a] = await sql`insert into crm.aprobaciones (cuenta_id, tipo, agente, resumen, vista_previa, modo, contenido)
      values (${c.id}, 'prospecto', 'radar', ${"Negocio " + i}, 'x', ${modo}, ${sql.json({ para: `negocio${i}@ejemplo${i}.test`, canal: "correo", editable: { asunto: "Una idea", correo: "Hola. Tengo una idea para tu negocio." } })}) returning id`;
    igual(await decidir(c, a.id), { ok: true });
  }
}
const estados = async (c: Cuenta) => Object.fromEntries((await sql`select estado, count(*)::int as n from crm.correos where cuenta_id = ${c.id} group by estado`).map((r) => [r.estado, r.n]));

prueba("correo: la corrida simulada termina sin error; el correo número 11 del día no sale", async () => {
  const c = await cuentaNueva("correo");
  await aprobados(c, 12);
  bandejaSimulada.length = 0;
  for (let i = 0; i < 4; i++) sinError(await simular("correo", c));
  igual(await estados(c), { ensayado: 10, por_enviar: 2 }, "tope diario de 10:");
  const [k] = await sql`select texto_final from crm.correos where cuenta_id = ${c.id} and estado = 'ensayado' limit 1`;
  assert(/responde BAJA/.test(k.texto_final) && /Aviso de privacidad: https:\/\//.test(k.texto_final) && /\/agentes\/baja\?t=[a-f0-9]{64}/.test(k.texto_final), "línea de BAJA, liga de baja y aviso de privacidad");
  // Aunque el código lo intente, la base no entrega el número 11.
  igual((await sql`select count(*)::int as n from privado.correo_tomar(${c.id}, true)`)[0].n, 0);
  // Al día siguiente sí salen.
  await sql`update crm.correos set tomado_en = tomado_en - interval '1 day' where cuenta_id = ${c.id}`;
  sinError(await simular("correo", c));
  igual(await estados(c), { ensayado: 12 });
});

prueba("correo: un contacto suprimido no llega a envío, ni aunque ya estuviera aprobado", async () => {
  const c = await cuentaNueva("correo");
  await aprobados(c, 2);
  await sql`select privado.suprimir(${c.id}, 'correo', 'negocio0@ejemplo0.test', 'pidió baja', 'prueba')`;
  sinError(await simular("correo", c));
  const k = await sql`select para, estado, motivo from crm.correos where cuenta_id = ${c.id} order by para`;
  igual(k.map((x) => x.estado), ["cancelado", "ensayado"]);
  // Y en la cola no se puede aprobar algo para un suprimido.
  const [a] = await sql`insert into crm.aprobaciones (cuenta_id, tipo, agente, resumen, modo, contenido) values (${c.id}, 'correo', 'correo', 'x', 'simulado', ${sql.json({ para: "Negocio0@ejemplo0.test", canal: "correo" })}) returning id`;
  igual(await decidir(c, a.id), { error: "suprimido" });
});

prueba("correo: una queja simulada pausa el envío y dispara la alarma; solo el dueño levanta la pausa", async () => {
  const c = await cuentaNueva("correo");
  await aprobados(c, 3);
  await sql`update crm.config_agentes set topes = topes || '{"por_corrida": 1}' where cuenta_id = ${c.id} and agente = 'correo'`;
  sinError(await simular("correo", c));
  const [k] = await sql`select id, para from crm.correos where cuenta_id = ${c.id} and estado = 'ensayado'`;
  sinError(await simular("correo", c, { paso: "evento", evento: { tipo: "queja", correo_id: k.id } }));
  igual((await sql`select alcance, motivo from crm.pausas where cuenta_id = ${c.id} and levantada_en is null`)[0], { alcance: "correo", motivo: "queja de spam" });
  const alarmas = (await sql`select tipo from crm.alarmas where cuenta_id = ${c.id} order by tipo`).map((a) => a.tipo);
  igual(alarmas, ["pausa_correo", "queja_spam"]);
  assert((await sql`select privado.suprimido(${c.id}, 'correo', ${k.para}) as s`)[0].s, "quien se queja queda suprimido");
  sinError(await simular("correo", c));
  igual((await estados(c)).por_enviar, 2, "en pausa no sale nada:");
  // Un miembro que no es dueño no puede levantarla.
  const [otro] = await sql`insert into auth.users (id, email) values (gen_random_uuid(), ${"equipo-" + c.slug + "@prueba.test"}) returning id`;
  await sql`insert into crm.cuenta_miembros (cuenta_id, user_id, rol) values (${c.id}, ${otro.id}, 'equipo')`;
  const [p] = await sql`select id from crm.pausas where cuenta_id = ${c.id}`;
  let fallo = false;
  try { await como(otro.id, (s) => s`select public.crm_levantar_pausa(${p.id})`); } catch { fallo = true; }
  assert(fallo, "solo el dueño");
  await como(c.usuario, (s) => s`select public.crm_levantar_pausa(${p.id})`);
  sinError(await simular("correo", c));
  igual((await estados(c)).por_enviar, 1, "ya sin pausa vuelve a salir:");
});

prueba("correo: rebotes arriba de 3% en 7 días y fallas de SPF/DKIM/DMARC pausan", async () => {
  const c = await cuentaNueva("correo");
  await aprobados(c, 5);
  sinError(await simular("correo", c));
  const [k] = await sql`select id from crm.correos where cuenta_id = ${c.id} limit 1`;
  sinError(await simular("correo", c, { paso: "evento", evento: { tipo: "rebote", correo_id: k.id } }));
  igual((await sql`select motivo from crm.pausas where cuenta_id = ${c.id} and levantada_en is null`)[0].motivo, "rebotes de 7 días arriba del tope");
  const d = await cuentaNueva("correo");
  await aprobados(d, 1);
  dnsSimulado.dmarc = false;
  try { sinError(await simular("correo", d)); } finally { dnsSimulado.dmarc = true; }
  assert((await sql`select motivo from crm.pausas where cuenta_id = ${d.id}`)[0].motivo.startsWith("falla DMARC"), "pausa por DMARC");
  igual(await estados(d), { por_enviar: 1 });
});

prueba("correo: un solo seguimiento a los 4 días hábiles, nunca un tercero; una respuesta lo cancela", async () => {
  const c = await cuentaNueva("correo");
  await aprobados(c, 2);
  sinError(await simular("correo", c));
  sinError(await simular("correo", c));
  igual((await enCola(c, "correo")).length, 0, "antes de tiempo no hay seguimiento:");
  await sql`update crm.correos set enviado_en = now() - interval '8 days', tomado_en = now() - interval '8 days' where cuenta_id = ${c.id}`;
  sinError(await simular("correo", c));
  const cola = await enCola(c, "correo");
  igual(cola.length, 2);
  sinError(await simular("correo", c));
  igual((await enCola(c, "correo")).length, 2, "no se repite:");
  // Aprobar uno: sale. Responder el otro: su seguimiento se vence.
  igual(await decidir(c, cola[0].id, "aprobar", { correo: "Hola otra vez. Sigo con la idea." }), { ok: true });
  const [otro] = await sql`select seguimiento_de from crm.correos where aprobacion_id = ${cola[1].id}`;
  sinError(await simular("correo", c, { paso: "evento", evento: { tipo: "respuesta", correo_id: otro.seguimiento_de, asunto: "Re: Una idea", texto: "Me interesa." } }));
  sinError(await simular("correo", c));
  const seg = await sql`select estado, cuerpo, id from crm.correos where cuenta_id = ${c.id} and tipo = 'seguimiento' order by estado`;
  igual(seg.map((s) => s.estado), ["cancelado", "ensayado"]);
  assert(seg[1].cuerpo.includes("Sigo con la idea"), "sale lo que la persona editó");
  igual((await enCola(c, "correo")).find((a) => a.id === cola[1].id)!.estado, "vencida");
  // Nunca un tercero: la base lo impide.
  let fallo = false;
  try { await sql`insert into crm.correos (cuenta_id, aprobacion_id, tipo, seguimiento_de, para, asunto, cuerpo, estado) values (${c.id}, ${cola[1].id}, 'seguimiento', ${seg[1].id}, 'a@b.test', 'x', 'x', 'borrador')`; } catch { fallo = true; }
  assert(fallo, "no existe un tercer correo");
  // «BAJA» como respuesta es baja.
  const [k] = await sql`select id, para from crm.correos where cuenta_id = ${c.id} and tipo = 'primero' and estado = 'ensayado' limit 1`;
  sinError(await simular("correo", c, { paso: "evento", evento: { tipo: "respuesta", correo_id: k.id, asunto: "Re: Una idea", texto: "BAJA" } }));
  assert((await sql`select privado.suprimido(${c.id}, 'correo', ${k.para}) as s`)[0].s);
});

prueba("correo: en sombra, con credenciales puestas, el proveedor no recibe ninguna escritura", async () => {
  const c = await cuentaNueva("correo");
  await sql`update crm.cuentas set principal = false where true`; await sql`update crm.cuentas set principal = true where id = ${c.id}`;
  await sql`update crm.config_agentes set topes = topes || '{"dominio_envio": "envios.ejemplo.test", "dominio_principal": "ejemplo.test", "remitente_nombre": "Neto", "aviso_privacidad_url": "https://ejemplo.test/privacidad"}',
            horarios = '{"dias": [1,2,3,4,5,6,7], "desde": "00:00", "hasta": "23:59"}' where cuenta_id = ${c.id} and agente = 'correo'`;
  await aprobados(c, 2, "sombra");
  Deno.env.set("RESEND_API_KEY", "re_falsa_para_pruebas");
  const espia = espiarFetch((url) => url.includes("/domains/") ? new Response(JSON.stringify({ records: [{ record: "SPF", status: "verified" }, { record: "DKIM", status: "verified" }] }))
    : url.includes("/domains") ? new Response(JSON.stringify({ data: [{ id: "d1", name: "envios.ejemplo.test", status: "verified" }] }))
    : url.includes("dns-query") ? new Response(JSON.stringify({ Answer: [{ data: '"v=DMARC1; p=none"' }] })) : null);
  try {
    sinError(await correr({ agente: "correo", cuenta: c.id }));   // corrida real, agente en sombra
    igual(await estados(c), { ensayado: 2 });
    igual(espia.llamadas.filter((l) => l.metodo !== "GET"), [], "ninguna escritura en sombra:");
    assert(espia.llamadas.length >= 2, "las lecturas sí usaron el adaptador real");
    // Ni forzándolo: en activo, una fila aprobada en sombra tampoco sale.
    await sql`select privado.cambiar_modo(${c.slug}, 'correo', 'activo')`;
    await aprobados(c, 1, "sombra");
    sinError(await correr({ agente: "correo", cuenta: c.id }));
    igual(espia.llamadas.filter((l) => l.metodo !== "GET"), [], "aprobado en sombra no sale ni en activo:");
    // Y la única combinación que sí escribe: activo + aprobado en activo.
    await aprobados(c, 1, "activo");
    sinError(await correr({ agente: "correo", cuenta: c.id }));
    igual(espia.llamadas.filter((l) => l.metodo !== "GET").map((l) => l.url), ["https://api.resend.com/emails"]);
  } finally { espia.soltar(); Deno.env.delete("RESEND_API_KEY"); await sql`update crm.cuentas set principal = false where id = ${c.id}`; await sql`update crm.cuentas set principal = true where slug = 'swells'`; }
});

prueba("correo: horario hábil de Mazatlán, días hábiles y firma del webhook", async () => {
  const h = { dias: [1, 2, 3, 4, 5], desde: "09:00", hasta: "18:00" };
  igual([enHorario(h, instante("2026-12-21", "09:00")), enHorario(h, instante("2026-12-21", "18:00")), enHorario(h, instante("2026-12-20", "12:00")), enHorario(h, new Date("2026-12-21T16:30:00Z"))], [true, false, false, true]);
  igual(diasHabilesEntre(instante("2026-12-17", "10:00"), instante("2026-12-23", "10:00")), 4, "jueves a miércoles:");
  const secreto = "whsec_" + btoa("secreto-de-prueba"), cuerpo = '{"type":"email.complained"}', ts = String(Math.floor(Date.now() / 1000));
  const llave = await crypto.subtle.importKey("raw", new TextEncoder().encode("secreto-de-prueba"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const firma = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", llave, new TextEncoder().encode(`msg_1.${ts}.${cuerpo}`)))));
  const cab = (f: string) => new Headers({ "svix-id": "msg_1", "svix-timestamp": ts, "svix-signature": `v1,${f}` });
  igual([await firmaValida(secreto, cab(firma), cuerpo), await firmaValida(secreto, cab(firma), cuerpo + " "), await firmaValida("", cab(firma), cuerpo)], [true, false, false]);
});
