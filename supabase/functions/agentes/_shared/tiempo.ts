// Mazatlán está en UTC-7 todo el año (sin horario de verano). Todo lo que ve una persona usa esta hora.
const DESFASE_MS = -7 * 3600 * 1000;
export const ZONA = "America/Mazatlan";

export interface Reloj { fecha: string; hora: string; dia: number; mes: string }
/** dia: 1 = lunes … 7 = domingo. */
export function mazatlan(d: Date = new Date()): Reloj {
  const l = new Date(d.getTime() + DESFASE_MS);
  const iso = l.toISOString();
  return { fecha: iso.slice(0, 10), hora: iso.slice(11, 16), dia: l.getUTCDay() || 7, mes: iso.slice(0, 7) };
}
/** Instante UTC de una fecha y hora de Mazatlán. */
export const instante = (fecha: string, hora = "00:00") => new Date(new Date(`${fecha}T${hora}:00Z`).getTime() - DESFASE_MS);
export const inicioDelDia = (d: Date = new Date()) => instante(mazatlan(d).fecha);
export const inicioDelMes = (d: Date = new Date()) => instante(mazatlan(d).mes + "-01");

export interface Horario { dias?: number[]; desde?: string; hasta?: string }
export function enHorario(h: Horario, d: Date = new Date()): boolean {
  const r = mazatlan(d);
  return (h.dias ?? [1, 2, 3, 4, 5]).includes(r.dia) && r.hora >= (h.desde ?? "09:00") && r.hora < (h.hasta ?? "18:00");
}
/** Días hábiles (lunes a viernes) completos entre dos instantes. */
export function diasHabilesEntre(desde: Date, hasta: Date = new Date()): number {
  let n = 0;
  const fin = mazatlan(hasta).fecha;
  for (let t = desde.getTime() + 86400000; mazatlan(new Date(t)).fecha <= fin; t += 86400000) {
    if (mazatlan(new Date(t)).dia <= 5) n++;
    if (n > 400) break;
  }
  return n;
}
export const fechaLarga = (fecha: string) =>
  new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(fecha + "T12:00:00Z"));
