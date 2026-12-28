// LinkedIn: solo publicar las publicaciones propias, en el perfil personal, por la API oficial (permiso w_member_social).
// Este adaptador no tiene ninguna función de lectura: no lee perfiles, no conecta, no escribe mensajes y no reacciona.
import { adaptador, type Ctx, ErrorRestriccion, exigir, type Permiso, secretoDeCuenta } from "../_shared/contexto.ts";
import { env } from "../_shared/entorno.ts";

export interface Imagen { datos: Uint8Array; tipo: string }
export interface LinkedIn { simulado?: boolean; publicar(permiso: Permiso | null, texto: string, imagen?: Imagen | null): Promise<{ id: string; enlace: string | null }> }
export const publicadoSimulado: { texto: string; conImagen: boolean }[] = [];
const API = () => env("LINKEDIN_API_URL", "https://api.linkedin.com").replace(/\/$/, "");

export const linkedin = (ctx: Ctx): LinkedIn => adaptador<LinkedIn>(ctx, "linkedin", () => {
  const token = secretoDeCuenta(ctx, "LINKEDIN_TOKEN"), persona = secretoDeCuenta(ctx, "LINKEDIN_PERSONA").replace(/^urn:li:person:/, "");
  if (!token || !persona) return null;
  if (/organization|company/i.test(persona)) return null;      // solo perfil personal: nunca una página de empresa
  const autor = `urn:li:person:${persona}`;
  const cab = { authorization: `Bearer ${token}`, "linkedin-version": env("LINKEDIN_VERSION", "202611"), "x-restli-protocol-version": "2.0.0", "content-type": "application/json" };
  const revisar = async (r: Response) => {
    if (r.ok) return;
    const msg = `LinkedIn respondió ${r.status}: ${(await r.text().catch(() => "")).slice(0, 200)}`;
    if ([401, 403, 429].includes(r.status)) throw new ErrorRestriccion("LinkedIn", msg);
    throw new Error(msg);
  };
  return {
    async publicar(permiso, texto, imagen) {
      exigir(permiso);
      let medio: string | null = null;
      if (imagen) {
        const r = await fetch(`${API()}/rest/images?action=initializeUpload`, { method: "POST", headers: cab, body: JSON.stringify({ initializeUploadRequest: { owner: autor } }) });
        await revisar(r);
        const { value } = await r.json();
        await revisar(await fetch(value.uploadUrl, { method: "PUT", headers: { authorization: `Bearer ${token}`, "content-type": imagen.tipo }, body: imagen.datos as BodyInit }));
        medio = value.image;
      }
      const r = await fetch(`${API()}/rest/posts`, { method: "POST", headers: cab, body: JSON.stringify({
        author: autor, commentary: texto, visibility: "PUBLIC", lifecycleState: "PUBLISHED", isReshareDisabledByAuthor: false,
        distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
        ...(medio ? { content: { media: { id: medio, altText: "Prueba de la publicación" } } } : {}) }) });
      await revisar(r);
      const id = r.headers.get("x-restli-id") ?? "";
      return { id, enlace: id ? `https://www.linkedin.com/feed/update/${id}/` : null };
    },
  };
}, () => ({ simulado: true, publicar(_p, texto, imagen) { publicadoSimulado.push({ texto, conImagen: Boolean(imagen) }); return Promise.resolve({ id: "sim-" + crypto.randomUUID(), enlace: null }); } }));
