// Qué tablas se capturan a mano en /admin/agentes. Cada agente agrega las suyas.
import type { Tabla } from './Tablas'

export const TABLAS: Tabla[] = [
  { tabla: 'proyectos', titulo: 'Proyectos y mensualidades', ayuda: 'Con tres proyectos en montaje, el radar se queda en sombra. El día 30 de cada proyecto el jefe de turno prepara el informe.',
    nuevo: { estado: 'montaje', mensualidad: false },
    campos: [
      { clave: 'nombre', etiqueta: 'Cliente' },
      { clave: 'bundle', etiqueta: 'Paquete', opciones: ['zarpe', 'corriente', 'oleaje', 'marea'] },
      { clave: 'estado', etiqueta: 'Estado', opciones: ['montaje', 'operando', 'pausado', 'cerrado'] },
      { clave: 'mensualidad', etiqueta: 'Mensualidad activa', tipo: 'si_no' },
      { clave: 'inicio_en', etiqueta: 'Inicio', tipo: 'fecha' },
      { clave: 'notas', etiqueta: 'Notas', tipo: 'largo' },
    ] },
]
