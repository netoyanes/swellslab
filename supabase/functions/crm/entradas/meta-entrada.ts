// Fase 2, escucha. Valida la firma de Meta, guarda el evento crudo, contesta 200 y procesa después.
import { sql } from "../_shared/bd.ts";
import { env, igual, sha256 } from "../_shared/entorno.ts";
import { firmaValida } from "../_shared/meta.ts";
import { procesarEvento } from "../_shared/procesar.ts";

// deno-lint-ignore no-explicit-any
const despues = (p: Promise<unknown>) => (globalThis as any).EdgeRuntime?.waitUntil ? (globalThis as any).EdgeRuntime.waitUntil(p) : p;

export async function manejar(req: Request): Promise<Response> {
  const url = new URL(req.url);
  if (req.method === "GET") { // alta del webhook: Meta manda un reto y hay que devolverlo
    const ficha = env("META_VERIFY_TOKEN");
    const ok = url.searchParams.get("hub.mode") === "subscribe" && ficha && igual(url.searchParams.get("hub.verify_token") ?? "", ficha);
    return ok ? new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200 }) : new Response("no", { status: 403 });
  }
  if (req.method !== "POST") return new Response("no", { status: 405 });

  const crudo = new Uint8Array(await req.arrayBuffer());
  if (crudo.length > 1_000_000) return new Response("muy grande", { status: 413 });
  if (!(await firmaValida(crudo, req.headers.get("x-hub-signature-256"), env("META_APP_SECRET")))) return new Response("firma", { status: 401 });

  let cuerpo: unknown;
  try { cuerpo = JSON.parse(new TextDecoder().decode(crudo)); } catch { return new Response("json", { status: 400 }); }
  // Meta reintenta hasta 36 horas y la firma no trae fecha: la huella del cuerpo evita guardar dos veces lo mismo.
  const [fila] = await sql`insert into crm.eventos_meta (huella, objeto, cuerpo)
                           values (${await sha256(crudo)}, ${(cuerpo as { object?: string })?.object ?? null}, ${sql.json(cuerpo as never)})
                           on conflict (huella) do nothing returning id`;
  if (fila) {
    const trabajo = procesarEvento(fila.id).then(() => sql`select privado.despertar('tareas')`).catch((e) => console.error("meta-entrada", e));
    if (env("PROCESAR_EN_LINEA") === "1") await trabajo; else despues(trabajo);
  }
  return new Response("EVENT_RECEIVED", { status: 200 });
}
