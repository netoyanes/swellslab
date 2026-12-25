// Última revisión de lo que redacta el modelo: el código pone los precios y frena lo que no debe salir.
export interface Ficha {
  clave: string; nombre: string; descripcion: string; segura: boolean;
  hechos: string[]; precios: Record<string, { monto: number; nota?: string }>; palabras: string[]; liga: string | null;
}
export const dinero = (n: number) => "$" + new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 }).format(n) + " MXN";
const plano = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const NUM = /\d+(?:[.,:]\d+)*/g;
const URL_RE = /\bhttps?:\/\/[^\s)]+|\bwww\.[^\s)]+/gi;
const DINERO = /[$€£]|\b(pesos?|mxn|usd|d[oó]lar(es)?|dollars?|euros?|bucks)\b/i;
const PROMESA = /\b(descuentos?|rebajas?|gratis|gratuit[oae]s?|promoci[oó]n(es)?|reembols\w*|devoluci[oó]n(es)?|garantiz\w*|discounts?|refunds?|guarante\w*|for free|free of charge)\b/i;
const SENSIBLE = /(m[aá]nda(me|nos)|env[ií]a(me|nos)|p[aá]sa(me|nos)|d[ií](me|nos)|comp[aá]rte\w*|escr[ií]be(me|nos)|necesito|send|share|give|type)[^.?!]{0,60}(tarjeta|cvv|contrase[nñ]a|clave de acceso|\bnip\b|\bpin\b|curp|\brfc\b|card number|credit card|password|passport number|n[uú]mero de (la |tu )?(ine|identificaci[oó]n|pasaporte)|foto de (la |tu )?(ine|identificaci[oó]n|pasaporte))/i;
const HUMANO = /\b(soy (una persona|humano|humana|de carne)|no soy (un |una )?(bot|robot|asistente|m[aá]quina|ia)|i('m| am) (a )?(human|real person)|i('m| am) not (a |an )?(bot|robot|ai|assistant))/i;

export type Revision = { ok: true; texto: string } | { ok: false; motivo: string };

/** `extra`: datos que ya dijo el código en esta plática. Lo demás tiene que salir de la ficha. */
export function revisar(borrador: string, ficha: Ficha, extra: string[] = []): Revision {
  const base = borrador.trim();
  if (!base) return { ok: false, motivo: "vacío" };
  if (base.length > 900) return { ok: false, motivo: "muy largo" };

  const marcas = [...base.matchAll(/\{\{\s*precio:([\w-]+)\s*\}\}/g)];
  const falta = marcas.find((m) => !ficha.precios[m[1]]);
  if (falta) return { ok: false, motivo: `precio desconocido: ${falta[1]}` };
  const sin = base.replace(/\{\{\s*precio:[\w-]+\s*\}\}/g, " ");
  if (/\{\{|\}\}/.test(sin)) return { ok: false, motivo: "marca desconocida" };

  const permitido = [...ficha.hechos, ...extra, ficha.liga ?? ""].join("\n");
  for (const u of sin.match(URL_RE) ?? []) {
    if (!permitido.includes(u.replace(/[.,;]+$/, ""))) return { ok: false, motivo: "liga no permitida" };
  }
  const limpio = sin.replace(URL_RE, " ");
  if (DINERO.test(limpio)) return { ok: false, motivo: "habla de dinero sin usar la ficha" };
  const cifras = new Set(permitido.match(NUM) ?? []);
  for (const n of [...cifras]) if (/^\d{1,2}:00$/.test(n)) cifras.add(n.slice(0, -3));
  const rara = (limpio.match(NUM) ?? []).find((n) => !cifras.has(n));
  if (rara) return { ok: false, motivo: `cifra fuera de la ficha: ${rara}` };
  const promesa = limpio.match(PROMESA)?.[0];
  if (promesa && !plano(permitido).includes(plano(promesa))) return { ok: false, motivo: `promesa: ${promesa}` };
  if (SENSIBLE.test(limpio)) return { ok: false, motivo: "pide un dato sensible" };
  if (HUMANO.test(limpio)) return { ok: false, motivo: "se hace pasar por persona" };

  return { ok: true, texto: base.replace(/\{\{\s*precio:([\w-]+)\s*\}\}/g, (_, k) => dinero(ficha.precios[k].monto)) };
}

const luhn = (d: string) => {
  let s = 0;
  for (let i = 0; i < d.length; i++) { let n = +d[d.length - 1 - i]; if (i % 2) { n *= 2; if (n > 9) n -= 9; } s += n; }
  return s % 10 === 0;
};
/** Si alguien manda una tarjeta, no se guarda. */
export const taparTarjetas = (s: string) =>
  s.replace(/\b\d(?:[ -]?\d){12,18}\b/g, (m) => luhn(m.replace(/\D/g, "")) ? "[número de tarjeta borrado]" : m);
