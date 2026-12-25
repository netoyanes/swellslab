// Publicación en Instagram y Facebook por la API de Meta, incluidos carruseles. Usa la misma conexión que el publicador que ya existía
// (el acceso de cada canal vive en Vault). El real exige permiso: agente en activo y fila aprobada en activo.
import { sql } from "../_shared/bd.ts";
import { adaptador, type Ctx, ErrorRestriccion, exigir, type Permiso } from "../_shared/contexto.ts";
import { env } from "../_shared/entorno.ts";

export interface Publicado { id: string; enlace: string | null }
export interface MetaPublicar { simulado?: boolean; canal: string | null; publicar(permiso: Permiso | null, fotos: string[], texto: string): Promise<Publicado> }
export const publicadoSimulado: { red: string; fotos: number; texto: string }[] = [];

const BASE = () => `${env("META_GRAPH_URL", "https://graph.facebook.com").replace(/\/$/, "")}/${env("META_GRAPH_VERSION", "v27.0")}`;
async function graph(ruta: string, token: string, datos?: Record<string, unknown>, consulta?: Record<string, string>) {
  const u = new URL(`${BASE()}/${ruta}`);
  for (const [k, v] of Object.entries(consulta ?? {})) u.searchParams.set(k, v);
  const r = await fetch(u, { method: datos ? "POST" : "GET", headers: { authorization: `Bearer ${token}`, ...(datos ? { "content-type": "application/json" } : {}) }, body: datos ? JSON.stringify(datos) : undefined, signal: AbortSignal.timeout(25_000) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) {
    const e = d.error ?? {}, msg = String(e.message ?? `Meta respondió ${r.status}`).slice(0, 300);
    // 190: acceso vencido. 368 y 32/4/17/613: bloqueo temporal o límite. Son avisos de restricción.
    if ([190, 368, 4, 17, 32, 613].includes(e.code) || r.status === 401 || r.status === 429) throw new ErrorRestriccion("Meta", msg);
    throw new Error(msg);
  }
  return d;
}
async function lista(contenedor: string, token: string) {
  for (let i = 0; i < 12; i++) {
    const { status_code } = await graph(contenedor, token, undefined, { fields: "status_code" });
    if (!status_code || status_code === "FINISHED") return;
    if (status_code === "ERROR" || status_code === "EXPIRED") throw new Error(`Instagram no pudo preparar la imagen (${status_code})`);
    await new Promise((r) => setTimeout(r, Number(env("META_ESPERA_MS", "2500"))));
  }
}

export async function metaPublicar(ctx: Ctx, red: "instagram" | "facebook"): Promise<MetaPublicar> {
  const [canal] = ctx.simulado ? [] : await sql`select id, id_externo from crm.canales where cuenta_id = ${ctx.cuenta.id} and tipo = ${red} and estado = 'activo' and secreto_id is not null order by conectado_en limit 1`;
  return adaptador<MetaPublicar>(ctx, "meta_" + red, () => canal ? {
    canal: canal.id,
    async publicar(permiso, fotos, texto) {
      exigir(permiso);
      const token = (await sql`select privado.leer_acceso(${canal.id}) as t`)[0].t as string | null;
      if (!token) throw new Error(`${red} no está conectado`);
      const id0 = canal.id_externo as string;
      if (red === "instagram") {
        let creacion: string;
        if (fotos.length === 1) creacion = (await graph(`${id0}/media`, token, { image_url: fotos[0], caption: texto })).id;
        else {
          const hijos: string[] = [];
          for (const f of fotos.slice(0, 10)) { const h = (await graph(`${id0}/media`, token, { image_url: f, is_carousel_item: true })).id; await lista(h, token); hijos.push(h); }
          creacion = (await graph(`${id0}/media`, token, { media_type: "CAROUSEL", children: hijos.join(","), caption: texto })).id;
        }
        await lista(creacion, token);
        const { id } = await graph(`${id0}/media_publish`, token, { creation_id: creacion });
        const { permalink } = await graph(id, token, undefined, { fields: "permalink" }).catch(() => ({ permalink: null }));
        return { id, enlace: permalink ?? null };
      }
      if (fotos.length === 1) {
        const d = await graph(`${id0}/photos`, token, { url: fotos[0], caption: texto });
        return { id: d.post_id ?? d.id, enlace: null };
      }
      const medios: { media_fbid: string }[] = [];
      for (const f of fotos.slice(0, 10)) medios.push({ media_fbid: (await graph(`${id0}/photos`, token, { url: f, published: false })).id });
      const d = await graph(`${id0}/feed`, token, { message: texto, attached_media: medios });
      const { permalink_url } = await graph(d.id, token, undefined, { fields: "permalink_url" }).catch(() => ({ permalink_url: null }));
      return { id: d.id, enlace: permalink_url ?? null };
    },
  } : null, () => ({ simulado: true, canal: null, publicar(_p, fotos, texto) { publicadoSimulado.push({ red, fotos: fotos.length, texto }); return Promise.resolve({ id: "sim-" + crypto.randomUUID(), enlace: null }); } }));
}
