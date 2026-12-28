// WhatsApp Cloud API. Dos usos y nada más: contestar a quien ya escribió (dentro de la ventana de 24 horas) y avisarte a ti con una plantilla.
// Nunca un primer mensaje en frío a un prospecto (regla 3): este adaptador no tiene cómo mandar una plantilla a un contacto del CRM.
import { adaptador, type Ctx, ErrorRestriccion, exigir, type Permiso, secretoDeCuenta } from "../_shared/contexto.ts";
import { env } from "../_shared/entorno.ts";

export interface WhatsApp {
  simulado?: boolean;
  /** Texto libre a quien ya escribió. Exige permiso: una fila aprobada en activo o un texto seguro del guion. */
  responder(permiso: Permiso | null, telefono: string, texto: string): Promise<{ id: string }>;
  avisar(telefono: string, plantilla: string, variables: string[]): Promise<{ id: string }>;
}
export const whatsappSimulados: { telefono: string; plantilla: string; variables: string[] }[] = [];
export const respuestasSimuladas: { telefono: string; texto: string }[] = [];

export const whatsapp = (ctx: Ctx): WhatsApp => adaptador<WhatsApp>(ctx, "whatsapp", () => {
  const token = secretoDeCuenta(ctx, "WHATSAPP_TOKEN"), numero = secretoDeCuenta(ctx, "WHATSAPP_NUMERO_ID");
  if (!token || !numero) return null;
  const url = `${env("META_GRAPH_URL", "https://graph.facebook.com")}/${env("META_GRAPH_VERSION", "v23.0")}/${numero}/messages`;
  async function mandar(cuerpo: Record<string, unknown>) {
    const r = await fetch(url, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", ...cuerpo }) });
    if (!r.ok) {
      const e = (await r.json().catch(() => ({})))?.error ?? {};
      const msg = `WhatsApp no aceptó el mensaje: ${r.status} ${e.code ?? ""} ${String(e.message ?? "").slice(0, 160)}`.trim();
      // Acceso vencido, cuenta restringida o límite alcanzado: es aviso de restricción, no un error cualquiera.
      if ([401, 403, 429].includes(r.status) || [190, 368, 131031, 131048, 131056, 130429].includes(Number(e.code))) throw new ErrorRestriccion("WhatsApp", msg);
      throw new Error(msg);
    }
    return { id: String((await r.json()).messages?.[0]?.id ?? "") };
  }
  return {
    responder(permiso, telefono, texto) {
      exigir(permiso);
      return mandar({ recipient_type: "individual", to: telefono, type: "text", text: { preview_url: false, body: texto } });
    },
    avisar(telefono, plantilla, variables) {
      if (ctx.modo !== "activo" || ctx.simulado) throw new Error("aviso real fuera de modo activo");
      return mandar({ to: telefono, type: "template",
        template: { name: plantilla, language: { code: "es_MX" }, components: [{ type: "body", parameters: variables.map((text) => ({ type: "text", text })) }] } });
    },
  };
}, () => ({ simulado: true,
  responder(_p, telefono, texto) { respuestasSimuladas.push({ telefono, texto }); return Promise.resolve({ id: "simulado" }); },
  avisar(telefono, plantilla, variables) { whatsappSimulados.push({ telefono, plantilla, variables }); return Promise.resolve({ id: "simulado" }); } }));
