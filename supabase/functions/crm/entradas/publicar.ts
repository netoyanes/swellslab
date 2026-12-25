// Fase 4. Publica lo aprobado cuya hora ya llegó. También corre dentro de `tareas`; esta entrada sirve para forzarlo.
import { esInterno } from "../_shared/bd.ts";
import { json } from "../_shared/entorno.ts";
import { publicarPendientes } from "../_shared/publicar.ts";

export async function manejar(req: Request): Promise<Response> {
  if (!(await esInterno(req))) return new Response("no", { status: 401 });
  return json({ publicadas: await publicarPendientes() });
}
