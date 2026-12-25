// Variables de entorno. Los secretos viven en Supabase (Edge Functions → Secrets), nunca en el repositorio.
export const env = (n: string, def = "") => Deno.env.get(n) ?? def;
export function exige(n: string): string {
  const v = Deno.env.get(n);
  if (!v) throw new Error(`Falta el secreto ${n}`);
  return v;
}
export const json = (cuerpo: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "content-type": "application/json", ...extra } });

const enc = new TextEncoder();
export const hex = (b: ArrayBuffer | Uint8Array) =>
  [...(b instanceof Uint8Array ? b : new Uint8Array(b))].map((x) => x.toString(16).padStart(2, "0")).join("");
export const sha256 = async (d: string | Uint8Array) =>
  hex(await crypto.subtle.digest("SHA-256", (typeof d === "string" ? enc.encode(d) : d) as BufferSource));
export async function hmac(secreto: string, d: string | Uint8Array): Promise<string> {
  const llave = await crypto.subtle.importKey("raw", enc.encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", llave, (typeof d === "string" ? enc.encode(d) : d) as BufferSource));
}
/** Compara sin dar pistas por el tiempo que tarda. */
export function igual(a: string, b: string): boolean {
  const x = enc.encode(a), y = enc.encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0;
}
export const b64url = (s: string) => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const deB64url = (s: string) => atob(s.replace(/-/g, "+").replace(/_/g, "/"));
