// El servicio de voz: el proceso que oye y habla (transcribe a la persona y dice en voz alta los textos del guion).
// Vive fuera de Supabase (ver servicios/voz). Aquí solo se le pasa la oferta de audio de Meta y se recibe su respuesta.
// No guarda audio y no tiene llaves de la base ni el token de WhatsApp.
import { adaptador, type Ctx } from "../_shared/contexto.ts";
import { env } from "../_shared/entorno.ts";

export interface ServicioVoz {
  simulado?: boolean;
  /** Abre el audio de una llamada. Regresa la respuesta de conexión que se le manda a Meta. */
  conectar(llamada: string, sdp: string): Promise<{ sdp: string }>;
  soltar(llamada: string): Promise<void>;
}
export const conexionesSimuladas: string[] = [];

export const servicioVoz = (ctx: Ctx): ServicioVoz => adaptador<ServicioVoz>(ctx, "voz_servicio", () => {
  const url = ctx.cuenta.principal ? env("VOZ_SERVICIO_URL").replace(/\/$/, "") : "", secreto = env("VOZ_SECRETO");
  if (!url || !secreto) return null;
  const pedir = async (ruta: string, cuerpo: Record<string, unknown>) => {
    // Hay entre 30 y 60 segundos para contestar una llamada. Si el servicio tarda más de esto, se da por caído.
    const r = await fetch(url + ruta, { method: "POST", headers: { authorization: `Bearer ${secreto}`, "content-type": "application/json" },
      body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(Number(env("VOZ_ESPERA_MS", "8000"))) });
    if (!r.ok) throw new Error(`El servicio de voz contestó ${r.status}`);
    return await r.json();
  };
  return {
    async conectar(llamada, sdp) {
      const j = await pedir("/conectar", { llamada, sdp });
      if (typeof j?.sdp !== "string" || !j.sdp.trim()) throw new Error("El servicio de voz no regresó una respuesta de audio");
      return { sdp: j.sdp };
    },
    async soltar(llamada) { await pedir("/soltar", { llamada }).catch(() => {}); },
  };
}, () => ({ simulado: true,
  conectar(llamada) { conexionesSimuladas.push(llamada); return Promise.resolve({ sdp: "v=0\r\ns=simulado\r\n" }); },
  soltar() { return Promise.resolve(); } }));
