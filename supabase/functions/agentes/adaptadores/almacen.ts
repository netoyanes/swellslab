// Supabase Storage. Real: con la llave de servicio (solo existe dentro de las Edge Functions). Simulado: en memoria.
import type { Ctx } from "../_shared/contexto.ts";
import { env } from "../_shared/entorno.ts";

export interface Almacen { simulado?: boolean; subir(bucket: string, ruta: string, datos: Uint8Array, tipo: string): Promise<void>; firmar(bucket: string, ruta: string, segundos?: number): Promise<string> }
export const memoria = new Map<string, Uint8Array>();

function real(): Almacen | null {
  const url = env("SUPABASE_URL").replace(/\/$/, ""), llave = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !llave) return null;
  const cab = { authorization: `Bearer ${llave}`, apikey: llave };
  return {
    async subir(bucket, ruta, datos, tipo) {
      const r = await fetch(`${url}/storage/v1/object/${bucket}/${ruta}`, { method: "POST", headers: { ...cab, "content-type": tipo, "x-upsert": "true" }, body: datos as BodyInit });
      if (!r.ok) throw new Error(`Storage no guardó ${ruta}: ${r.status}`);
    },
    async firmar(bucket, ruta, segundos = 3600) {
      const r = await fetch(`${url}/storage/v1/object/sign/${bucket}/${ruta}`, { method: "POST", headers: { ...cab, "content-type": "application/json" }, body: JSON.stringify({ expiresIn: segundos }) });
      if (!r.ok) throw new Error(`Storage no firmó ${ruta}: ${r.status}`);
      return `${url}/storage/v1${(await r.json()).signedURL}`;
    },
  };
}
const simulado = (): Almacen => ({
  simulado: true,
  subir(bucket, ruta, datos) { memoria.set(`${bucket}/${ruta}`, datos); return Promise.resolve(); },
  firmar: (bucket, ruta) => Promise.resolve(`https://almacen.simulado/${bucket}/${ruta}`),
});
/** El almacén es parte del propio proyecto: se usa el real también en corridas simuladas, para que la vista previa exista. */
export function almacen(ctx: Ctx): Almacen {
  const r = real();
  ctx.corrida.adaptadores.almacen = r ? "real" : "simulado";
  return r ?? simulado();
}
