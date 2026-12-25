// Hoja de ruta en PDF tamaño carta, para visitar un negocio. Solo datos que el negocio publica en su sitio y lo que encontró la auditoría.
import { PDFDocument, rgb, StandardFonts } from "npm:pdf-lib@1.17.1";
import { LINEA_MARCA } from "../../_shared/guardas.ts";

export interface Hoja { nombre: string; giro: string; zona: string; direccion: string | null; telefono: string | null; sitio: string | null; mapa: string;
  puntaje: number; respuestas: [string, string][]; hallazgos: string[]; apertura: string; fecha: string }

// Las fuentes estándar de PDF solo traen Latin-1: lo demás se cambia por su equivalente simple.
const limpio = (s: string) => s.replace(/[“”«»]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, "-").replace(/…/g, "...").replace(/[^\x20-\x7E\u00A1-\u00FF]/g, "");

export async function hojaDeRuta(h: Hoja): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(limpio(`Hoja de ruta: ${h.nombre}`)); pdf.setAuthor("Swells Lab");
  const pag = pdf.addPage([612, 792]);   // carta
  const normal = await pdf.embedFont(StandardFonts.Helvetica), negra = await pdf.embedFont(StandardFonts.HelveticaBold);
  const tinta = rgb(0.04, 0.10, 0.12), gris = rgb(0.34, 0.40, 0.42), mar = rgb(0.12, 0.44, 0.48);
  const M = 54, ancho = 612 - 2 * M;
  let y = 792 - M;
  const renglones = (t: string, f: typeof normal, tam: number) => {
    const sal: string[] = []; let actual = "";
    for (const palabra of limpio(t).split(/\s+/)) {
      const prueba = actual ? actual + " " + palabra : palabra;
      if (f.widthOfTextAtSize(prueba, tam) > ancho && actual) { sal.push(actual); actual = palabra; } else actual = prueba;
    }
    if (actual) sal.push(actual);
    return sal;
  };
  const escribir = (t: string, o: { tam?: number; f?: typeof normal; color?: ReturnType<typeof rgb>; aire?: number } = {}) => {
    const tam = o.tam ?? 11, f = o.f ?? normal;
    for (const r of renglones(t, f, tam)) { if (y < M + 30) break; y -= tam; pag.drawText(r, { x: M, y, size: tam, font: f, color: o.color ?? tinta }); y -= tam * 0.4; }
    y -= o.aire ?? 0;
  };
  const titulo = (t: string) => { y -= 6; escribir(t.toUpperCase(), { tam: 8.5, f: negra, color: mar, aire: 2 }); };

  escribir("HOJA DE RUTA · SWELLS LAB", { tam: 8.5, f: negra, color: mar, aire: 6 });
  escribir(h.nombre, { tam: 22, f: negra, aire: 2 });
  escribir(`${h.giro} · ${h.zona} · Puntaje ${h.puntaje} de 100`, { color: gris, aire: 8 });
  titulo("Cómo llegar");
  escribir(h.direccion ?? "Su sitio no publica dirección. Abre la liga del mapa.");
  escribir(`Mapa: ${h.mapa}`, { tam: 9, color: gris });
  if (h.telefono) escribir(`Teléfono publicado: ${h.telefono}`);
  if (h.sitio) escribir(`Sitio: ${h.sitio}`, { tam: 9, color: gris });
  titulo("Lo que encontramos");
  for (const x of h.hallazgos) escribir(`- ${x}`);
  titulo("Auditoría");
  for (const [p, r] of h.respuestas) escribir(`${p} ${r}`, { tam: 10 });
  titulo("Para abrir la plática");
  escribir(h.apertura);
  titulo("Notas de la visita");
  for (let i = 0; i < 5 && y > M + 50; i++) { y -= 20; pag.drawLine({ start: { x: M, y }, end: { x: 612 - M, y }, thickness: 0.5, color: rgb(0.8, 0.8, 0.78) }); }
  pag.drawText(limpio(`${LINEA_MARCA}   ·   Preparada el ${h.fecha}`), { x: M, y: M - 14, size: 8.5, font: normal, color: gris });
  return await pdf.save();
}
