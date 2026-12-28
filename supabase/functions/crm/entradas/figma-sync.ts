// Fase 4. Trae de Figma los marcos de «Publicar → Listo». La llama el reloj cada 30 minutos o el botón «Sincronizar».
import { esInterno } from "../_shared/bd.ts";
import { json } from "../_shared/entorno.ts";
import { sincronizar } from "../_shared/figma.ts";

export async function manejar(req: Request): Promise<Response> {
  if (!(await esInterno(req))) return new Response("no", { status: 401 });
  const { cuenta } = await req.json().catch(() => ({}));
  return json({ canales: await sincronizar(typeof cuenta === "string" ? cuenta : undefined) });
}
