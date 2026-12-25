// Qué partes del portal están a la vista. En 2027 el portal es la operación de Swells:
// ventas (CRM), mensajes y contenido. Lo demás no tiene datos y queda guardado.
export const FLAGS = {
  galleries: false,
  brands: false,
  tasks: false,
  notifications: true,
  quotes: false,
  invoices: false,
  aiDesigner: false,
  documents: false,
  videos: false,
  messaging: false,
} as const

export type FeatureFlag = keyof typeof FLAGS
export const isEnabled = (f: FeatureFlag) => FLAGS[f]

// Secciones guardadas: el código sigue en el repositorio, pero la dirección regresa al inicio.
export const GUARDADAS = ['brands', 'tasks', 'galleries', 'clients', 'quotes', 'invoices', 'mensajes', 'settings']
