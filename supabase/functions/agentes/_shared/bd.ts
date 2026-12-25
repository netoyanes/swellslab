// Conexión directa a Postgres. En Supabase, SUPABASE_DB_URL ya viene puesta en cada Edge Function.
import postgres from "npm:postgres@3.4.5";
import { igual } from "./entorno.ts";

const url = Deno.env.get("SUPABASE_DB_URL") ?? Deno.env.get("PRUEBAS_DB_URL");
if (!url) throw new Error("Falta SUPABASE_DB_URL");
export const sql = postgres(url, { max: 3, prepare: false, idle_timeout: 20, onnotice: () => {} });
export type Sql = typeof sql;
// deno-lint-ignore no-explicit-any
export type J = any;

/** Las entradas internas solo las llama la base (reloj o una aprobación), con el secreto que ella misma guarda en Vault. */
export async function esInterno(req: Request): Promise<boolean> {
  const dado = req.headers.get("x-interno") ?? "";
  if (!dado) return false;
  const [{ s }] = await sql`select privado.secreto_interno() as s`;
  return Boolean(s) && igual(dado, s);
}
export const secretoInterno = async (): Promise<string> => (await sql`select privado.secreto_interno() as s`)[0].s ?? "";
