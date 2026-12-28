// Corre un paso de un agente para una cuenta o para todas. Lo usan la entrada HTTP, las pruebas y la línea de comandos.
import { type J, sql } from "./_shared/bd.ts";
import { corrida, cuentas } from "./_shared/contexto.ts";
import { AGENTES } from "./registro.ts";
import "./agentes/todos.ts";

export async function correr(cuerpo: J): Promise<J> {
  const agente = AGENTES[String(cuerpo?.agente ?? "")];
  if (!agente) return { error: "agente desconocido" };
  const paso = String(cuerpo.paso ?? agente.porDefecto);
  const f = agente.pasos[paso];
  if (!f) return { error: "paso desconocido" };
  // Lo que pide el reloj (sin cuenta ni decisión de una persona) solo corre donde el dueño lo encendió.
  const delReloj = !cuerpo.cuenta && !cuerpo.simulado;
  const encendidas = delReloj ? new Set((await sql`select cuenta_id from crm.reloj_agentes where encendido`).map((r) => r.cuenta_id)) : null;
  const salida: J[] = [];
  for (const c of await cuentas(cuerpo.cuenta)) {
    if (encendidas && !encendidas.has(c.id)) { salida.push({ cuenta: c.slug, omitida: "reloj apagado" }); continue; }
    salida.push(await corrida(c, cuerpo.agente, paso, { simulado: Boolean(cuerpo.simulado) }, (ctx) => f(ctx, cuerpo)));
  }
  return { agente: cuerpo.agente, paso, cuentas: salida };
}

// deno run -A correr.ts <agente> [paso] [--real] [--cuenta=<uuid>]   (por omisión: simulado)
if (import.meta.main) {
  const [agente, ...resto] = Deno.args;
  const paso = resto.find((a) => !a.startsWith("--"));
  const cuenta = resto.find((a) => a.startsWith("--cuenta="))?.slice(9);
  const r = await correr({ agente, paso, cuenta, simulado: !resto.includes("--real") });
  console.log(JSON.stringify(r, null, 2));
  await sql.end();
}
