'use client'
// Los agentes: modo, topes, última corrida y la corrida de prueba en simulado. Solo el dueño cambia modos y levanta pausas.
import { useState } from 'react'
import { AGENTE, MODO, type J, fecha, hace } from '@/lib/crm'
import { Aviso, Boton, Estado, Marca, campo, rpc, useAccion, useCuenta, useDatos } from '@/components/crm/base'
import { Turno } from './Turno'
import { TablaAdmin } from './Tablas'
import { TABLAS } from './tablas'

const QUE_HACE: Record<string, string> = {
  radar: 'Busca negocios, audita su sitio y deja prospectos listos.',
  correo: 'Envía solo los correos que apruebas, con tope diario y horario.',
  noticias: 'Prepara dos piezas por semana sobre IA y sustentabilidad.',
  diseno: 'Arma las láminas y publica en Instagram y Facebook lo aprobado.',
  linkedin: 'Deja dos borradores por semana y te recuerda a quién comentar.',
  anuncios: 'Lee tu cuenta de anuncios y propone acciones con monto y motivo.',
  jefe: 'Resumen diario, tablero semanal y alarmas.',
  whatsapp: 'Contesta a quien escribe con tu guion, identifica a qué viene y llena su expediente.',
}

function Topes({ a, cuenta, alTerminar }: { a: J; cuenta: string; alTerminar: () => void }) {
  const [topes, setTopes] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries({ ...a.topes, ...a.horarios }).map(([k, v]) => [k, v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)])))
  const accion = useAccion(alTerminar)
  const leer = (original: J, s: string) => {
    if (s === '') return null
    if (typeof original === 'number') return Number(s)
    if (original !== null && typeof original === 'object') return JSON.parse(s)
    return /^-?\d+(\.\d+)?$/.test(s) && original === null && !s.startsWith('0') ? s : s
  }
  const guardar = () => accion.correr(async () => {
    const t: J = {}, h: J = {}
    for (const k of Object.keys(a.topes)) t[k] = leer(a.topes[k], topes[k])
    for (const k of Object.keys(a.horarios)) h[k] = leer(a.horarios[k], topes[k])
    await rpc('crm_agente_ajustes', { p_cuenta: cuenta, p_agente: a.agente, p_topes: t, p_horarios: h })
  })
  return (
    <div className="mt-4 grid sm:grid-cols-2 gap-3">
      {Object.keys(topes).map((k) => (
        <label key={k} className="block font-mono text-2xs uppercase tracking-widest text-muted">
          {k.replace(/_/g, ' ')}
          <input className={campo + ' mt-1 normal-case tracking-normal font-sans'} value={topes[k]} onChange={(e) => setTopes({ ...topes, [k]: e.target.value })} />
        </label>
      ))}
      <div className="sm:col-span-2"><Boton disabled={accion.ocupado} onClick={guardar}>Guardar ajustes</Boton></div>
      {accion.error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{accion.error}</p>}
    </div>
  )
}

function Tarjeta({ a, cuenta, dueno, alTerminar }: { a: J; cuenta: string; dueno: boolean; alTerminar: () => void }) {
  const accion = useAccion(alTerminar)
  const [abierto, setAbierto] = useState(false)
  const [aviso, setAviso] = useState('')
  const cambiar = (modo: string) => {
    if (modo === a.modo) return
    if (modo === 'activo' && !window.confirm(`En activo, ${AGENTE[a.agente]} ejecuta de verdad lo que apruebes. ¿Seguro?`)) return
    accion.correr(() => rpc('crm_agente_modo', { p_cuenta: cuenta, p_agente: a.agente, p_modo: modo }))
  }
  const u = a.ultima
  return (
    <li className="border border-border bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-serif text-2xl text-ink mr-auto">{AGENTE[a.agente] ?? a.agente}</h2>
        <Marca tono={a.modo_efectivo === 'activo' ? 'verde' : a.modo_efectivo === 'apagado' ? 'rojo' : 'gris'}>{MODO[a.modo_efectivo]}</Marca>
        {a.pendientes > 0 && <Marca tono="ink">{a.pendientes} en cola</Marca>}
      </div>
      <p className="text-sm text-muted mt-1">{QUE_HACE[a.agente]}</p>
      {a.modo !== a.modo_efectivo && <p className="text-sm text-etiqueta mt-2">Pediste {MODO[a.modo].toLowerCase()}, pero corre en sombra porque ya hay {`demasiados`} montajes abiertos.</p>}
      <p className="font-mono text-2xs uppercase tracking-widest text-muted mt-3">
        {u ? `Última corrida ${hace(u.inicio)} · ${u.paso} · ${u.resultado}${u.simulado ? ' · simulada' : ''}` : 'Sin corridas'} · Claude este mes: ${Number(a.gasto_mes_usd).toFixed(2)} USD
      </p>
      {u?.resultado === 'error' && <p className="text-sm text-red-700 mt-1">{u.errores?.at(-1)?.mensaje}</p>}
      {dueno && (
        <div className="flex flex-wrap items-center gap-2 mt-4">
          <div className="flex" role="group" aria-label="Modo">
            {(['apagado', 'sombra', 'activo'] as const).map((m) => (
              <button key={m} type="button" disabled={accion.ocupado} onClick={() => cambiar(m)} aria-pressed={a.modo === m}
                className={`border px-3 py-2 text-sm -ml-px first:ml-0 ${a.modo === m ? 'bg-ink text-canvas border-ink' : 'bg-surface text-ink border-border'}`}>{MODO[m]}</button>
            ))}
          </div>
          <Boton tono="linea" disabled={accion.ocupado} onClick={async () => { if (await accion.correr(() => rpc('crm_agente_correr', { p_cuenta: cuenta, p_agente: a.agente }))) setAviso('Corrida simulada en marcha. Lo que deje aparece en la cola marcado como simulado.') }}>Correr en simulado</Boton>
          <button type="button" className="text-sm underline text-muted py-2 px-1" onClick={() => setAbierto((v) => !v)}>{abierto ? 'Cerrar ajustes' : 'Topes y horarios'}</button>
        </div>
      )}
      {aviso && <p className="text-sm text-deep mt-3">{aviso}</p>}
      {accion.error && <p role="alert" className="text-sm text-red-700 mt-3">{accion.error}</p>}
      {abierto && <Topes a={a} cuenta={cuenta} alTerminar={alTerminar} />}
    </li>
  )
}

export function Agentes() {
  const { cuenta } = useCuenta()
  const { datos, error, cargando, recargar } = useDatos<J>(cuenta ? () => rpc('crm_agentes', { p_cuenta: cuenta.id }) : null,
    ['agente_corridas', 'aprobaciones'], 'agentes:' + cuenta?.id)
  const reloj = useAccion(recargar)
  const limpiar = useAccion(recargar)
  return (
    <div className="max-w-3xl">
      {cuenta && <Turno cuenta={cuenta.id} />}
      <Estado cargando={cargando || !cuenta} error={error}>
        {datos && cuenta && (
          <>
            <div className="border border-border bg-foam px-4 py-3 mb-6 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-deep max-w-md">
                {datos.reloj ? 'Reloj encendido: los agentes corren solos en su horario.' : 'Reloj apagado: los agentes solo corren cuando tú lo pides (en simulado).'}
              </p>
              {datos.soy_dueno && <Boton tono="linea" disabled={reloj.ocupado}
                onClick={() => { if (datos.reloj || window.confirm('Con el reloj encendido los agentes trabajan solos en su modo (sombra no envía ni publica, pero sí usa las claves que ya cargaste, como la de Claude). ¿Encender?')) reloj.correr(() => rpc('crm_reloj', { p_cuenta: cuenta.id, p_encendido: !datos.reloj })) }}>
                {datos.reloj ? 'Apagar reloj' : 'Encender reloj'}</Boton>}
            </div>
            {reloj.error && <Aviso tono="error">{reloj.error}</Aviso>}
            <ul className="space-y-4 mb-6">
              {datos.agentes.map((a: J) => <Tarjeta key={a.agente + JSON.stringify(a.topes) + a.modo} a={a} cuenta={cuenta.id} dueno={datos.soy_dueno} alTerminar={recargar} />)}
            </ul>
            {datos.soy_dueno && (
              <p className="text-sm text-muted mb-12">
                <button type="button" className="underline" disabled={limpiar.ocupado}
                  onClick={() => { if (window.confirm('Se borra solo lo que dejaron las corridas simuladas.')) limpiar.correr(() => rpc('crm_limpiar_simulados', { p_cuenta: cuenta.id })) }}>
                  Borrar datos de corridas simuladas</button>
                {limpiar.error && <span className="text-red-700"> {limpiar.error}</span>}
              </p>
            )}
            {TABLAS.filter((t) => t.tabla !== 'bitacora').map((t) => <TablaAdmin key={t.tabla} t={t} cuenta={cuenta.id} />)}
            <p className="font-mono text-2xs uppercase tracking-widest text-muted">Actualizado {fecha(new Date().toISOString())}</p>
          </>
        )}
      </Estado>
    </div>
  )
}
