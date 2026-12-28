// Avisos internos para el dueño de la cuenta (resumen diario y alarmas). No es correo a prospectos: solo llega a tu propia dirección.
// Real: Resend, con RESEND_API_KEY y AVISOS_REMITENTE. Simulado: no envía; el aviso queda en /admin/cola.
import { adaptador, type Ctx, secretoDeCuenta } from "../_shared/contexto.ts";
import { env } from "../_shared/entorno.ts";

export interface Aviso { simulado?: boolean; enviar(para: string, asunto: string, texto: string): Promise<{ id: string }> }
export const enviadosSimulados: { para: string; asunto: string; texto: string }[] = [];

export const aviso = (ctx: Ctx): Aviso => adaptador<Aviso>(ctx, "aviso", () => {
  const llave = secretoDeCuenta(ctx, "RESEND_API_KEY"), de = env("AVISOS_REMITENTE");
  if (!llave || !de) return null;
  return {
    async enviar(para, asunto, texto) {
      // Los avisos internos solo salen con el jefe de turno en activo.
      if (ctx.modo !== "activo" || ctx.simulado) throw new Error("aviso real fuera de modo activo");
      const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { authorization: `Bearer ${llave}`, "content-type": "application/json" },
        body: JSON.stringify({ from: de, to: [para], subject: asunto, text: texto }) });
      if (!r.ok) throw new Error(`El proveedor de correo no aceptó el aviso: ${r.status}`);
      return { id: (await r.json()).id };
    },
  };
}, () => ({ simulado: true, enviar(para, asunto, texto) { enviadosSimulados.push({ para, asunto, texto }); return Promise.resolve({ id: "simulado" }); } }));
