// Auditoría del sitio público de un negocio: ocho preguntas, contestadas con reglas (sin modelo) sobre lo que el propio sitio publica.
// Respeta robots.txt, hace una sola petición por página y lee como máximo `maxPaginas`.
import type { Sitios } from "../../adaptadores/sitios.ts";

export interface Auditoria {
  tiene_sitio: boolean; carga_bien_celular: boolean | null; idiomas: string[]; boton_whatsapp: boolean | null; pago_en_linea: boolean | null;
  precios_o_catalogo: boolean | null; ultima_publicacion: string | null; correo_contacto: string | null;
  nombre: string | null; telefono: string | null; direccion: string | null; descripcion: string | null;
  paginas: string[]; notas: string[]; bloqueado_por_robots?: boolean;
}
const REDES = /(^|\.)(facebook|instagram|tiktok|linktr|wa|whatsapp|twitter|x|youtube|tripadvisor|google|yelp|linkedin)\.(com|ee|me|com\.mx)$/i;
export const esRedSocial = (url: string) => { try { return REDES.test(new URL(url).hostname.replace(/^www\./, "")); } catch { return true; } };
export const dominioDe = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, "").toLowerCase(); } catch { return null; } };

const sinMarcado = (html: string) => html.replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const atributo = (html: string, re: RegExp) => html.match(re)?.[1]?.trim() ?? null;
const meta = (html: string, nombre: string) =>
  atributo(html, new RegExp(`<meta[^>]+(?:property|name)=["']${nombre}["'][^>]*content=["']([^"']+)["']`, "i")) ??
  atributo(html, new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${nombre}["']`, "i"));

/** Reglas de robots.txt para nuestro agente (o para todos). Gana la regla más larga; Allow gana el empate. */
export function robots(txt: string, agente = "swellslabradar") {
  const grupos: Record<string, { tipo: "allow" | "disallow"; ruta: string }[]> = {};
  let actuales: string[] = [], enReglas = false;
  for (const linea of txt.split(/\r?\n/)) {
    const m = linea.replace(/#.*/, "").match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i);
    if (!m) continue;
    const [, k, v] = m, clave = k.toLowerCase();
    if (clave === "user-agent") { if (enReglas) { actuales = []; enReglas = false; } actuales.push(v.toLowerCase()); grupos[v.toLowerCase()] ??= []; }
    else if (clave === "allow" || clave === "disallow") { enReglas = true; for (const a of actuales) grupos[a].push({ tipo: clave, ruta: v }); }
  }
  const reglas = grupos[agente] ?? grupos["*"] ?? [];
  const coincide = (ruta: string, patron: string) => new RegExp("^" + patron.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$")).test(ruta);
  return (ruta: string): boolean => {
    let mejor: { tipo: string; ruta: string } | null = null;
    for (const r of reglas) {
      if (!r.ruta || !coincide(ruta, r.ruta)) continue;
      if (!mejor || r.ruta.length > mejor.ruta.length || (r.ruta.length === mejor.ruta.length && r.tipo === "allow")) mejor = r;
    }
    return !mejor || mejor.tipo === "allow";
  };
}

const INTERES: [RegExp, number][] = [[/contact/i, 5], [/precio|tarifa|menu|men%C3%BA|menú|catalog|cat%C3%A1logo|tienda|shop|product|servicio|reserv/i, 4], [/blog|noticia|novedad/i, 3], [/nosotros|about|quienes/i, 2]];
function ligasInternas(html: string, base: string): string[] {
  const origen = new URL(base), vistas = new Map<string, number>();
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let u: URL;
    try { u = new URL(m[1], base); } catch { continue; }
    if (u.hostname !== origen.hostname || !/^https?:$/.test(u.protocol) || /\.(pdf|jpe?g|png|gif|webp|zip|mp4|docx?)$/i.test(u.pathname)) continue;
    u.hash = ""; u.search = "";
    if (u.pathname === origen.pathname) continue;
    const texto = u.pathname + " " + sinMarcado(m[2]);
    const peso = INTERES.find(([re]) => re.test(texto))?.[1] ?? 0;
    if (peso) vistas.set(u.href, Math.max(vistas.get(u.href) ?? 0, peso));
  }
  return [...vistas].sort((a, b) => b[1] - a[1]).map(([u]) => u);
}

const CORREO = /[a-z0-9][a-z0-9._%+-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;
const CORREO_NO = /no-?reply|noreply|ejemplo@|example\.|sentry|wixpress|godaddy|@2x|\.(png|jpe?g|gif|webp|svg)$|u003e|@sentry|tucorreo|correo@correo|nombre@/i;
function correos(html: string, dominio: string | null): string[] {
  const directos = [...html.matchAll(/href=["']mailto:([^"'?]+)/gi)].map((m) => decodeURIComponent(m[1]));
  const visibles = sinMarcado(html).match(CORREO) ?? [];
  const todos = [...directos, ...visibles].map((c) => c.toLowerCase().replace(/\.$/, "")).filter((c) => !CORREO_NO.test(c));
  // Primero los del dominio propio; después el resto, en el orden en que el sitio los publica.
  return [...new Set([...todos.filter((c) => dominio && c.endsWith("@" + dominio)), ...todos])];
}
function fechas(html: string): string[] {
  const f: string[] = [];
  for (const re of [/<time[^>]+datetime=["'](\d{4}-\d{2}-\d{2})/gi, /(?:published_time|modified_time|updated_time)["'][^>]*content=["'](\d{4}-\d{2}-\d{2})/gi,
    /"date(?:Published|Modified)"\s*:\s*"(\d{4}-\d{2}-\d{2})/gi]) for (const m of html.matchAll(re)) f.push(m[1]);
  const hoy = new Date().toISOString().slice(0, 10);
  return f.filter((d) => d <= hoy && d >= "2005-01-01");
}
function deJsonLd(html: string): { nombre?: string; direccion?: string } {
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const nodos = [JSON.parse(m[1])].flat().flatMap((n) => n?.["@graph"] ?? n);
      for (const n of nodos) {
        const d = n?.address;
        if (n?.name && d) return { nombre: String(n.name), direccion: typeof d === "string" ? d : [d.streetAddress, d.addressLocality].filter(Boolean).join(", ") };
      }
    } catch { /* JSON-LD mal formado: se ignora */ }
  }
  return {};
}

const vacia = (tiene: boolean, nota: string): Auditoria => ({ tiene_sitio: tiene, carga_bien_celular: null, idiomas: [], boton_whatsapp: null, pago_en_linea: null,
  precios_o_catalogo: null, ultima_publicacion: null, correo_contacto: null, nombre: null, telefono: null, direccion: null, descripcion: null, paginas: [], notas: [nota] });

export async function auditar(sitio: string | null, s: Sitios, maxPaginas = 5): Promise<Auditoria> {
  if (!sitio) return vacia(false, "Google no tiene liga de sitio para este lugar.");
  if (esRedSocial(sitio)) return vacia(false, "Su única liga es una red social: no cuenta como sitio propio y no se lee.");
  let inicio: URL;
  try { inicio = new URL(sitio); } catch { return vacia(false, "La liga del sitio no es válida."); }
  const rob = await s.traer(new URL("/robots.txt", inicio).href);
  const permite = robots(rob && rob.estado === 200 ? rob.html : "");
  if (!permite(inicio.pathname || "/")) return { ...vacia(true, "Su robots.txt pide no leer el sitio. Se respeta."), bloqueado_por_robots: true };

  const portada = await s.traer(inicio.href);
  if (!portada || portada.estado >= 400 || !portada.html) return vacia(false, `El sitio no respondió${portada ? ` (${portada.estado})` : ""}.`);
  const paginas = [portada];
  for (const liga of ligasInternas(portada.html, portada.url)) {
    if (paginas.length >= Math.max(1, Math.min(5, maxPaginas))) break;
    if (!permite(new URL(liga).pathname)) continue;
    const p = await s.traer(liga);
    if (p && p.estado < 400 && p.html) paginas.push(p);
  }
  const todo = paginas.map((p) => p.html).join("\n"), textoVisible = sinMarcado(todo), dominio = dominioDe(portada.url);
  const idiomas = new Set<string>();
  const lang = atributo(portada.html, /<html[^>]+lang=["']([a-z]{2})/i); if (lang) idiomas.add(lang.toLowerCase());
  for (const m of todo.matchAll(/hreflang=["']([a-z]{2})/gi)) idiomas.add(m[1].toLowerCase());
  if (/href=["'][^"']*\/en(\/|["'])|>\s*english\s*</i.test(todo)) idiomas.add("en");
  if (!idiomas.size) idiomas.add("es");
  const ld = deJsonLd(todo), ff = fechas(todo).sort();
  const titulo = atributo(portada.html, /<title[^>]*>([^<]+)<\/title>/i);
  return {
    tiene_sitio: true,
    carga_bien_celular: /<meta[^>]+name=["']viewport["']/i.test(portada.html) && portada.ms < 4000,
    idiomas: [...idiomas].sort(),
    boton_whatsapp: /wa\.me\/|api\.whatsapp\.com\/send|whatsapp:\/\/send/i.test(todo),
    pago_en_linea: /stripe\.com|paypal\.com|mercadopago|conekta|openpay|clip\.mx|checkout|add[-_ ]to[-_ ]cart|carrito|woocommerce|shopify|pagar en l[ií]nea/i.test(todo),
    precios_o_catalogo: /\$\s?\d{2,}|\bMXN\b|\d+\s?pesos/i.test(textoVisible) || /cat[aá]logo|lista de precios|tarifas/i.test(textoVisible),
    ultima_publicacion: ff.at(-1) ?? null,
    correo_contacto: correos(todo, dominio)[0] ?? null,
    nombre: (meta(portada.html, "og:site_name") ?? ld.nombre ?? titulo?.split(/\s[|–—-]\s/)[0] ?? null)?.slice(0, 120) ?? null,
    telefono: atributo(todo, /href=["']tel:([+\d\s().-]{7,20})["']/i),
    direccion: ld.direccion ?? null,
    descripcion: (meta(portada.html, "description") ?? textoVisible.slice(0, 300)) || null,
    paginas: paginas.map((p) => p.url),
    notas: [`Se leyeron ${paginas.length} página${paginas.length > 1 ? "s" : ""}. La portada tardó ${(portada.ms / 1000).toFixed(1)} s.`],
  };
}

export interface Criterio { grupo: string; senal: string; puntos: number; descripcion: string }
/** Señales que salen de la auditoría. El puntaje es la suma de los criterios activos cuya señal se cumple, entre 0 y 100. */
export function senales(a: Auditoria, encaje: "alto" | "medio" | "bajo"): string[] {
  const s: string[] = [];
  const meses = a.ultima_publicacion ? (Date.now() - new Date(a.ultima_publicacion).getTime()) / (30 * 86400000) : null;
  if (encaje === "alto") s.push("encaje_alto"); else if (encaje === "medio") s.push("encaje_medio");
  if (!a.tiene_sitio) s.push("sin_sitio");
  else if (!a.bloqueado_por_robots) {
    s.push("sitio_en_linea");
    if (a.carga_bien_celular === false) s.push("no_carga_bien_celular");
    if (a.boton_whatsapp === false) s.push("sin_whatsapp");
    if (a.pago_en_linea === false) s.push("sin_pago_en_linea"); else if (a.pago_en_linea) s.push("pago_en_linea");
    if (a.precios_o_catalogo === false) s.push("sin_precios"); else if (a.precios_o_catalogo) s.push("precios_o_catalogo");
    if (a.idiomas.length <= 1) s.push("un_solo_idioma");
    if (meses === null || meses > 6) s.push("publicacion_vieja"); else if (meses <= 3) s.push("publicacion_reciente");
  }
  if (a.correo_contacto) s.push("correo_publico");
  if (a.telefono || a.boton_whatsapp) s.push("telefono_o_whatsapp");
  return s;
}
export function puntuar(se: string[], criterios: Criterio[]) {
  const desglose = criterios.filter((c) => se.includes(c.senal)).map((c) => ({ grupo: c.grupo, senal: c.senal, puntos: c.puntos, descripcion: c.descripcion }));
  return { puntaje: Math.max(0, Math.min(100, desglose.reduce((t, d) => t + d.puntos, 0))), desglose };
}

const siNo = (v: boolean | null) => v === null ? "No se pudo saber" : v ? "Sí" : "No";
/** Las ocho respuestas, en palabras. */
export function respuestas(a: Auditoria): [string, string][] {
  return [
    ["¿Tiene sitio propio?", a.tiene_sitio ? "Sí" : "No"],
    ["¿Carga bien en celular?", siNo(a.carga_bien_celular)],
    ["Idiomas", a.idiomas.length ? a.idiomas.join(", ") : "No se pudo saber"],
    ["¿Botón de WhatsApp?", siNo(a.boton_whatsapp)],
    ["¿Pago en línea?", siNo(a.pago_en_linea)],
    ["¿Precios o catálogo?", siNo(a.precios_o_catalogo)],
    ["Última publicación visible", a.ultima_publicacion ?? "No hay fecha visible"],
    ["Correo de contacto publicado", a.correo_contacto ?? "No publica"],
  ];
}
/** Hallazgos posibles, en lenguaje llano y sin cifras. Primero los huecos; después lo que ya hace bien. */
export function hallazgosPosibles(a: Auditoria): string[] {
  if (!a.tiene_sitio) return ["No encontramos un sitio propio del negocio.", "Quien te busca en su celular solo llega a redes sociales o a un mapa.", "Sin sitio, nadie puede ver tus precios ni escribirte fuera de horario."];
  if (a.bloqueado_por_robots) return ["Tu sitio pide a los buscadores que no lo lean, así que es difícil encontrarte.", "No pudimos revisar más porque respetamos esa indicación.", "Vale la pena confirmar si esa configuración es a propósito."];
  const h: string[] = [];
  if (a.carga_bien_celular === false) h.push("Tu sitio no está pensado para celular o tarda en abrir.");
  if (a.boton_whatsapp === false) h.push("No hay un botón para escribirte por WhatsApp desde el sitio.");
  if (a.precios_o_catalogo === false) h.push("No se ven precios ni un catálogo: quien llega tiene que preguntar todo.");
  if (a.pago_en_linea === false) h.push("No se puede apartar ni pagar en línea.");
  if (a.idiomas.length <= 1) h.push("El sitio está en un solo idioma.");
  if (!a.ultima_publicacion) h.push("No hay una fecha visible de la última actualización."); else if (senales(a, "bajo").includes("publicacion_vieja")) h.push("Lo último publicado con fecha ya tiene tiempo.");
  if (!a.correo_contacto) h.push("El sitio no publica un correo de contacto.");
  if (a.precios_o_catalogo) h.push("Ya muestras precios o catálogo: eso ayuda a decidir rápido.");
  if (a.boton_whatsapp) h.push("Ya tienes botón de WhatsApp: falta que alguien conteste a toda hora.");
  if (a.carga_bien_celular) h.push("El sitio abre bien en celular.");
  return h;
}
