// Última revisión de lo que redacta el modelo. Regla 7: el modelo no escribe precios ni cifras de resultados;
// una cifra solo pasa si ya venía en los datos que se le dieron (una fecha de la auditoría, un dato de la bitácora).
const NUM = /\d+(?:[.,:]\d+)*/g;
const DINERO = /[$€£]|\b(pesos?|mxn|usd|d[oó]lar(es)?|euros?|mil pesos)\b/i;
const PORCENTAJE = /%|\bpor ciento\b/i;
const PROMESA = /\b(garantiz\w*|asegur(o|amos)\s+que|duplic\w*|triplic\w*|descuentos?|gratis|gratuit[oa]s?|promoci[oó]n(es)?|resultados? garantizad\w*)\b/i;
const ANGLICISMO = /\b(leads?|funnel|landing|marketing|engagement|feedback|insights?|growth|performance|branding|call to action|cta|target|awareness|copy)\b/i;
const EXCLAMA = /[¡!]/;

export type Revision = { ok: true; texto: string } | { ok: false; motivo: string };
export interface Reglas { hechos?: string; maximo?: number; cifrasLibres?: boolean }

export function revisar(borrador: string, r: Reglas = {}): Revision {
  const t = (borrador ?? "").trim();
  if (!t) return { ok: false, motivo: "vacío" };
  if (t.length > (r.maximo ?? 2500)) return { ok: false, motivo: "muy largo" };
  if (DINERO.test(t)) return { ok: false, motivo: "habla de dinero" };
  if (PORCENTAJE.test(t)) return { ok: false, motivo: "usa porcentajes" };
  if (!r.cifrasLibres) {
    const permitidas = new Set((r.hechos ?? "").match(NUM) ?? []);
    const rara = (t.match(NUM) ?? []).find((n) => !permitidas.has(n));
    if (rara) return { ok: false, motivo: `cifra que no viene en los datos: ${rara}` };
  }
  const promesa = t.match(PROMESA)?.[0];
  if (promesa) return { ok: false, motivo: `promesa: ${promesa}` };
  const ang = t.match(ANGLICISMO)?.[0];
  if (ang) return { ok: false, motivo: `anglicismo: ${ang}` };
  if (EXCLAMA.test(t)) return { ok: false, motivo: "signos de admiración" };
  return { ok: true, texto: t };
}
/** Revisa varios textos; regresa el primer motivo de rechazo o null. */
export function revisarTodos(textos: string[], r: Reglas = {}): string | null {
  for (const t of textos) { const x = revisar(t, r); if (!x.ok) return x.motivo; }
  return null;
}
export const LINEA_MARCA = "La IA trabaja. Una persona responde. Tú apruebas.";
export const dinero = (n: number) => "$" + new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 }).format(n) + " MXN";
