'use client'
// Captura a mano de las tablas que alimentan a los agentes (búsquedas del radar, temas de noticias, proyectos…).
import { useState } from 'react'
import type { J } from '@/lib/crm'
import { Boton, Estado, campo, rpc, useAccion, useDatos } from '@/components/crm/base'

export interface Campo { clave: string; etiqueta: string; tipo?: 'texto' | 'largo' | 'si_no' | 'numero' | 'fecha' | 'lista'; opciones?: string[]; ayuda?: string }
export interface Tabla { tabla: string; titulo: string; ayuda?: string; campos: Campo[]; nuevo?: J }

const mostrar = (c: Campo, v: J) => c.tipo === 'si_no' ? (v ? 'Sí' : 'No') : Array.isArray(v) ? v.join(', ') : String(v ?? '')

function Fila({ t, cuenta, fila, alTerminar, alCancelar }: { t: Tabla; cuenta: string; fila: J; alTerminar: () => void; alCancelar: () => void }) {
  const [v, setV] = useState<J>(fila)
  const accion = useAccion(alTerminar)
  const guardar = () => accion.correr(async () => {
    const limpio: J = { id: v.id }
    for (const c of t.campos) {
      const x = v[c.clave]
      limpio[c.clave] = c.tipo === 'lista' ? (Array.isArray(x) ? x : String(x ?? '').split(',').map((s) => s.trim()).filter(Boolean))
        : c.tipo === 'numero' ? (x === '' || x == null ? null : Number(x)) : c.tipo === 'si_no' ? Boolean(x) : (x === '' ? null : x ?? null)
    }
    await rpc('crm_admin_guardar', { p_cuenta: cuenta, p_tabla: t.tabla, p_fila: limpio })
  })
  return (
    <div className="border border-ink/25 bg-surface p-4 space-y-3">
      {t.campos.map((c) => (
        <label key={c.clave} className="block font-mono text-2xs uppercase tracking-widest text-muted">
          {c.etiqueta}
          {c.tipo === 'si_no'
            ? <input type="checkbox" className="ml-3 align-middle h-5 w-5" checked={Boolean(v[c.clave])} onChange={(e) => setV({ ...v, [c.clave]: e.target.checked })} />
            : c.opciones
              ? <select className={campo + ' mt-2 normal-case tracking-normal font-sans'} value={v[c.clave] ?? ''} onChange={(e) => setV({ ...v, [c.clave]: e.target.value })}>
                  <option value="">—</option>{c.opciones.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              : c.tipo === 'largo'
                ? <textarea rows={3} className={campo + ' mt-2 normal-case tracking-normal font-sans'} value={v[c.clave] ?? ''} onChange={(e) => setV({ ...v, [c.clave]: e.target.value })} />
                : <input type={c.tipo === 'numero' ? 'number' : c.tipo === 'fecha' ? 'date' : 'text'} className={campo + ' mt-2 normal-case tracking-normal font-sans'}
                    value={Array.isArray(v[c.clave]) ? v[c.clave].join(', ') : v[c.clave] ?? ''} onChange={(e) => setV({ ...v, [c.clave]: e.target.value })} />}
          {c.ayuda && <span className="block mt-1 normal-case tracking-normal font-sans text-sm">{c.ayuda}</span>}
        </label>
      ))}
      <div className="flex gap-2">
        <Boton disabled={accion.ocupado} onClick={guardar}>Guardar</Boton>
        <Boton tono="linea" onClick={alCancelar}>Cancelar</Boton>
      </div>
      {accion.error && <p role="alert" className="text-sm text-red-700">{accion.error}</p>}
    </div>
  )
}

export function TablaAdmin({ t, cuenta }: { t: Tabla; cuenta: string }) {
  const { datos, error, cargando, recargar } = useDatos<J[]>(() => rpc('crm_admin_lista', { p_cuenta: cuenta, p_tabla: t.tabla }), [t.tabla], `admin:${t.tabla}:${cuenta}`)
  const [abierta, setAbierta] = useState<string | null>(null)
  return (
    <section className="mb-10">
      <div className="flex items-end justify-between gap-3 mb-2">
        <h2 className="font-serif text-2xl text-ink">{t.titulo}</h2>
        <Boton tono="linea" onClick={() => setAbierta('nueva')}>Agregar</Boton>
      </div>
      {t.ayuda && <p className="text-sm text-muted mb-3">{t.ayuda}</p>}
      {abierta === 'nueva' && <Fila t={t} cuenta={cuenta} fila={t.nuevo ?? {}} alTerminar={() => { setAbierta(null); recargar() }} alCancelar={() => setAbierta(null)} />}
      <Estado cargando={cargando} error={error} vacio={datos?.length === 0 && 'Todavía no hay nada.'}>
        <ul className="divide-y divide-border border-y border-border">
          {(datos ?? []).map((f) => abierta === f.id
            ? <li key={f.id} className="py-3"><Fila t={t} cuenta={cuenta} fila={f} alTerminar={() => { setAbierta(null); recargar() }} alCancelar={() => setAbierta(null)} /></li>
            : (
              <li key={f.id} className="py-3 flex items-start justify-between gap-3">
                <p className="text-sm text-ink min-w-0 break-words">
                  {t.campos.map((c) => mostrar(c, f[c.clave])).filter(Boolean).slice(0, 4).join(' · ')}
                </p>
                <button type="button" className="text-sm underline text-muted shrink-0 py-1" onClick={() => setAbierta(f.id)}>Editar</button>
              </li>
            ))}
        </ul>
      </Estado>
    </section>
  )
}
