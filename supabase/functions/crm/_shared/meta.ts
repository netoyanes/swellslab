// Todo lo que se habla con Meta pasa por aquí. Versión y dirección se pueden cambiar sin tocar código.
import { env, hmac, igual } from "./entorno.ts";

const BASE = () => env("META_GRAPH_URL", "https://graph.facebook.com").replace(/\/$/, "");
const VER = () => env("META_GRAPH_VERSION", "v27.0");

export class ErrorMeta extends Error {
  constructor(msg: string, public status: number, public codigo?: number, public subcodigo?: number) { super(msg); }
  /** El acceso dejó de servir: hay que volver a conectar. */
  get acceso() { return this.codigo === 190 || this.status === 401; }
}

/** Meta firma el cuerpo tal cual llegó: X-Hub-Signature-256: sha256=<hmac con la clave secreta de la app>. */
export async function firmaValida(crudo: Uint8Array, cabecera: string | null, secreto: string): Promise<boolean> {
  if (!cabecera?.startsWith("sha256=") || !secreto) return false;
  return igual(cabecera.slice(7).toLowerCase(), await hmac(secreto, crudo));
}

type Opciones = { token?: string; metodo?: "GET" | "POST"; datos?: Record<string, unknown>; consulta?: Record<string, string> };
export async function graph<T = Record<string, unknown>>(ruta: string, o: Opciones = {}): Promise<T> {
  const u = new URL(`${BASE()}/${VER()}/${ruta.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(o.consulta ?? {})) u.searchParams.set(k, v);
  const r = await fetch(u, {
    method: o.metodo ?? (o.datos ? "POST" : "GET"),
    headers: { ...(o.token && { authorization: `Bearer ${o.token}` }), ...(o.datos && { "content-type": "application/json" }) },
    body: o.datos ? JSON.stringify(o.datos) : undefined,
    signal: AbortSignal.timeout(25_000),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) {
    const e = d.error ?? {};
    throw new ErrorMeta(String(e.message ?? `Meta respondió ${r.status}`).slice(0, 300), r.status, e.code, e.error_subcode);
  }
  return d as T;
}

export interface Canal { id: string; tipo: string; id_externo: string; config: Record<string, unknown> }

/** Mensaje directo, dentro de la ventana de 24 horas. Sirve igual para Instagram y Messenger con el acceso de la página. */
export async function enviarMensaje(c: Canal, token: string, persona: string, texto: string): Promise<string> {
  const ruta = String(c.config.ruta_mensajes ?? "me/messages");
  const d = await graph<{ message_id?: string }>(ruta, { token, datos: { recipient: { id: persona }, messaging_type: "RESPONSE", message: { text: texto } } });
  return d.message_id ?? "";
}
/** Respuesta pública a un comentario. */
export async function responderComentario(c: Canal, token: string, comentario: string, texto: string): Promise<string> {
  const d = await graph<{ id?: string }>(`${comentario}/${c.tipo === "instagram" ? "replies" : "comments"}`, { token, datos: { message: texto } });
  return d.id ?? "";
}

/** Instagram: se crea un contenedor con la liga de la foto (JPEG, pública), se espera y se publica. */
export async function publicarInstagram(ig: string, token: string, foto: string, texto: string) {
  const { id: contenedor } = await graph<{ id: string }>(`${ig}/media`, { token, datos: { image_url: foto, caption: texto } });
  for (let i = 0; i < 12; i++) {
    const { status_code } = await graph<{ status_code?: string }>(contenedor, { token, consulta: { fields: "status_code" } });
    if (!status_code || status_code === "FINISHED") break;
    if (status_code === "ERROR" || status_code === "EXPIRED") throw new ErrorMeta(`Instagram no pudo preparar la foto (${status_code})`, 400);
    await new Promise((r) => setTimeout(r, Number(env("META_ESPERA_MS", "2500"))));
  }
  const { id } = await graph<{ id: string }>(`${ig}/media_publish`, { token, datos: { creation_id: contenedor } });
  const { permalink } = await graph<{ permalink?: string }>(id, { token, consulta: { fields: "permalink" } }).catch(() => ({ permalink: undefined }));
  return { id, enlace: permalink ?? null };
}
export async function publicarFacebook(pagina: string, token: string, foto: string, texto: string) {
  const d = await graph<{ id: string; post_id?: string }>(`${pagina}/photos`, { token, datos: { url: foto, caption: texto } });
  const id = d.post_id ?? d.id;
  const { permalink_url } = await graph<{ permalink_url?: string }>(id, { token, consulta: { fields: "permalink_url" } }).catch(() => ({ permalink_url: undefined }));
  return { id, enlace: permalink_url ?? null };
}

export const SCOPES = () => env("META_SCOPES", [
  "pages_show_list", "pages_manage_metadata", "pages_messaging", "pages_read_engagement", "pages_manage_engagement",
  "pages_manage_posts", "instagram_basic", "instagram_manage_messages", "instagram_manage_comments",
  "instagram_content_publish", "business_management"].join(","));
export const ligaLogin = (appId: string, vuelta: string, estado: string) =>
  `${env("META_LOGIN_URL", "https://www.facebook.com")}/${VER()}/dialog/oauth?${new URLSearchParams({
    client_id: appId, redirect_uri: vuelta, state: estado, scope: SCOPES(), response_type: "code" })}`;
