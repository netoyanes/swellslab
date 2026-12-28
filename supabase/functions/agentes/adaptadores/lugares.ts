// Google Places API (New), Text Search. Única fuente de Google: no se raspa Google Maps.
// Máscara mínima: solo el identificador del lugar y la liga de su sitio. Nada más de Google se pide ni se guarda.
import { adaptador, type Ctx, ErrorRestriccion } from "../_shared/contexto.ts";
import { env } from "../_shared/entorno.ts";

export interface Lugar { place_id: string; sitio: string | null }
export interface Lugares { simulado?: boolean; buscar(giro: string, zona: string, maximo: number): Promise<Lugar[]> }
export const MASCARA = "places.id,places.websiteUri";

export const SIMULADOS: Lugar[] = [
  { place_id: "sim-mariscos-el-faro", sitio: "https://mariscoselfaro.ejemplo.test/" },
  { place_id: "sim-hotel-olas-altas", sitio: "https://hotelolasaltas.ejemplo.test/" },
  { place_id: "sim-tours-pacifico", sitio: "https://tourspacifico.ejemplo.test/" },
  { place_id: "sim-taqueria-sin-sitio", sitio: null },
  { place_id: "sim-clinica-dental", sitio: "https://clinicadental.ejemplo.test/" },
  { place_id: "sim-panaderia-lupita", sitio: "https://www.facebook.com/panaderialupita" },
];

export const lugares = (ctx: Ctx): Lugares => adaptador<Lugares>(ctx, "google_places", () => {
  const llave = env("GOOGLE_PLACES_API_KEY");
  if (!llave) return null;
  return {
    async buscar(giro, zona, maximo) {
      const r = await fetch("https://places.googleapis.com/v1/places:searchText", {
        method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": llave, "x-goog-fieldmask": MASCARA },
        body: JSON.stringify({ textQuery: `${giro} en ${zona}`, languageCode: "es", regionCode: "MX", pageSize: Math.max(1, Math.min(20, maximo)) }),
      });
      if (r.status === 403 || r.status === 429) throw new ErrorRestriccion("Google Places", `Google Places respondió ${r.status}`);
      if (!r.ok) throw new Error(`Google Places respondió ${r.status}`);
      const j = await r.json();
      return ((j.places ?? []) as { id: string; websiteUri?: string }[]).map((p) => ({ place_id: p.id, sitio: p.websiteUri ?? null }));
    },
  };
}, () => ({ simulado: true, buscar: (_g, _z, maximo) => Promise.resolve(SIMULADOS.slice(0, maximo)) }));
