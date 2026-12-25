// Qué tablas se capturan a mano en /admin/agentes. Cada agente agrega las suyas.
import type { Tabla } from './Tablas'

export const TABLAS: Tabla[] = [
  { tabla: 'radar_busquedas', titulo: 'Búsquedas del radar', ayuda: 'Cada noche el radar busca estos giros en estas zonas. Ejemplo: «hotel boutique» en «Centro Histórico, Mazatlán».',
    nuevo: { activa: true },
    campos: [{ clave: 'giro', etiqueta: 'Giro' }, { clave: 'zona', etiqueta: 'Zona' }, { clave: 'activa', etiqueta: 'Activa', tipo: 'si_no' }] },
  { tabla: 'radar_criterios', titulo: 'Criterios del puntaje', ayuda: 'El puntaje es la suma de los criterios que se cumplen, de 0 a 100. Cambia los puntos o apaga un criterio.',
    nuevo: { activa: true, grupo: 'hueco' },
    campos: [
      { clave: 'descripcion', etiqueta: 'Criterio' },
      { clave: 'puntos', etiqueta: 'Puntos', tipo: 'numero' },
      { clave: 'grupo', etiqueta: 'Grupo', opciones: ['encaje', 'hueco', 'venta', 'contacto'] },
      { clave: 'senal', etiqueta: 'Señal', ayuda: 'La calcula el código a partir de la auditoría. No inventes señales nuevas: no sumarían.' },
      { clave: 'activa', etiqueta: 'Activa', tipo: 'si_no' },
    ] },
  { tabla: 'noticias_temas', titulo: 'Temas de noticias', ayuda: 'El editor prepara dos piezas por semana, una por pilar. Las fuentes preferidas van separadas por comas (por ejemplo: gob.mx, unep.org).',
    nuevo: { activa: true, pilar: 'ia' },
    campos: [
      { clave: 'tema', etiqueta: 'Tema' },
      { clave: 'pilar', etiqueta: 'Pilar', opciones: ['ia', 'sustentabilidad'] },
      { clave: 'fuentes_preferidas', etiqueta: 'Fuentes preferidas', tipo: 'lista' },
      { clave: 'activa', etiqueta: 'Activo', tipo: 'si_no' },
    ] },
  { tabla: 'ofertas', titulo: 'Piezas de oferta', ayuda: 'El agente de diseño arma una pieza por red con su código de origen (ig o fb + paquete). El precio lo escribes tú tal como debe salir; si lo dejas vacío, la pieza no lleva precio.',
    nuevo: { activa: true, pedir_pieza: true, bundle: 'zarpe' },
    campos: [
      { clave: 'bundle', etiqueta: 'Paquete', opciones: ['zarpe', 'corriente', 'oleaje', 'marea'] },
      { clave: 'titular', etiqueta: 'Titular' },
      { clave: 'texto', etiqueta: 'Texto', tipo: 'largo' },
      { clave: 'precio', etiqueta: 'Precio (como debe salir)' },
      { clave: 'llamada', etiqueta: 'Llamada a escribir' },
      { clave: 'activa', etiqueta: 'Activa', tipo: 'si_no' },
      { clave: 'pedir_pieza', etiqueta: 'Armar pieza en la siguiente corrida', tipo: 'si_no' },
    ] },
  { tabla: 'bitacora', titulo: 'Bitácora', ayuda: 'Anota lo que pasó: una visita, una demo, algo que mediste. El domingo en la noche salen de aquí dos borradores de LinkedIn. El dato es la cifra o el hecho con que abre la publicación, escrito como debe salir (por ejemplo: «2 visitas»).',
    nuevo: { tipo: 'nota', fecha: new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mazatlan' }) },
    campos: [
      { clave: 'fecha', etiqueta: 'Fecha', tipo: 'fecha' },
      { clave: 'tipo', etiqueta: 'Tipo', opciones: ['nota', 'visita', 'demo', 'medicion', 'operacion'] },
      { clave: 'texto', etiqueta: 'Qué pasó', tipo: 'largo' },
      { clave: 'dato', etiqueta: 'Dato (opcional)' },
    ] },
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
