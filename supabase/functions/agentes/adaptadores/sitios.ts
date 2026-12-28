// Lectura del sitio público de un negocio. Una petición por página, con identificación clara y sin entrar a redes internas.
import { adaptador, type Ctx } from "../_shared/contexto.ts";

export interface Respuesta { estado: number; html: string; ms: number; url: string }
export interface Sitios { simulado?: boolean; traer(url: string): Promise<Respuesta | null> }
export const AGENTE_USUARIO = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Mobile SwellsLabRadar/1.0 (+https://swells.mx)";
const LIMITE = 600_000;

/** Solo sitios públicos por http(s): nada de direcciones internas ni puertos raros. */
export function permitida(url: string): boolean {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol) || (u.port && !["80", "443"].includes(u.port)) || u.username) return false;
    const h = u.hostname.toLowerCase();
    if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || !h.includes(".")) return false;
    if (/^\[|^\d+\.\d+\.\d+\.\d+$/.test(h)) return false;   // sin IP literal
    return true;
  } catch { return false; }
}

const pagina = (cuerpo: string, extra = "") => `<!doctype html><html lang="es"><head><meta charset="utf-8">${extra}</head><body>${cuerpo}</body></html>`;
const VIEWPORT = `<meta name="viewport" content="width=device-width, initial-scale=1">`;
const reciente = new Date(Date.now() - 20 * 86400000).toISOString().slice(0, 10);
/** Sitios de ejemplo para las corridas simuladas. */
export const SITIOS_SIMULADOS: Record<string, string> = {
  "https://mariscoselfaro.ejemplo.test/robots.txt": "User-agent: *\nDisallow: /admin\n",
  "https://mariscoselfaro.ejemplo.test/": pagina(`<h1>Mariscos El Faro</h1><p>Mariscos frescos frente al malecón de Mazatlán.</p>
    <a href="/menu">Menú</a> <a href="/contacto">Contacto</a> <a href="/admin/entrar">Admin</a>
    <a href="https://wa.me/526690000001">Escríbenos por WhatsApp</a>`, `${VIEWPORT}<title>Mariscos El Faro | Mazatlán</title><meta property="og:site_name" content="Mariscos El Faro">`),
  "https://mariscoselfaro.ejemplo.test/menu": pagina(`<h1>Menú</h1><p>Aguachile $180</p><p>Pescado zarandeado $320</p><time datetime="${reciente}">Actualizado</time>`, VIEWPORT),
  "https://mariscoselfaro.ejemplo.test/contacto": pagina(`<h1>Contacto</h1><a href="mailto:hola@mariscoselfaro.ejemplo.test">hola@mariscoselfaro.ejemplo.test</a>
    <a href="tel:+526690000001">669 000 0001</a><script type="application/ld+json">{"@type":"Restaurant","name":"Mariscos El Faro","address":{"streetAddress":"Paseo Claussen 100","addressLocality":"Mazatlán"}}</script>`, VIEWPORT),
  "https://hotelolasaltas.ejemplo.test/": pagina(`<h1>Hotel Olas Altas</h1><p>Hotel familiar en el centro histórico.</p><a href="/en/">English</a> <a href="/contacto.html">Contacto</a>
    <p>Reservaciones: reservas@hotelolasaltas.ejemplo.test</p><meta property="article:modified_time" content="2021-03-02T10:00:00Z">`, `<title>Hotel Olas Altas - Mazatlán</title><link rel="alternate" hreflang="en" href="/en/">`),
  "https://hotelolasaltas.ejemplo.test/contacto.html": pagina(`<h1>Contacto</h1><p>Olas Altas 11, Centro, Mazatlán</p><a href="mailto:reservas@hotelolasaltas.ejemplo.test">Escríbenos</a>`),
  "https://tourspacifico.ejemplo.test/": pagina(`<h1>Tours Pacífico</h1><p>Paseos en lancha. Desde $650 por persona.</p><a href="https://wa.me/526690000003">WhatsApp</a>
    <a href="/reservar">Reservar y pagar en línea</a><form action="https://www.paypal.com/checkout"></form><a href="mailto:contacto@tourspacifico.ejemplo.test">Correo</a>
    <time datetime="${reciente}">Nueva salida</time><a href="/en">English</a>`, `${VIEWPORT}<title>Tours Pacífico</title>`),
  "https://clinicadental.ejemplo.test/robots.txt": "User-agent: *\nDisallow: /\n",
  "https://clinicadental.ejemplo.test/": pagina(`<h1>Clínica Dental</h1><a href="mailto:citas@clinicadental.ejemplo.test">citas</a>`, VIEWPORT),
};

export const sitios = (ctx: Ctx): Sitios => adaptador<Sitios>(ctx, "sitios", () => ({
  async traer(url) {
    if (!permitida(url)) return null;
    const inicio = Date.now(), corte = AbortSignal.timeout(12_000);
    try {
      const r = await fetch(url, { headers: { "user-agent": AGENTE_USUARIO, accept: "text/html,text/plain;q=0.9", "accept-language": "es-MX,es;q=0.9" }, redirect: "follow", signal: corte });
      if (!permitida(r.url)) { await r.body?.cancel(); return null; }
      const tipo = r.headers.get("content-type") ?? "";
      if (!/text\/|html|xml/.test(tipo)) { await r.body?.cancel(); return { estado: r.status, html: "", ms: Date.now() - inicio, url: r.url }; }
      const lector = r.body?.getReader(), partes: Uint8Array[] = [];
      let total = 0;
      while (lector && total < LIMITE) { const { done, value } = await lector.read(); if (done) break; partes.push(value); total += value.length; }
      await lector?.cancel().catch(() => {});
      const todo = new Uint8Array(total); let o = 0;
      for (const p of partes) { todo.set(p.subarray(0, Math.min(p.length, total - o)), o); o += p.length; }
      return { estado: r.status, html: new TextDecoder("utf-8", { fatal: false }).decode(todo), ms: Date.now() - inicio, url: r.url };
    } catch { return null; }
  },
}), () => ({
  simulado: true,
  traer(url) {
    const html = SITIOS_SIMULADOS[url];
    return Promise.resolve(html === undefined ? { estado: 404, html: "", ms: 80, url } : { estado: 200, html, ms: url.includes("hotelolasaltas") ? 5200 : 700, url });
  },
}));
