// WhatsApp Cloud API: queda listo para después. Hoy ningún agente lo usa; el jefe de turno lo llamará cuando se encienda `topes.whatsapp`.
// Solo sirve para avisarte a ti con una plantilla aprobada. Nunca para escribirle en frío a un prospecto (regla 3).
import { adaptador, type Ctx, secretoDeCuenta } from "../_shared/contexto.ts";

export interface WhatsApp { simulado?: boolean; avisar(telefono: string, plantilla: string, variables: string[]): Promise<{ id: string }> }
export const whatsappSimulados: { telefono: string; plantilla: string; variables: string[] }[] = [];

export const whatsapp = (ctx: Ctx): WhatsApp => adaptador<WhatsApp>(ctx, "whatsapp", () => {
  const token = secretoDeCuenta(ctx, "WHATSAPP_TOKEN"), numero = secretoDeCuenta(ctx, "WHATSAPP_NUMERO_ID");
  if (!token || !numero) return null;
  return {
    async avisar(telefono, plantilla, variables) {
      if (ctx.modo !== "activo" || ctx.simulado) throw new Error("aviso real fuera de modo activo");
      const r = await fetch(`https://graph.facebook.com/v23.0/${numero}/messages`, { method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ messaging_product: "whatsapp", to: telefono, type: "template",
          template: { name: plantilla, language: { code: "es_MX" }, components: [{ type: "body", parameters: variables.map((text) => ({ type: "text", text })) }] } }) });
      if (!r.ok) throw new Error(`WhatsApp no aceptó el aviso: ${r.status}`);
      return { id: (await r.json()).messages?.[0]?.id ?? "" };
    },
  };
}, () => ({ simulado: true, avisar(telefono, plantilla, variables) { whatsappSimulados.push({ telefono, plantilla, variables }); return Promise.resolve({ id: "simulado" }); } }));
