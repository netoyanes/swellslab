// Plantillas de las láminas. Viven en código: cada una regresa un SVG de 1080 × 1350 armado con los tokens.
// Sin logotipos ni fotos de terceros; la única imagen posible es una ilustración generada (opcional).
import base from "./tokens.json" with { type: "json" };

export type Tokens = typeof base;
export const TOKENS: Tokens = base;
/** Mezcla los tokens leídos de Figma (o guardados por cuenta) sobre los de arranque. Solo se aceptan colores, tamaños y espacios válidos. */
export function conTokens(extra: Record<string, unknown> | null | undefined): Tokens {
  const t: Tokens = JSON.parse(JSON.stringify(base));
  const e = (extra ?? {}) as { color?: Record<string, string>; tamano?: Record<string, number>; espacio?: Record<string, number>; origen?: string };
  for (const [k, v] of Object.entries(e.color ?? {})) if (k in t.color && /^#[0-9a-f]{6}$/i.test(String(v))) (t.color as Record<string, string>)[k] = v;
  for (const [k, v] of Object.entries(e.tamano ?? {})) if (k in t.tipografia.tamano && Number(v) >= 12 && Number(v) <= 400) (t.tipografia.tamano as Record<string, number>)[k] = Number(v);
  for (const [k, v] of Object.entries(e.espacio ?? {})) if (k in t.espacio && Number(v) > 0 && Number(v) <= 300) (t.espacio as Record<string, number>)[k] = Number(v);
  if (e.origen) t.origen = e.origen;
  return t;
}

const x = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// Ancho medio de un carácter, como fracción del tamaño. Sirve para partir renglones sin medir la fuente.
const ANCHO: Record<string, number> = { "Instrument Serif": 0.43, "Geist": 0.53, "DM Mono": 0.6 };
export function partir(textoPlano: string, familia: string, tam: number, ancho: number): string[] {
  const max = Math.max(4, Math.floor(ancho / (tam * (ANCHO[familia] ?? 0.55)))), sal: string[] = [];
  for (const parrafo of textoPlano.split(/\n+/)) {
    let actual = "";
    for (const palabra of parrafo.trim().split(/\s+/)) {
      if (!actual) actual = palabra; else if ((actual + " " + palabra).length <= max) actual += " " + palabra; else { sal.push(actual); actual = palabra; }
    }
    if (actual) sal.push(actual);
  }
  return sal;
}
interface Bloque { svg: string; alto: number }
/** Un bloque de texto que se achica hasta caber en el número de renglones pedido. */
function bloque(t: Tokens, contenido: string, estilo: "titulo" | "texto" | "fuerte" | "etiqueta", tam: number, color: string, o: { x?: number; y: number; ancho?: number; maxRenglones?: number; versalitas?: boolean }): Bloque {
  const f = t.tipografia[estilo], margen = o.x ?? t.espacio.margen, ancho = o.ancho ?? t.lienzo.ancho - 2 * t.espacio.margen;
  const txt = o.versalitas ? contenido.toUpperCase() : contenido;
  let renglones = partir(txt, f.familia, tam, ancho);
  while (o.maxRenglones && renglones.length > o.maxRenglones && tam > 28) { tam = Math.round(tam * 0.92); renglones = partir(txt, f.familia, tam, ancho); }
  const inter = estilo === "titulo" ? t.espacio.interlinea : 1.32, paso = tam * inter;
  const svg = renglones.map((r, i) => `<text x="${margen}" y="${Math.round(o.y + tam * 0.82 + i * paso)}" font-family="${f.familia}" font-weight="${f.peso}" font-size="${tam}" fill="${color}"${o.versalitas ? ` letter-spacing="${(tam * 0.12).toFixed(1)}"` : ""}>${x(r)}</text>`).join("");
  return { svg, alto: Math.round(renglones.length * paso) };
}
const olas = (t: Tokens, color: string, y: number, opacidad = 0.5) => [0, 1, 2].map((i) =>
  `<path d="M -40 ${y + i * 46} C 180 ${y - 60 + i * 46}, 360 ${y + 60 + i * 46}, 560 ${y + i * 46} S 920 ${y - 60 + i * 46}, 1120 ${y + i * 46}" fill="none" stroke="${color}" stroke-width="3" opacity="${opacidad - i * 0.14}"/>`).join("");
function marco(t: Tokens, fondo: string, cuerpo: string, pie: { izq: string; der?: string; color: string }, imagen?: string | null) {
  const { ancho, alto } = t.lienzo, m = t.espacio.margen;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}">
<rect width="${ancho}" height="${alto}" fill="${fondo}"/>${imagen ? `<image href="${imagen}" x="0" y="0" width="${ancho}" height="${Math.round(alto * 0.52)}" preserveAspectRatio="xMidYMid slice"/>` : ""}
${cuerpo}
<text x="${m}" y="${alto - m + 8}" font-family="${t.tipografia.etiqueta.familia}" font-weight="${t.tipografia.etiqueta.peso}" font-size="${t.tipografia.tamano.etiqueta - 4}" fill="${pie.color}" letter-spacing="2">${x(pie.izq.toUpperCase())}</text>
${pie.der ? `<text x="${ancho - m}" y="${alto - m + 8}" text-anchor="end" font-family="${t.tipografia.etiqueta.familia}" font-weight="${t.tipografia.etiqueta.peso}" font-size="${t.tipografia.tamano.etiqueta - 4}" fill="${pie.color}" letter-spacing="2">${x(pie.der.toUpperCase())}</text>` : ""}
</svg>`;
}

export interface Lamina { plantilla: "portada" | "interior" | "cierre" | "oferta"; texto: string; etiqueta?: string; numero?: number; total?: number; fuente?: string; precio?: string | null; llamada?: string; codigo?: string; apoyo?: string; imagen?: string | null }
export function dibujar(l: Lamina, t: Tokens = TOKENS): string {
  const c = t.color, tam = t.tipografia.tamano, m = t.espacio.margen, alto = t.lienzo.alto;
  const cuenta = l.numero && l.total ? `${String(l.numero).padStart(2, "0")} / ${String(l.total).padStart(2, "0")}` : undefined;
  if (l.plantilla === "portada") {
    const y0 = l.imagen ? Math.round(alto * 0.56) : 330;
    const et = bloque(t, l.etiqueta ?? t.marca.nombre, "etiqueta", tam.etiqueta, c.coral, { y: l.imagen ? y0 : m + 10, versalitas: true });
    const ti = bloque(t, l.texto, "titulo", l.imagen ? Math.round(tam.portada * 0.72) : tam.portada, c.canvas, { y: y0 + (l.imagen ? 60 : 0), maxRenglones: l.imagen ? 4 : 6 });
    return marco(t, c.deep, `${l.imagen ? "" : olas(t, c.sea, alto - 330)}${et.svg}${ti.svg}`, { izq: t.marca.nombre, der: cuenta, color: c.foam }, l.imagen);
  }
  if (l.plantilla === "interior") {
    const num = `<text x="${m}" y="${m + 150}" font-family="${t.tipografia.titulo.familia}" font-size="210" fill="${c.coral}">${String((l.numero ?? 2) - 1)}</text>`;
    const ti = bloque(t, l.texto, "titulo", tam.idea, c.ink, { y: 420, maxRenglones: 7 });
    return marco(t, c.canvas, `${num}<rect x="${m}" y="350" width="120" height="4" fill="${c.ink}"/>${ti.svg}`, { izq: t.marca.nombre, der: cuenta, color: c.muted });
  }
  if (l.plantilla === "cierre") {
    const [principal, ...resto] = l.texto.split("\n");
    const fuente = l.fuente ?? resto.find((r) => /^fuente:/i.test(r))?.replace(/^fuente:\s*/i, "");
    const apoyo = l.apoyo ?? resto.filter((r) => !/^fuente:/i.test(r)).join(" ");
    const ti = bloque(t, principal, "titulo", tam.cierre, c.ink, { y: 250, maxRenglones: 6 });
    const ap = apoyo ? bloque(t, apoyo, "texto", tam.texto, c.deep, { y: 250 + ti.alto + t.espacio.separacion, maxRenglones: 6 }) : { svg: "", alto: 0 };
    const fu = fuente ? bloque(t, "Fuente: " + fuente, "etiqueta", tam.etiqueta, c.etiqueta, { y: alto - 330, maxRenglones: 3, versalitas: true }) : { svg: "" };
    const linea = bloque(t, t.marca.linea, "fuerte", 34, c.deep, { y: alto - 220 });
    return marco(t, c.arena, `${bloque(t, l.etiqueta ?? "Para tu negocio", "etiqueta", tam.etiqueta, c.etiqueta, { y: m + 10, versalitas: true }).svg}${ti.svg}${ap.svg}${fu.svg}<rect x="${m}" y="${alto - 250}" width="${t.lienzo.ancho - 2 * m}" height="2" fill="${c.border}"/>${linea.svg}`,
      { izq: t.marca.nombre, der: cuenta, color: c.muted });
  }
  // Pieza de oferta: el paquete en grande, lo que incluye, el precio (solo si viene de la tabla) y el código de origen.
  const et = bloque(t, l.etiqueta ?? "Swells Lab", "etiqueta", tam.etiqueta, c.coral, { y: m + 10, versalitas: true });
  const nombre = bloque(t, l.texto, "titulo", tam.oferta, c.canvas, { y: 210, maxRenglones: 2 });
  const ap = bloque(t, l.apoyo ?? "", "texto", tam.texto, c.foam, { y: 230 + nombre.alto + t.espacio.separacion, maxRenglones: 7 });
  const precio = l.precio ? bloque(t, l.precio, "fuerte", 54, c.canvas, { y: alto - 420, maxRenglones: 2 }).svg : "";
  const llamada = bloque(t, l.llamada ?? "Escríbenos y lo vemos.", "fuerte", 40, c.coral, { y: alto - 290, maxRenglones: 2 });
  return marco(t, c.deep, `${olas(t, c.sea, alto - 560, 0.35)}${et.svg}${nombre.svg}${ap.svg}${precio}${llamada.svg}`, { izq: t.marca.nombre, der: l.codigo ? `Código ${l.codigo}` : undefined, color: c.foam });
}
