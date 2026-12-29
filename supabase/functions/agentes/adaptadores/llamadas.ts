// Llamadas de WhatsApp (Cloud API). Un solo uso: contestar y colgar una llamada que entró.
// Nunca marca: este adaptador no tiene cómo iniciar una llamada (regla 3).
import { adaptador, type Ctx, ErrorRestriccion, exigir, type Permiso, secretoDeCuenta } from "../_shared/contexto.ts";
import { env } from "../_shared/entorno.ts";

export interface Llamadas {
  simulado?: boolean;
  /** Prepara el audio antes de contestar (lo recomienda Meta). Exige permiso: el saludo aprobado del guion de voz. */
  preAceptar(permiso: Permiso | null, llamada: string, sdp: string): Promise<void>;
  aceptar(permiso: Permiso | null, llamada: string, sdp: string): Promise<void>;
  /** Colgar no dice nada a nadie: no pide permiso. */
  colgar(llamada: string): Promise<void>;
}
export const llamadasSimuladas: { accion: string; llamada: string }[] = [];
/** El número que recibe llamadas. Puede ser uno de prueba, distinto del de mensajes. */
export const numeroDeVoz = () => env("VOZ_NUMERO_ID") || env("WHATSAPP_NUMERO_ID");

export const llamadas = (ctx: Ctx): Llamadas => adaptador<Llamadas>(ctx, "llamadas", () => {
  const token = secretoDeCuenta(ctx, "VOZ_TOKEN") || secretoDeCuenta(ctx, "WHATSAPP_TOKEN"), numero = ctx.cuenta.principal ? numeroDeVoz() : "";
  if (!token || !numero) return null;
  const url = `${env("META_GRAPH_URL", "https://graph.facebook.com")}/${env("META_GRAPH_VERSION", "v23.0")}/${numero}/calls`;
  async function mandar(llamada: string, action: string, sdp?: string) {
    const r = await fetch(url, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", call_id: llamada, action, ...(sdp ? { session: { sdp_type: "answer", sdp } } : {}) }) });
    if (r.ok) return;
    const e = (await r.json().catch(() => ({})))?.error ?? {};
    const msg = `WhatsApp no aceptó «${action}» en la llamada: ${r.status} ${e.code ?? ""} ${String(e.message ?? "").slice(0, 160)}`.trim();
    if ([401, 403, 429].includes(r.status) || [190, 368].includes(Number(e.code))) throw new ErrorRestriccion("WhatsApp", msg);
    throw new Error(msg);
  }
  return {
    preAceptar(permiso, llamada, sdp) { exigir(permiso); return mandar(llamada, "pre_accept", sdp); },
    aceptar(permiso, llamada, sdp) { exigir(permiso); return mandar(llamada, "accept", sdp); },
    colgar(llamada) { return mandar(llamada, "terminate"); },
  };
}, () => {
  const anotar = (accion: string) => (_p: unknown, llamada?: string) => { llamadasSimuladas.push({ accion, llamada: String(llamada ?? _p) }); return Promise.resolve(); };
  return { simulado: true, preAceptar: anotar("pre_accept"), aceptar: anotar("accept"), colgar: (llamada) => { llamadasSimuladas.push({ accion: "terminate", llamada }); return Promise.resolve(); } };
});
