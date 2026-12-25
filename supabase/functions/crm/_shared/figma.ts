// figma-sync: lee la sección «Listo» de la página «Publicar», exporta todos los marcos a JPEG en UNA llamada
// y copia cada foto a Storage (las ligas de Figma caducan). Una llamada al archivo + una a imágenes por corrida.
import { accesoDe, avisar, sql } from "./bd.ts";
import { subir } from "./almacen.ts";
import { env, sha256 } from "./entorno.ts";
import type { Ficha } from "./guardas.ts";
import { hayIA, textoPieza } from "./ia.ts";

// deno-lint-ignore no-explicit-any
type J = any;
const API = () => env("FIGMA_URL", "https://api.figma.com").replace(/\/$/, "");
const MAX = 8 * 1024 * 1024; // límite de Instagram para una foto
const plano = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

/** «2027-01-15 · instagram · taller» → fecha, redes y tema. Si no se puede leer, dice por qué. */
export function leerNombre(nombre: string): { fecha: string | null; redes: string[]; tema: string | null; aviso: string | null } {
  const partes = nombre.split(/\s*[·•|]\s*|\s+-\s+/).map((p) => p.trim()).filter(Boolean);
  const mal = (aviso: string) => ({ fecha: null, redes: [], tema: null, aviso });
  if (partes.length < 3) return mal("El nombre debe ser «fecha · canal · tema», por ejemplo «2027-01-15 · instagram · taller».");
  let fecha: string | null = null;
  const iso = partes[0].match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/), mx = partes[0].match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (iso) fecha = `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  else if (mx) fecha = `${mx[3]}-${mx[2].padStart(2, "0")}-${mx[1].padStart(2, "0")}`;
  if (!fecha || Number.isNaN(Date.parse(fecha))) return mal(`No entendí la fecha «${partes[0]}». Usa AAAA-MM-DD.`);
  const c = plano(partes[1]);
  const redes = c === "ambos" || c === "ambas" || c === "todos" ? ["instagram", "facebook"]
    : [...new Set(c.split(/\s*(?:,|\+|\/|\by\b)\s*/).map((x) => x === "ig" || x === "insta" ? "instagram" : x === "fb" ? "facebook" : x))];
  if (!redes.length || redes.some((r) => r !== "instagram" && r !== "facebook")) return mal(`No entendí el canal «${partes[1]}». Usa instagram, facebook o ambos.`);
  return { fecha, redes, tema: partes.slice(2).join(" · "), aviso: null };
}

async function figma(ruta: string, token: string): Promise<J> {
  const r = await fetch(API() + ruta, { headers: { "X-Figma-Token": token }, signal: AbortSignal.timeout(60_000) });
  if (r.status === 429) throw new Error(`Figma pide esperar ${r.headers.get("retry-after") ?? "un rato"} segundos (límite de llamadas del plan)`);
  if (r.status === 403 || r.status === 401) throw new Error("Figma rechazó el token: revisa que no haya caducado y que tenga permiso de lectura del archivo");
  if (r.status === 404) throw new Error("Figma no encontró el archivo: revisa la liga");
  if (!r.ok) throw new Error(`Figma respondió ${r.status}`);
  return await r.json();
}

const b64 = (b: Uint8Array) => { let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };

export async function sincronizarCanal(canal: J): Promise<{ marcos: number; nuevas: number }> {
  const token = await accesoDe(canal.id);
  if (!token) throw new Error("Falta el token de Figma");
  const archivo = canal.id_externo, pagina = plano(canal.config?.pagina ?? "Publicar"), seccion = plano(canal.config?.seccion ?? "Listo");

  const doc = await figma(`/v1/files/${archivo}?depth=3`, token);
  const pag = (doc.document?.children ?? []).find((p: J) => plano(p.name) === pagina);
  if (!pag) throw new Error(`El archivo no tiene una página llamada «${canal.config?.pagina ?? "Publicar"}»`);
  const sec = (pag.children ?? []).find((s: J) => s.type === "SECTION" && plano(s.name) === seccion);
  if (!sec) throw new Error(`La página no tiene una sección llamada «${canal.config?.seccion ?? "Listo"}»`);
  const marcos: J[] = (sec.children ?? []).filter((m: J) => ["FRAME", "COMPONENT", "INSTANCE", "GROUP"].includes(m.type) && m.visible !== false);

  // Lo que salió de «Listo» y nunca se aprobó deja de proponerse.
  const vivos = marcos.map((m) => m.id);
  const fuera = await sql`update crm.piezas set estado = 'descartada', aviso = 'Ya no está en la sección Listo'
    where cuenta_id = ${canal.cuenta_id} and figma_archivo = ${archivo} and estado in ('nueva', 'por_aprobar')
      and not (figma_nodo = any(${vivos})) returning id`;
  if (fuera.length) await sql`update crm.aprobaciones set estado = 'vencida', motivo = 'el marco salió de Listo' where estado = 'pendiente' and pieza_id in ${sql(fuera.map((f) => f.id))}`;
  if (!marcos.length) return { marcos: 0, nuevas: 0 };

  // Una sola llamada para todos los marcos.
  const exp = await figma(`/v1/images/${archivo}?ids=${encodeURIComponent(vivos.join(","))}&format=jpg&scale=${canal.config?.escala ?? 2}`, token);
  if (exp.err) throw new Error("Figma no pudo exportar: " + exp.err);

  const fichas = (await sql`select clave, nombre, descripcion, segura, hechos, precios, palabras, liga from crm.fichas where cuenta_id = ${canal.cuenta_id} and activa`) as unknown as Ficha[];
  const [{ nombre: negocio }] = await sql`select nombre from crm.cuentas where id = ${canal.cuenta_id}`;
  let nuevas = 0;
  for (const m of marcos) {
    const n = leerNombre(m.name);
    const [previa] = await sql`select id, huella, estado, texto from crm.piezas where cuenta_id = ${canal.cuenta_id} and figma_archivo = ${archivo} and figma_nodo = ${m.id}`;
    if (previa?.estado === "publicada") continue; // lo publicado no se toca
    let aviso = n.aviso, ruta: string | null = null, huella: string | null = null, bytes: Uint8Array | null = null;
    const liga = exp.images?.[m.id];
    if (!liga) aviso = aviso ?? "Figma no pudo exportar este marco";
    else {
      const r = await fetch(liga, { signal: AbortSignal.timeout(60_000) });
      if (!r.ok) aviso = aviso ?? `No se pudo bajar la imagen (${r.status})`;
      else {
        bytes = new Uint8Array(await r.arrayBuffer());
        if (bytes.length > MAX) { aviso = aviso ?? "La imagen pesa más de 8 MB: reduce el tamaño del marco"; bytes = null; }
        else {
          huella = await sha256(bytes);
          ruta = `${canal.cuenta_id}/${archivo}/${m.id.replace(/[^A-Za-z0-9]/g, "-")}.jpg`;
          if (huella !== previa?.huella) await subir("piezas", ruta, bytes, "image/jpeg");
        }
      }
    }
    const cambio = !previa || previa.huella !== huella || previa.estado === "descartada" || previa.estado === "error";
    const lista = !aviso && ruta;
    const [p] = await sql`
      insert into crm.piezas (cuenta_id, figma_archivo, figma_nodo, nombre, fecha, redes, tema, ruta, huella, estado, aviso)
      values (${canal.cuenta_id}, ${archivo}, ${m.id}, ${m.name}, ${n.fecha}, ${n.redes}, ${n.tema}, ${ruta}, ${huella}, ${lista ? "por_aprobar" : "nueva"}, ${aviso})
      on conflict (cuenta_id, figma_archivo, figma_nodo) do update set
        nombre = excluded.nombre, fecha = excluded.fecha, redes = excluded.redes, tema = excluded.tema, aviso = excluded.aviso,
        ruta = coalesce(excluded.ruta, crm.piezas.ruta), huella = coalesce(excluded.huella, crm.piezas.huella), sincronizada_en = now(),
        estado = case when ${!lista} then 'nueva' when ${cambio} then 'por_aprobar' else crm.piezas.estado end
      returning id, estado, texto_propuesto`;
    if (!lista) { await sql`update crm.aprobaciones set estado = 'vencida', motivo = ${aviso} where pieza_id = ${p.id} and estado = 'pendiente'`; continue; }
    if (!cambio && p.estado !== "por_aprobar") continue;
    if (cambio && previa) { // el diseño cambió: lo programado ya no vale y se pide aprobación otra vez
      await sql`delete from crm.publicaciones where pieza_id = ${p.id} and estado in ('programada', 'error')`;
      await sql`update crm.piezas set texto = null where id = ${p.id}`;
    }
    if ((cambio || !p.texto_propuesto) && hayIA()) {
      try {
        const texto = await textoPieza(negocio, { nombre: m.name, tema: n.tema, redes: n.redes, fecha: n.fecha }, bytes ? { base64: b64(bytes) } : null, fichas);
        await sql`update crm.piezas set texto_propuesto = ${texto} where id = ${p.id}`;
      } catch (e) { console.error("texto de pieza", p.id, e); }
    }
    const hay = await sql`select 1 from crm.aprobaciones where pieza_id = ${p.id} and estado = 'pendiente'`;
    if (!hay.length) {
      await sql`insert into crm.aprobaciones (cuenta_id, tipo, pieza_id, resumen, motivo)
                values (${canal.cuenta_id}, 'publicacion', ${p.id}, ${"Publicar: " + (n.tema ?? m.name)}, ${previa && cambio ? "el diseño cambió en Figma" : null})`;
      await avisar(canal.cuenta_id, "aprobacion_pendiente", "Pieza lista para aprobar", n.tema ?? m.name, "/studio/crm/publicar");
      nuevas++;
    }
  }
  return { marcos: marcos.length, nuevas };
}

export async function sincronizar(cuenta?: string) {
  const canales = await sql`select id, cuenta_id, id_externo, config from crm.canales
                            where tipo = 'figma' and estado in ('activo', 'error') and secreto_id is not null
                              and (${cuenta ?? null}::uuid is null or cuenta_id = ${cuenta ?? null}::uuid)`;
  const salida = [];
  for (const c of canales) {
    try {
      const r = await sincronizarCanal(c);
      await sql`update crm.canales set estado = 'activo', ultimo_error = null, config = config || ${sql.json({ ultima_sincronizacion: new Date().toISOString(), marcos: r.marcos })} where id = ${c.id}`;
      salida.push({ canal: c.id, ...r });
    } catch (e) {
      const msg = String((e as Error).message).slice(0, 300);
      const [antes] = await sql`select ultimo_error from crm.canales where id = ${c.id}`;
      await sql`update crm.canales set estado = 'error', ultimo_error = ${msg} where id = ${c.id}`;
      if (antes?.ultimo_error !== msg) await avisar(c.cuenta_id, "canal_error", "Figma no se pudo sincronizar", msg, "/studio/crm/conexiones");
      salida.push({ canal: c.id, error: msg });
    }
  }
  return salida;
}
