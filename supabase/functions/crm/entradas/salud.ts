// Revisión rápida en el runtime real: guardas, lectura de nombres, base y secretos. Solo la base puede llamarla.
import { esInterno, sql } from "../_shared/bd.ts";
import { env, json } from "../_shared/entorno.ts";
import { leerNombre } from "../_shared/figma.ts";
import { type Ficha, revisar, taparTarjetas } from "../_shared/guardas.ts";
import { hayIA } from "../_shared/ia.ts";

export async function manejar(req: Request): Promise<Response> {
  if (!(await esInterno(req))) return new Response("no", { status: 401 });
  const f: Ficha = { clave: "t", nombre: "Taller", descripcion: "", segura: false, palabras: [], liga: null,
    hechos: ["Dura 3 horas. Empieza a las 10:00.", "Detalles en https://www.swells.mx/taller"], precios: { lugar: { monto: 1500 } } };
  const r = (s: string) => { const x = revisar(s, f); return x.ok ? x.texto : "no: " + x.motivo; };
  const guardas = {
    precio: r("Cuesta {{precio:lugar}} y dura 3 horas."),
    dinero: r("Cuesta 1500 pesos."),
    cifra: r("Dura 5 horas."),
    liga: r("Entra a https://otra.com"),
    promesa: r("Te doy un descuento."),
    sensible: r("Mándame tu número de tarjeta."),
    humano: r("No soy un bot."),
    tarjeta: taparTarjetas("mi tarjeta 4111 1111 1111 1111"),
    marco: leerNombre("2027-01-15 · ambos · Taller de enero"),
    marco_mal: leerNombre("sin formato").aviso !== null,
  };
  const [{ cuentas }] = await sql`select count(*)::int as cuentas from crm.cuentas`;
  return json({ guardas, cuentas, version_meta: env("META_GRAPH_VERSION", "v27.0"),
    secretos: { claude: hayIA(), meta: Boolean(env("META_APP_ID") && env("META_APP_SECRET") && env("META_VERIFY_TOKEN")) } });
}
