// Fase 5. Conecta las páginas de Facebook y cuentas de Instagram de una cuenta del CRM (la tuya o la de un cliente).
//   POST {cuenta}            con la sesión del portal → devuelve la liga de inicio de sesión de Meta
//   GET  ?code&state         vuelta de Meta: guarda los accesos en Vault y suscribe las páginas al webhook
//   POST ?tipo=borrado|baja  avisos de Meta (borrado de datos y desautorización), firmados con la clave de la app
import { sql } from "../_shared/bd.ts";
import { b64url, deB64url, env, exige, hmac, igual, json } from "../_shared/entorno.ts";
import { graph, ligaLogin } from "../_shared/meta.ts";

// deno-lint-ignore no-explicit-any
type J = any;
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type, apikey, x-client-info" };
const yo = () => exige("SUPABASE_URL").replace(/\/$/, "") + "/functions/v1/crm/meta-conectar";
const portal = (q: string) => env("PORTAL_URL", "https://swellslab-two.vercel.app").replace(/\/$/, "") + "/studio/crm/conexiones?" + q;
const secreto = async () => (await sql`select privado.secreto_interno() as s`)[0].s as string;

async function usuarioDe(req: Request): Promise<string | null> {
  const auth = req.headers.get("authorization");
  if (!auth) return null;
  const r = await fetch(exige("SUPABASE_URL").replace(/\/$/, "") + "/auth/v1/user", { headers: { authorization: auth, apikey: exige("SUPABASE_ANON_KEY") } });
  return r.ok ? (await r.json()).id ?? null : null;
}

async function firmado(req: Request): Promise<J | null> {
  const f = await req.formData().catch(() => null);
  const [firma, carga] = String(f?.get("signed_request") ?? "").split(".");
  if (!firma || !carga) return null;
  const esperado = b64url(String.fromCharCode(...(await hmac(exige("META_APP_SECRET"), carga)).match(/../g)!.map((h) => parseInt(h, 16))));
  if (!igual(firma, esperado)) return null;
  try { return JSON.parse(deB64url(carga)); } catch { return null; }
}

export async function manejar(req: Request): Promise<Response> {
  const url = new URL(req.url);
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });

  if (req.method === "POST" && url.searchParams.get("tipo")) {
    const d = await firmado(req);
    if (!d?.user_id) return new Response("firma", { status: 401 });
    // Quien autorizó retira el permiso o pide borrar sus datos: se borran sus accesos y los canales quedan desconectados.
    const canales = await sql`select id from crm.canales where config->>'autorizo' = ${String(d.user_id)}`;
    for (const c of canales) await sql`select privado.borrar_acceso(${c.id})`;
    const codigo = crypto.randomUUID();
    console.log(`meta-conectar: ${url.searchParams.get("tipo")} de ${canales.length} canales, folio ${codigo}`);
    return json({ url: env("PRIVACIDAD_URL", "https://www.swells.mx/privacidad"), confirmation_code: codigo });
  }

  if (req.method === "POST") {
    const user = await usuarioDe(req);
    const { cuenta } = await req.json().catch(() => ({}));
    if (!user || typeof cuenta !== "string") return json({ error: "sesion" }, 401, CORS);
    const miembro = await sql`select 1 from crm.cuenta_miembros where cuenta_id = ${cuenta}::uuid and user_id = ${user}::uuid`.catch(() => []);
    if (!miembro.length) return json({ error: "permiso" }, 403, CORS);
    if (!env("META_APP_ID") || !env("META_APP_SECRET")) return json({ error: "falta_configurar_meta" }, 503, CORS);
    const carga = b64url(JSON.stringify({ c: cuenta, u: user, x: Date.now() + 15 * 60_000 }));
    return json({ url: ligaLogin(exige("META_APP_ID"), yo(), `${carga}.${await hmac(await secreto(), carga)}`) }, 200, CORS);
  }

  if (req.method !== "GET") return new Response("no", { status: 405 });
  const [carga, firma] = (url.searchParams.get("state") ?? ".").split(".");
  let estado: J = null;
  if (carga && firma && igual(firma, await hmac(await secreto(), carga))) { try { estado = JSON.parse(deB64url(carga)); } catch { /* inválido */ } }
  const ir = (q: string) => new Response(null, { status: 303, headers: { location: portal(q) } });
  if (!estado || estado.x < Date.now()) return ir("meta=caducado");
  const codigo = url.searchParams.get("code");
  if (!codigo) return ir("meta=cancelado");

  try {
    const base = { client_id: exige("META_APP_ID"), client_secret: exige("META_APP_SECRET") };
    const corto = await graph<{ access_token: string }>("oauth/access_token", { consulta: { ...base, redirect_uri: yo(), code: codigo } });
    const largo = await graph<{ access_token: string }>("oauth/access_token", { consulta: { ...base, grant_type: "fb_exchange_token", fb_exchange_token: corto.access_token } });
    const persona = await graph<{ id: string }>("me", { token: largo.access_token, consulta: { fields: "id" } });
    const paginas = await graph<{ data: J[] }>("me/accounts", { token: largo.access_token,
      consulta: { fields: "id,name,access_token,instagram_business_account{id,username}", limit: "100" } });

    let n = 0; const ajenas: string[] = [];
    const guardar = async (tipo: string, id: string, nombre: string, token: string, config: J) => {
      const [c] = await sql`
        insert into crm.canales (cuenta_id, tipo, id_externo, nombre, config, conectado_por)
        values (${estado.c}::uuid, ${tipo}, ${id}, ${nombre}, ${sql.json(config)}, ${estado.u}::uuid)
        on conflict (tipo, id_externo) do update set nombre = excluded.nombre, estado = 'activo', ultimo_error = null,
          config = crm.canales.config || excluded.config, conectado_por = excluded.conectado_por, conectado_en = now()
          where crm.canales.cuenta_id = excluded.cuenta_id
        returning id`;
      if (!c) { ajenas.push(nombre); return; } // ya está conectado a otra cuenta
      await sql`select privado.guardar_acceso(${c.id}, ${token})`;
      n++;
    };
    for (const p of paginas.data ?? []) {
      if (!p.access_token) continue;
      await guardar("facebook", String(p.id), p.name, p.access_token, { autorizo: persona.id });
      // La página avisa de mensajes y comentarios a nuestro webhook.
      await graph(`${p.id}/subscribed_apps`, { token: p.access_token, metodo: "POST", consulta: { subscribed_fields: "messages,messaging_postbacks,feed" } })
        .catch((e) => console.error("suscripción", p.id, e.message));
      const ig = p.instagram_business_account;
      if (ig?.id) await guardar("instagram", String(ig.id), ig.username ? "@" + ig.username : p.name, p.access_token, { autorizo: persona.id, pagina: String(p.id) });
    }
    return ir(`meta=ok&canales=${n}${ajenas.length ? "&ajenas=" + ajenas.length : ""}`);
  } catch (e) {
    console.error("meta-conectar", e);
    return ir("meta=error");
  }
}
