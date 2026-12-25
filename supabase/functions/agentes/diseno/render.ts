// De SVG a JPEG de 1080 × 1350, con las tipografías de la marca incluidas en la función.
import { initWasm, Resvg } from "npm:@resvg/resvg-wasm@2.6.2";
import jpeg from "npm:jpeg-js@0.4.4";

const FUENTES = ["InstrumentSerif-Regular", "Geist-Regular", "Geist-SemiBold", "DMMono-Medium"];
let listo: Promise<Uint8Array[]> | null = null;
const aqui = (ruta: string) => new URL(ruta, import.meta.url);
async function preparar(): Promise<Uint8Array[]> {
  let wasm: Uint8Array | Response;
  try { wasm = await Deno.readFile(aqui("./resvg.wasm")); }
  catch { wasm = await fetch("https://unpkg.com/@resvg/resvg-wasm@2.6.2/index_bg.wasm"); }   // por si el despliegue no incluyó el archivo
  await initWasm(wasm as BufferSource | Response);
  return await Promise.all(FUENTES.map((f) => Deno.readFile(aqui(`./fuentes/${f}.ttf`))));
}
export async function aJpeg(svg: string, calidad = 90): Promise<{ jpeg: Uint8Array; ancho: number; alto: number }> {
  const fuentes = await (listo ??= preparar());
  const r = new Resvg(svg, { font: { fontBuffers: fuentes, loadSystemFonts: false, defaultFontFamily: "Geist" }, fitTo: { mode: "original" } });
  const img = r.render();
  const salida = jpeg.encode({ data: img.pixels, width: img.width, height: img.height }, calidad);
  const res = { jpeg: new Uint8Array(salida.data), ancho: img.width, alto: img.height };
  img.free(); r.free();
  return res;
}
