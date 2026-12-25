'use client'
import { useState } from 'react'
import Link from 'next/link'
import { CANAL, ERROR_RESPUESTA, ESTADO_CONV, ESTADO_MSJ, type J, fecha, hace } from '@/lib/crm'
import { Aviso, Boton, Estado, Marca, Volver, campo, rpc, useAccion, useCuenta, useDatos } from './base'

/** Las RPC de escritura devuelven {ok} o {error: clave}. Convierte la clave en una frase. */
export async function decidir(aprobacion: string, aprobar: boolean, texto?: string) {
  const r = await rpc<J>('crm_decidir', { p_aprobacion: aprobacion, p_aprobar: aprobar, p_texto: texto ?? null })
  if (r?.error) throw new Error(ERROR_RESPUESTA[r.error] ?? r.error)
}

export function Bandeja() {
  const { cuenta } = useCuenta()
  const [filtro, setFiltro] = useState('todas')
  const { datos, error, cargando } = useDatos<J[]>(cuenta ? () => rpc('crm_bandeja', { p_cuenta: cuenta.id }) : null,
    ['conversaciones', 'mensajes', 'aprobaciones'], 'bandeja:' + cuenta?.id)
  const lista = (datos ?? []).filter((v) => filtro === 'todas' || v.estado === filtro || (filtro === 'pendientes' && v.pendientes > 0))
  return (
    <>
      <div className="flex flex-wrap gap-5 mb-6">
        {[['todas', 'Todas'], ['espera_persona', 'Esperan a una persona'], ['pendientes', 'Con borrador por aprobar'], ['abierta', 'Abiertas'], ['cerrada', 'Cerradas']].map(([k, n]) => (
          <button key={k} onClick={() => setFiltro(k)} className={`font-mono text-2xs uppercase tracking-widest ${filtro === k ? 'text-ink underline underline-offset-4' : 'text-muted hover:text-ink'}`}>{n}</button>
        ))}
      </div>
      <Estado cargando={cargando || !cuenta} error={error} vacio={lista.length === 0 && 'No hay conversaciones aquí.'}>
        <ul className="border border-border divide-y divide-border bg-surface">
          {lista.map((v) => (
            <li key={v.id}>
              <Link href={`/studio/crm/bandeja/${v.id}`} className="block py-4 px-4 hover:bg-canvas transition-colors">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm text-ink">{v.contacto.nombre} {v.contacto.baja && <Marca tono="rojo">Baja</Marca>}</span>
                  <span className="flex flex-wrap gap-2 items-center">
                    {v.pendientes > 0 && <Marca tono="ink">Por aprobar</Marca>}
                    {v.estado !== 'abierta' && <Marca tono={v.estado === 'espera_persona' ? 'rojo' : 'gris'}>{ESTADO_CONV[v.estado]}</Marca>}
                    <span className="font-mono text-2xs uppercase tracking-widest text-muted">{CANAL[v.canal]} · {v.tipo} · {hace(v.fecha)}</span>
                  </span>
                </div>
                {v.ultimo && <p className="text-sm text-muted mt-1 truncate">{v.ultimo.direccion === 'saliente' ? 'Tú: ' : ''}{v.ultimo.texto || '(sin texto)'}</p>}
              </Link>
            </li>
          ))}
        </ul>
      </Estado>
    </>
  )
}

export function Conversacion({ id }: { id: string }) {
  const { datos, error, cargando, recargar } = useDatos<J>(() => rpc('crm_conversacion', { p_id: id }), ['mensajes', 'conversaciones', 'aprobaciones'], 'conv:' + id)
  const accion = useAccion(recargar)
  const [texto, setTexto] = useState('')
  const [edicion, setEdicion] = useState<Record<string, string>>({})
  const v = datos?.conversacion, k = datos?.contacto
  const puede = v && !k?.baja && v.ventana_abierta

  async function responder() {
    const ok = await accion.correr(async () => {
      const r = await rpc<J>('crm_responder', { p_conversacion: id, p_texto: texto })
      if (r?.error) throw new Error(ERROR_RESPUESTA[r.error] ?? r.error)
    })
    if (ok) setTexto('')
  }

  return (
    <>
      <Volver href="/studio/crm/bandeja">Bandeja</Volver>
      <Estado cargando={cargando} error={error} vacio={!cargando && !v && 'No existe o no tienes acceso.'}>
        {v && (
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
              <div>
                <Link href={`/studio/crm/contactos/${k.id}`} className="font-display text-3xl text-ink font-light hover:opacity-70">{k.nombre}</Link>
                <p className="font-mono text-2xs uppercase tracking-widest text-muted mt-2">
                  {CANAL[v.canal]} · {v.tipo}{v.ficha ? ` · ficha ${v.ficha}` : ''} · seguimientos {v.seguimientos} de 2
                </p>
              </div>
              <select aria-label="Estado" value={v.estado} disabled={accion.ocupado} className="border border-border bg-surface px-3 py-2 text-sm"
                onChange={(e) => accion.correr(() => rpc('crm_estado_conversacion', { p_conversacion: id, p_estado: e.target.value }))}>
                {Object.entries(ESTADO_CONV).map(([c, n]) => <option key={c} value={c}>{n}</option>)}
              </select>
            </div>
            {k.baja && <Aviso tono="error">{ERROR_RESPUESTA.baja}</Aviso>}
            {!k.baja && !v.ventana_abierta && <Aviso>{ERROR_RESPUESTA.vencida}</Aviso>}
            {puede && <Aviso>Puedes contestar hasta el {fecha(v.ventana_hasta)}.</Aviso>}
            {accion.error && <Aviso tono="error">{accion.error}</Aviso>}

            <ul className="space-y-4 mb-8">
              {(datos.mensajes ?? []).filter((m: J) => m.estado !== 'descartado' || m.error).map((m: J) => {
                const mio = m.direccion === 'saliente'
                const borrador = m.aprobacion && m.estado === 'borrador'
                return (
                  <li key={m.id} className={`flex ${mio ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[85%] border p-3 ${mio ? (borrador ? 'border-ink border-dashed bg-surface' : 'border-border bg-surface') : 'border-border bg-canvas'} ${m.estado === 'descartado' ? 'opacity-50' : ''}`}>
                      {borrador ? (
                        <>
                          <p className="font-mono text-2xs uppercase tracking-widest text-muted mb-2">Borrador del asistente{m.aprobacion.motivo ? ` · ${m.aprobacion.motivo}` : ''}</p>
                          <textarea rows={4} className={campo} value={edicion[m.id] ?? m.texto} onChange={(e) => setEdicion({ ...edicion, [m.id]: e.target.value })} />
                          <div className="flex flex-wrap gap-3 mt-3">
                            <Boton disabled={accion.ocupado} onClick={() => accion.correr(() => decidir(m.aprobacion.id, true, edicion[m.id] ?? m.texto))}>Aprobar y enviar</Boton>
                            <Boton tono="linea" disabled={accion.ocupado} onClick={() => accion.correr(() => decidir(m.aprobacion.id, false))}>Descartar</Boton>
                          </div>
                          {m.aprobacion.vence_en && <p className="text-2xs text-muted mt-2">Vence {fecha(m.aprobacion.vence_en)}</p>}
                        </>
                      ) : (
                        <p className="text-sm text-ink whitespace-pre-wrap">{m.texto || '(sin texto)'}</p>
                      )}
                      {Array.isArray(m.adjuntos) && m.adjuntos.length > 0 && <p className="text-2xs text-muted mt-1">Mandó {m.adjuntos.length} archivo(s)</p>}
                      <p className="font-mono text-2xs uppercase tracking-widest text-muted mt-2">
                        {mio ? ({ ia: 'Asistente', persona: 'Equipo', sistema: 'Sistema' } as J)[m.autor] ?? m.autor : k.nombre} · {fecha(m.fecha)}
                        {mio && !borrador ? ` · ${ESTADO_MSJ[m.estado] ?? m.estado}` : ''}
                      </p>
                      {m.error && <p className="text-2xs text-red-700 mt-1">{m.error}</p>}
                    </div>
                  </li>
                )
              })}
            </ul>

            <label className="block font-mono text-2xs uppercase tracking-widest text-muted mb-2">Responder tú</label>
            <textarea rows={3} className={campo} value={texto} onChange={(e) => setTexto(e.target.value)} disabled={!puede} maxLength={1000}
              placeholder={puede ? 'Sale a tu nombre, sin pasar por el asistente.' : 'No se puede contestar esta conversación ahora.'} />
            <Boton className="mt-3" disabled={!puede || accion.ocupado || !texto.trim()} onClick={responder}>Enviar</Boton>
          </div>
        )}
      </Estado>
    </>
  )
}
