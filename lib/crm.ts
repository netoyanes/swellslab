// Textos y formatos compartidos del CRM. Los datos llegan de las RPC public.crm_* (la base decide quién ve qué).
/* eslint-disable @typescript-eslint/no-explicit-any */
export type J = any

export const ETAPAS = ['nueva', 'vista', 'en_conversacion', 'ganada', 'perdida'] as const
export const ETAPA: Record<string, string> = {
  nueva: 'Nueva', vista: 'Vista', en_conversacion: 'En conversación', ganada: 'Ganada', perdida: 'Perdida',
}
export const CANAL: Record<string, string> = {
  correo: 'Correo', telefono: 'Teléfono', instagram: 'Instagram', facebook: 'Facebook', whatsapp: 'WhatsApp', portal: 'Portal', figma: 'Figma',
}
export const ESTADO_CONV: Record<string, string> = { abierta: 'Abierta', espera_persona: 'Espera a una persona', cerrada: 'Cerrada' }
export const ESTADO_MSJ: Record<string, string> = {
  recibido: 'Recibido', borrador: 'Borrador', por_enviar: 'Por enviar', enviado: 'Enviado', error: 'Error', descartado: 'Descartado',
}
export const ESTADO_PIEZA: Record<string, string> = {
  nueva: 'Falta corregir', por_aprobar: 'Por aprobar', aprobada: 'Aprobada', publicada: 'Publicada', descartada: 'Fuera de Listo', rechazada: 'Rechazada', error: 'Error',
}
export const ESTADO_PUB: Record<string, string> = { programada: 'Programada', publicando: 'Publicando', publicada: 'Publicada', error: 'Error' }
export const ESTADO_CANAL: Record<string, string> = { activo: 'Conectado', vencido: 'Hay que volver a conectar', error: 'Con error', desconectado: 'Desconectado' }

export const ERROR_RESPUESTA: Record<string, string> = {
  baja: 'Esta persona pidió BAJA. No se le puede escribir.',
  vencida: 'Ya pasaron 24 horas desde su último mensaje. Meta no deja contestar hasta que vuelva a escribir.',
  texto: 'Escribe el mensaje antes de enviarlo.',
  ya_decidida: 'Esta aprobación ya se había resuelto.',
}

export function fecha(v?: string | null, conHora = true): string {
  if (!v) return ''
  const d = new Date(v)
  if (isNaN(+d)) return ''
  return new Intl.DateTimeFormat('es-MX', {
    day: 'numeric', month: 'short', ...(conHora ? { hour: '2-digit', minute: '2-digit' } : { year: 'numeric' }),
    timeZone: 'America/Mazatlan',
  }).format(d)
}
/** Fecha sin hora (columna date): no se mueve de día por la zona horaria. */
export function dia(v?: string | null): string {
  if (!v) return 'Sin fecha'
  const [a, m, d] = v.slice(0, 10).split('-').map(Number)
  return new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(a, m - 1, d)))
}
export function hace(v?: string | null): string {
  if (!v) return ''
  const min = Math.round((Date.now() - +new Date(v)) / 60000)
  if (min < 1) return 'ahora'
  if (min < 60) return `hace ${min} min`
  if (min < 1440) return `hace ${Math.round(min / 60)} h`
  return `hace ${Math.round(min / 1440)} d`
}

// ───── agentes y cola ─────
export const AGENTE: Record<string, string> = {
  mensajes: 'Mensajes', publicador: 'Publicador', radar: 'Radar', correo: 'Correo', noticias: 'Noticias',
  diseno: 'Diseño', linkedin: 'LinkedIn', anuncios: 'Anuncios', jefe: 'Jefe de turno', whatsapp: 'WhatsApp',
}
export const TIPO_COLA: Record<string, string> = {
  respuesta: 'Respuesta', publicacion: 'Publicación', prospecto: 'Prospecto', correo: 'Correo', noticia: 'Noticia', diseno: 'Diseño',
  linkedin: 'LinkedIn', anuncio: 'Anuncio', reporte: 'Reporte', referido: 'Referido', whatsapp: 'WhatsApp',
}
export const MODO: Record<string, string> = { apagado: 'Apagado', sombra: 'Sombra', activo: 'Activo', simulado: 'Simulado' }
export const ESTADO_COLA: Record<string, string> = { pendiente: 'Pendiente', aprobada: 'Aprobada', rechazada: 'Descartada', vencida: 'Vencida' }
export const ERROR_COLA: Record<string, string> = {
  ...ERROR_RESPUESTA, suprimido: 'Esta persona o negocio está en la lista de supresión. No se le puede escribir.',
  vencida: 'Esta propuesta ya venció.',
}
