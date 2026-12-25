// Supabase Storage con la llave de servicio (solo existe dentro de las Edge Functions).
import { exige } from "./entorno.ts";

const base = () => exige("SUPABASE_URL").replace(/\/$/, "") + "/storage/v1";
const cab = () => ({ authorization: `Bearer ${exige("SUPABASE_SERVICE_ROLE_KEY")}`, apikey: exige("SUPABASE_SERVICE_ROLE_KEY") });

export async function subir(bucket: string, ruta: string, datos: Uint8Array, tipo: string) {
  const r = await fetch(`${base()}/object/${bucket}/${ruta}`, {
    method: "POST", headers: { ...cab(), "content-type": tipo, "x-upsert": "true", "cache-control": "3600" }, body: datos as BodyInit });
  if (!r.ok) throw new Error(`Storage no guardó ${ruta}: ${r.status} ${(await r.text()).slice(0, 200)}`);
}
/** Liga temporal que Meta puede leer sin sesión. */
export async function ligaFirmada(bucket: string, ruta: string, segundos = 3600): Promise<string> {
  const r = await fetch(`${base()}/object/sign/${bucket}/${ruta}`, {
    method: "POST", headers: { ...cab(), "content-type": "application/json" }, body: JSON.stringify({ expiresIn: segundos }) });
  if (!r.ok) throw new Error(`Storage no firmó ${ruta}: ${r.status}`);
  const { signedURL } = await r.json();
  return `${base()}${signedURL}`;
}
