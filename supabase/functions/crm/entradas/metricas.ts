// Lee de Meta los resultados de lo publicado. La llama el reloj cada 6 horas.
import { esInterno } from "../_shared/bd.ts";
import { json } from "../_shared/entorno.ts";
import { recogerMetricas } from "../_shared/metricas.ts";

export async function manejar(req: Request): Promise<Response> {
  if (!(await esInterno(req))) return new Response("no", { status: 401 });
  return json(await recogerMetricas());
}
