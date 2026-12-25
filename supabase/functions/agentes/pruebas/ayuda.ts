// Ayudas para las pruebas. Corren contra la base desechable de scripts/bd-pruebas.sh, sin ninguna credencial.
import { type J, sql } from "../_shared/bd.ts";
import { correr } from "../correr.ts";
export { sql, correr };

export function assert(c: unknown, msg = "falló"): asserts c { if (!c) throw new Error(msg); }
export const igual = (a: unknown, b: unknown, msg = "") => assert(JSON.stringify(a) === JSON.stringify(b), `${msg} esperaba ${JSON.stringify(b)}, llegó ${JSON.stringify(a)}`);

let n = 0;
export interface Cuenta { id: string; slug: string; usuario: string }
/** Una cuenta nueva con su dueño. `principal` solo para probar credenciales de identidad. */
export async function cuentaNueva(prefijo = "prueba"): Promise<Cuenta> {
  const slug = `${prefijo}-${Date.now().toString(36)}-${n++}`;
  const [u] = await sql`insert into auth.users (id, email, email_confirmed_at) values (gen_random_uuid(), ${slug + "@prueba.test"}, now()) returning id`;
  const [c] = await sql`insert into crm.cuentas (slug, nombre, principal) values (${slug}, ${"Cuenta " + slug}, false) returning id`;
  await sql`insert into crm.cuenta_miembros (cuenta_id, user_id, rol) values (${c.id}, ${u.id}, 'dueno')`;
  return { id: c.id, slug, usuario: u.id };
}
/** Corre consultas como una persona con sesión (rol authenticated y su auth.uid()): así se prueban RLS y las funciones del portal. */
export async function como<T>(usuario: string, f: (s: J) => Promise<T>): Promise<T> {
  return await sql.begin(async (s) => {
    await s`select set_config('request.jwt.claim.sub', ${usuario}, true), set_config('request.jwt.claims', ${JSON.stringify({ sub: usuario, role: "authenticated" })}, true)`;
    await s`set local role authenticated`;
    return await f(s);
  }) as T;
}
export const simular = (agente: string, cuenta: Cuenta, extra: J = {}) => correr({ agente, cuenta: cuenta.id, simulado: true, ...extra });
export const enCola = async (cuenta: Cuenta, agente: string) =>
  await sql`select * from crm.aprobaciones where cuenta_id = ${cuenta.id} and agente = ${agente} order by creada_en` as unknown as J[];
export const decidir = (cuenta: Cuenta, aprobacion: string, decision = "aprobar", contenido: J = null) =>
  como(cuenta.usuario, async (s) => (await s`select public.crm_cola_decidir(${aprobacion}, ${decision}, ${contenido === null ? null : s.json(contenido)}) as r`)[0].r);
/** Todas las pruebas piden que la corrida termine sin error. */
export function sinError(r: J) {
  for (const c of r.cuentas ?? []) assert(c.resultado !== "error" && !c.error, `la corrida falló: ${c.error ?? JSON.stringify(c)}`);
  assert(!r.error, r.error);
  return r;
}
/** Registra todo fetch saliente y contesta con lo que diga `responder`. Sirve para probar que nada real recibe escrituras. */
export function espiarFetch(responder: (url: string, init?: RequestInit) => Response | null = () => null) {
  const original = globalThis.fetch, llamadas: { url: string; metodo: string; cuerpo?: string }[] = [];
  globalThis.fetch = ((entrada: string | URL | Request, init?: RequestInit) => {
    const url = String(entrada instanceof Request ? entrada.url : entrada), metodo = (init?.method ?? "GET").toUpperCase();
    llamadas.push({ url, metodo, ...(typeof init?.body === "string" ? { cuerpo: init.body } : {}) });
    return Promise.resolve(responder(url, init) ?? new Response("{}", { status: 200, headers: { "content-type": "application/json" } }));
  }) as typeof fetch;
  return { llamadas, soltar: () => { globalThis.fetch = original; } };
}
export const prueba = (nombre: string, f: () => Promise<void>) => Deno.test({ name: nombre, fn: f, sanitizeResources: false, sanitizeOps: false });
