// Edge Function `agentes`: los agentes 3 a 9 de Swells Lab. No sustituye a `crm` (agentes 1 y 2): convive con ella.
//   POST /agentes/correr          interna (x-interno): la llaman el reloj de la base y la cola al aprobar.
//   POST /agentes/webhook-correo  pública, con firma del proveedor de correo.
//   GET|POST /agentes/webhook-whatsapp  pública: verificación de Meta (GET) y mensajes con firma (POST).
//   POST /agentes/voz/turno y /agentes/voz/fin  solo el servicio de voz, con su secreto.
//   GET|POST /agentes/baja?t=…    pública: baja de un clic.
//   GET  /agentes/salud           sin secretos: qué conectores están listos y cuáles simulados.
import { esInterno } from "./_shared/bd.ts";
import { env, json } from "./_shared/entorno.ts";
import { correr } from "./correr.ts";
import { ENTRADAS } from "./entradas.ts";

const CONECTORES: Record<string, string[]> = {
  claude: ["ANTHROPIC_API_KEY"], google_places: ["GOOGLE_PLACES_API_KEY"], correo: ["RESEND_API_KEY", "RESEND_WEBHOOK_SECRETO"],
  imagenes: ["IMAGENES_PROVEEDOR"], linkedin: ["LINKEDIN_TOKEN", "LINKEDIN_PERSONA"], meta_anuncios: ["META_ADS_TOKEN", "META_ADS_CUENTA"],
  whatsapp: ["WHATSAPP_TOKEN", "WHATSAPP_NUMERO_ID", "WHATSAPP_VERIFY_TOKEN", "META_APP_SECRET"],
  voz: ["VOZ_SERVICIO_URL", "VOZ_SECRETO", "META_APP_SECRET"],
};

Deno.serve(async (req) => {
  const ruta = new URL(req.url).pathname.replace(/^.*\/agentes/, "").replace(/\/$/, "") || "/";
  try {
    if (ruta === "/salud") {
      return json({ ok: true, conectores: Object.fromEntries(Object.entries(CONECTORES).map(([k, v]) => [k, v.every((n) => env(n)) ? "listo" : "simulado"])) });
    }
    if (ruta === "/correr" && req.method === "POST") {
      if (!(await esInterno(req))) return json({ error: "no autorizado" }, 401);
      return json(await correr(await req.json().catch(() => ({}))));
    }
    const entrada = ENTRADAS[ruta];
    if (entrada) return await entrada(req);
    return json({ error: "no existe" }, 404);
  } catch (e) {
    console.error("agentes:", (e as Error).message);
    return json({ error: "falló" }, 500);
  }
});
