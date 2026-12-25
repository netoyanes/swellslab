// Proveedor de correo: Resend (DKIM con dominio propio, webhooks firmados de rebote y queja, recepción de respuestas).
// Real: RESEND_API_KEY. Simulado: no envía; guarda lo que habría salido para poder revisarlo en pruebas.
import { adaptador, type Ctx, ErrorRestriccion, exigir, type Permiso, secretoDeCuenta } from "../_shared/contexto.ts";

export interface Mensaje { id: string; de: string; para: string; asunto: string; texto: string; responderA: string; cabeceras: Record<string, string> }
export interface Correo {
  simulado?: boolean;
  /** Escritura: exige un permiso (agente en activo + fila aprobada en activo). */
  enviar(permiso: Permiso | null, m: Mensaje): Promise<{ id: string }>;
  /** Lectura: estado de SPF y DKIM del dominio de envío según el proveedor. */
  dominio(nombre: string): Promise<{ spf: boolean; dkim: boolean; detalle: string }>;
}
export const bandejaSimulada: Mensaje[] = [];
export const dnsSimulado = { spf: true, dkim: true, dmarc: true };

export const correo = (ctx: Ctx): Correo => adaptador<Correo>(ctx, "correo", () => {
  const llave = secretoDeCuenta(ctx, "RESEND_API_KEY");
  if (!llave) return null;
  const cab = { authorization: `Bearer ${llave}`, "content-type": "application/json" };
  return {
    async enviar(permiso, m) {
      exigir(permiso);
      const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { ...cab, "idempotency-key": m.id },
        body: JSON.stringify({ from: m.de, to: [m.para], subject: m.asunto, text: m.texto, reply_to: m.responderA, headers: m.cabeceras }) });
      if (r.status === 403 || r.status === 429) throw new ErrorRestriccion("el proveedor de correo", `El proveedor de correo respondió ${r.status}`);
      if (!r.ok) throw new Error(`El proveedor de correo respondió ${r.status}`);
      return { id: String((await r.json()).id) };
    },
    async dominio(nombre) {
      const l = await fetch("https://api.resend.com/domains", { headers: cab });
      if (!l.ok) throw new Error(`No se pudo leer el dominio en el proveedor: ${l.status}`);
      const d = ((await l.json()).data ?? []).find((x: { name: string }) => x.name === nombre);
      if (!d) return { spf: false, dkim: false, detalle: "El dominio de envío no está dado de alta en el proveedor." };
      const r = await fetch(`https://api.resend.com/domains/${d.id}`, { headers: cab });
      const registros = ((await r.json()).records ?? []) as { record: string; status: string }[];
      const bien = (tipo: string) => registros.some((x) => x.record === tipo) && registros.filter((x) => x.record === tipo).every((x) => x.status === "verified");
      return { spf: bien("SPF"), dkim: bien("DKIM"), detalle: `Estado en el proveedor: ${d.status}` };
    },
  };
}, () => ({
  simulado: true,
  enviar(_p, m) { bandejaSimulada.push(m); return Promise.resolve({ id: "sim-" + m.id }); },
  dominio: () => Promise.resolve({ spf: dnsSimulado.spf, dkim: dnsSimulado.dkim, detalle: "simulado" }),
}));

/** DMARC se lee del DNS público (consulta de solo lectura, sin secreto). En corridas simuladas no sale a la red. */
export async function dmarc(ctx: Ctx, dominios: string[]): Promise<boolean> {
  if (ctx.simulado || !secretoDeCuenta(ctx, "RESEND_API_KEY")) { ctx.corrida.adaptadores.dns = "simulado"; return dnsSimulado.dmarc; }
  ctx.corrida.adaptadores.dns = "real";
  for (const d of dominios) {
    const r = await fetch(`https://cloudflare-dns.com/dns-query?name=_dmarc.${encodeURIComponent(d)}&type=TXT`, { headers: { accept: "application/dns-json" } });
    if (r.ok && ((await r.json()).Answer ?? []).some((a: { data: string }) => /v=DMARC1/i.test(a.data))) return true;
  }
  return false;
}

/** Firma de los webhooks de Resend (Svix): HMAC-SHA256 de «id.timestamp.cuerpo» con el secreto whsec_…, en base64. */
export async function firmaValida(secreto: string, cab: Headers, cuerpo: string): Promise<boolean> {
  const id = cab.get("svix-id"), ts = cab.get("svix-timestamp"), firmas = cab.get("svix-signature");
  if (!secreto || !id || !ts || !firmas || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const llaveBytes = Uint8Array.from(atob(secreto.replace(/^whsec_/, "")), (c) => c.charCodeAt(0));
  const llave = await crypto.subtle.importKey("raw", llaveBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const esperada = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", llave, new TextEncoder().encode(`${id}.${ts}.${cuerpo}`)))));
  return firmas.split(" ").some((f) => { const v = f.split(",")[1] ?? ""; let d = v.length ^ esperada.length; for (let i = 0; i < esperada.length; i++) d |= (v.charCodeAt(i) || 0) ^ esperada.charCodeAt(i); return d === 0; });
}
