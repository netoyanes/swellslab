// Conexión directa a Postgres. En Supabase, SUPABASE_DB_URL ya viene puesta en cada Edge Function.
import postgres from "npm:postgres@3.4.5";
import { igual } from "./entorno.ts";

const url = Deno.env.get("SUPABASE_DB_URL") ?? Deno.env.get("PRUEBAS_DB_URL");
if (!url) throw new Error("Falta SUPABASE_DB_URL");
export const sql = postgres(url, { max: 3, prepare: false, idle_timeout: 20, onnotice: () => {} });
export type Sql = typeof sql;

/** Las funciones internas solo las llama la base (reloj o disparadores), con el secreto que ella misma guarda en Vault. */
export async function esInterno(req: Request): Promise<boolean> {
  const dado = req.headers.get("x-interno") ?? "";
  if (!dado) return false;
  const [{ s }] = await sql`select privado.secreto_interno() as s`;
  return Boolean(s) && igual(dado, s);
}

export async function avisar(cuenta: string, evento: string, titulo: string, cuerpo: string | null, liga: string) {
  await sql`select privado.crm_avisar(${cuenta}, ${evento}, ${titulo}, ${cuerpo}, ${liga})`;
}
export const accesoDe = async (canal: string): Promise<string | null> =>
  (await sql`select privado.leer_acceso(${canal}) as a`)[0].a;
