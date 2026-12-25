'use client'
// Lo que el jefe de turno deja arriba de la cola: alarmas, pausas y el resumen del día.
import { useState } from 'react'
import { AGENTE, type J, fecha } from '@/lib/crm'
import { Boton, rpc, useAccion, useDatos } from '@/components/crm/base'

export function Turno({ cuenta }: { cuenta: string }) {
  const { datos, recargar } = useDatos<J>(() => rpc('crm_turno', { p_cuenta: cuenta }), ['aprobaciones'], 'turno:' + cuenta)
  const accion = useAccion(recargar)
  const [abierto, setAbierto] = useState(false)
  if (!datos) return null
  const { alarmas = [], pausas = [], resumen, soy_dueno } = datos
  return (
    <section className="mb-6 space-y-3" aria-label="Turno de hoy">
      {alarmas.map((l: J) => (
        <div key={l.id} role="alert" className="border border-red-300 bg-red-50 px-4 py-3">
          <p className="text-sm text-red-700 font-medium">{l.titulo}</p>
          {l.detalle?.texto && <p className="text-sm text-red-700 mt-1">{l.detalle.texto}</p>}
          <div className="flex items-center justify-between gap-3 mt-2">
            <span className="font-mono text-2xs uppercase tracking-widest text-red-700">{l.agente ? AGENTE[l.agente] ?? l.agente : ''} · {fecha(l.creada_en)}</span>
            <button type="button" className="text-sm underline text-red-700 py-1" disabled={accion.ocupado}
              onClick={() => accion.correr(() => rpc('crm_atender_alarma', { p_alarma: l.id }))}>Ya la vi</button>
          </div>
        </div>
      ))}
      {pausas.map((p: J) => (
        <div key={p.id} className="border border-etiqueta px-4 py-3">
          <p className="text-sm text-ink">En pausa: {p.alcance}. {p.motivo}</p>
          <div className="flex items-center justify-between gap-3 mt-2">
            <span className="font-mono text-2xs uppercase tracking-widest text-muted">Desde {fecha(p.creada_en)}</span>
            {soy_dueno && <Boton tono="linea" disabled={accion.ocupado}
              onClick={() => { if (window.confirm(`¿Levantar la pausa de ${p.alcance}? Revisa antes la causa.`)) accion.correr(() => rpc('crm_levantar_pausa', { p_pausa: p.id })) }}>Levantar pausa</Boton>}
          </div>
        </div>
      ))}
      {accion.error && <p role="alert" className="text-sm text-red-700">{accion.error}</p>}
      {resumen && (
        <div className="border border-border bg-surface px-4 py-3">
          <button type="button" className="w-full flex items-center justify-between gap-3 text-left" onClick={() => setAbierto((v) => !v)} aria-expanded={abierto}>
            <span className="text-sm text-ink">{resumen.tipo === 'semanal' ? 'Tablero de la semana' : 'Resumen de hoy'} · {resumen.titular}</span>
            <span className="font-mono text-2xs uppercase tracking-widest text-muted shrink-0">{abierto ? 'Cerrar' : 'Ver'}</span>
          </button>
          {abierto && <p className="text-sm text-ink whitespace-pre-wrap mt-3 border-t border-border pt-3">{resumen.texto}</p>}
        </div>
      )}
    </section>
  )
}
