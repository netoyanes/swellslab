// Una sola Edge Function con ocho entradas: /functions/v1/crm/<entrada>.
// Va junta para desplegar el código compartido una sola vez.
import { manejar as metaEntrada } from "./entradas/meta-entrada.ts";
import { manejar as metaConectar } from "./entradas/meta-conectar.ts";
import { manejar as tareas } from "./entradas/tareas.ts";
import { manejar as figmaSync } from "./entradas/figma-sync.ts";
import { manejar as publicar } from "./entradas/publicar.ts";
import { manejar as salud } from "./entradas/salud.ts";
import { manejar as metricas } from "./entradas/metricas.ts";
import { manejar as mcp } from "./entradas/mcp.ts";

const entradas: Record<string, (r: Request) => Promise<Response>> = {
  "meta-entrada": metaEntrada, "meta-conectar": metaConectar, tareas, "figma-sync": figmaSync, publicar, salud, metricas, mcp,
};
Deno.serve(async (req) => {
  // La entrada es lo que sigue a /crm/ (el conector lleva además su llave: /crm/mcp/<llave>).
  const partes = new URL(req.url).pathname.split("/").filter(Boolean);
  const nombre = partes[partes.lastIndexOf("crm") + 1] ?? partes[partes.length - 1] ?? "";
  const f = entradas[nombre];
  if (!f) return new Response("no existe", { status: 404 });
  try { return await f(req); } catch (e) { console.error(nombre, e); return new Response("error", { status: 500 }); }
});
