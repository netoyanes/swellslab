// El reloj. Cada minuto (y cada vez que apruebas algo) pone al día todo lo pendiente. Solo la llama la base.
import { esInterno } from "../_shared/bd.ts";
import { json } from "../_shared/entorno.ts";
import { procesarPendientes } from "../_shared/procesar.ts";
import { publicarPendientes } from "../_shared/publicar.ts";
import { atenderEntrantes, enviarPendientes, seguimientos, vencerAprobaciones } from "../_shared/respondedor.ts";

export async function manejar(req: Request): Promise<Response> {
  if (!(await esInterno(req))) return new Response("no", { status: 401 });
  const hecho: Record<string, unknown> = {};
  const paso = async (nombre: string, f: () => Promise<unknown>) => {
    try { hecho[nombre] = await f(); } catch (e) { console.error("tareas:", nombre, e); hecho[nombre] = "error: " + (e as Error).message; }
  };
  await paso("eventos", () => procesarPendientes());
  await paso("vencidas", () => vencerAprobaciones());
  await paso("atendidas", () => atenderEntrantes());
  await paso("seguimientos", () => seguimientos());
  await paso("enviados", () => enviarPendientes());
  await paso("publicadas", () => publicarPendientes());
  return json(hecho);
}
