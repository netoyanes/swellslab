// Generación de la ilustración de portada. Dos proveedores posibles; sin proveedor, la lámina sale tipográfica.
//   IMAGENES_PROVEEDOR=openai  + OPENAI_API_KEY        (modelo de imágenes de OpenAI)
//   IMAGENES_PROVEEDOR=google  + GOOGLE_IMAGEN_API_KEY (Imagen, por la API de Gemini)
// Generar cuesta: solo se llama con el agente de diseño en activo.
import { adaptador, type Ctx } from "../_shared/contexto.ts";
import { env } from "../_shared/entorno.ts";

export interface Imagenes { simulado?: boolean; generar(descripcion: string): Promise<{ base64: string; tipo: string } | null> }
/** Lo que siempre acompaña a la descripción: nada de personas reales, rostros, marcas ni texto. */
export const REGLAS_IMAGEN = "Ilustración editorial abstracta, formato vertical. Sin personas reales, sin rostros, sin nombres, sin logotipos, sin marcas y sin texto. Paleta: azul profundo, verde mar, arena y un acento coral.";

export const imagenes = (ctx: Ctx): Imagenes => adaptador<Imagenes>(ctx, "imagenes", () => {
  const proveedor = env("IMAGENES_PROVEEDOR").toLowerCase();
  if (ctx.modo !== "activo") return null;
  if (proveedor === "openai" && env("OPENAI_API_KEY")) {
    return { async generar(descripcion) {
      const r = await fetch("https://api.openai.com/v1/images/generations", { method: "POST", headers: { authorization: `Bearer ${env("OPENAI_API_KEY")}`, "content-type": "application/json" },
        body: JSON.stringify({ model: env("IMAGENES_MODELO", "gpt-image-1"), prompt: `${descripcion}\n${REGLAS_IMAGEN}`, size: "1024x1536", n: 1 }) });
      if (!r.ok) throw new Error(`El proveedor de imágenes respondió ${r.status}`);
      const b = (await r.json()).data?.[0]?.b64_json;
      return b ? { base64: b, tipo: "image/png" } : null;
    } };
  }
  if (proveedor === "google" && env("GOOGLE_IMAGEN_API_KEY")) {
    return { async generar(descripcion) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${env("IMAGENES_MODELO", "imagen-4.0-generate-001")}:predict`, { method: "POST",
        headers: { "x-goog-api-key": env("GOOGLE_IMAGEN_API_KEY"), "content-type": "application/json" },
        body: JSON.stringify({ instances: [{ prompt: `${descripcion}\n${REGLAS_IMAGEN}` }], parameters: { sampleCount: 1, aspectRatio: "3:4", personGeneration: "dont_allow" } }) });
      if (!r.ok) throw new Error(`El proveedor de imágenes respondió ${r.status}`);
      const p = (await r.json()).predictions?.[0];
      return p?.bytesBase64Encoded ? { base64: p.bytesBase64Encoded, tipo: p.mimeType ?? "image/png" } : null;
    } };
  }
  return null;
}, () => ({ simulado: true, generar: () => Promise.resolve(null) }));   // sin proveedor: lámina tipográfica
