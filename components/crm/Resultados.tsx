'use client'
import { useState } from 'react'
import { CANAL, type J, fecha } from '@/lib/crm'
import { Aviso, Boton, Estado, Titulo, rpc, useAccion, useCuenta, useDatos } from './base'

const n = (v: number | null | undefined) => (v == null ? '—' : new Intl.NumberFormat('es-MX').format(v))
const PERIODOS = [[30, '30 días'], [90, '90 días'], [365, 'Un año']] as const
const MEDIDAS = [['publicadas', 'Publicaciones'], ['interacciones', 'Interacciones'], ['alcance', 'Alcance']] as const
const semana = (v: string) => new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(v + 'T00:00:00Z'))

/** Cambio contra el periodo anterior, dicho con flecha y palabras (no solo con color). */
function Cambio({ ahora, antes, dias }: { ahora: number | null; antes: number | null; dias: number }) {
  if (ahora == null || antes == null || antes === 0) return <p className="mt-2 text-sm text-muted">Sin periodo anterior para comparar</p>
  const d = Math.round((100 * (ahora - antes)) / antes)
  return <p className="mt-2 text-sm text-muted"><span className="text-ink">{d > 0 ? '↑' : d < 0 ? '↓' : '='} {Math.abs(d)}%</span> contra los {dias} días anteriores</p>
}

function Cifra({ titulo, valor, nota, children }: { titulo: string; valor: string; nota?: string; children?: React.ReactNode }) {
  return (
    <li className="border border-border bg-surface p-6">
      <p className="font-mono text-2xs uppercase tracking-widest text-muted">{titulo}</p>
      <p className="mt-3 font-display text-5xl leading-none text-ink tabular-nums">{valor}</p>
      {children}
      {nota && <p className="mt-2 text-sm text-muted">{nota}</p>}
    </li>
  )
}

/** Barras por semana: una sola medida a la vez, un solo eje. */
function PorSemana({ filas }: { filas: J[] }) {
  const [medida, setMedida] = useState<(typeof MEDIDAS)[number][0]>('publicadas')
  const [sobre, setSobre] = useState<number | null>(null)
  const max = Math.max(1, ...filas.map((f) => f[medida] ?? 0))
  const cada = Math.ceil(filas.length / 8)
  const nombre = MEDIDAS.find((m) => m[0] === medida)![1]
  const f = sobre != null ? filas[sobre] : null
  return (
    <section className="mb-14" data-grafica>
      <Titulo extra={
        <div role="group" aria-label="Medida" className="flex border border-border">
          {MEDIDAS.map(([k, t]) => (
            <button key={k} type="button" aria-pressed={medida === k} onClick={() => setMedida(k)}
              className={`px-3.5 py-2 text-sm transition-colors ${medida === k ? 'bg-ink text-canvas' : 'bg-surface text-muted hover:text-ink'}`}>{t}</button>
          ))}
        </div>}>Por semana</Titulo>
      <div className="border border-border bg-surface p-5 sm:p-6">
        <p className="text-sm text-muted h-5" aria-live="polite">
          {f ? <><span className="text-ink">{n(f[medida])}</span> {nombre.toLowerCase()} · semana del {semana(f.semana)}</> : `Máximo de una semana: ${n(max)}`}
        </p>
        <div className="mt-4 flex items-end gap-[2px] h-44 border-b border-border" onMouseLeave={() => setSobre(null)}>
          {filas.map((x, i) => (
            <button key={x.semana} type="button" onMouseEnter={() => setSobre(i)} onFocus={() => setSobre(i)} onBlur={() => setSobre(null)}
              aria-label={`Semana del ${semana(x.semana)}: ${n(x[medida])} ${nombre.toLowerCase()}`}
              className="group flex-1 h-full flex items-end justify-center min-w-0">
              <span className={`block w-full max-w-10 rounded-t ${sobre === i ? 'bg-deep' : 'bg-sea'}`}
                style={{ height: x[medida] ? `max(3px, ${(100 * x[medida]) / max}%)` : 0 }} />
            </button>
          ))}
        </div>
        <div className="flex gap-[2px] mt-2" aria-hidden>
          {filas.map((x, i) => <span key={x.semana} className="flex-1 min-w-0 text-center font-mono text-2xs text-muted whitespace-nowrap overflow-visible">{i % cada === 0 ? semana(x.semana) : ''}</span>)}
        </div>
        <table className="sr-only">
          <caption>{nombre} por semana</caption>
          <thead><tr><th>Semana</th><th>{nombre}</th></tr></thead>
          <tbody>{filas.map((x) => <tr key={x.semana}><td>{semana(x.semana)}</td><td>{x[medida]}</td></tr>)}</tbody>
        </table>
      </div>
    </section>
  )
}

export function Resultados() {
  const { cuenta } = useCuenta()
  const [dias, setDias] = useState<number>(30)
  const id = cuenta?.id
  const { datos: r, error, cargando, recargar } = useDatos<J>(id ? () => rpc('crm_resultados', { p_cuenta: id, p_dias: dias }) : null, ['publicaciones'], `res:${id}:${dias}`)
  const accion = useAccion()
  const [pedido, setPedido] = useState(false)
  async function actualizar() {
    if (await accion.correr(() => rpc('crm_actualizar_resultados', { p_cuenta: id }))) { setPedido(true); setTimeout(recargar, 8000) }
  }
  const a = r?.actual, b = r?.anterior
  const faltaAlcance = a && a.publicadas > 0 && a.con_datos > 0 && a.con_alcance < a.publicadas

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div role="group" aria-label="Periodo" className="flex border border-border">
          {PERIODOS.map(([d, t]) => (
            <button key={d} type="button" aria-pressed={dias === d} onClick={() => setDias(d)}
              className={`px-4 py-2.5 text-sm transition-colors ${dias === d ? 'bg-ink text-canvas' : 'bg-surface text-muted hover:text-ink'}`}>{t}</button>
          ))}
        </div>
        <div className="flex items-center gap-4">
          <span className="text-sm text-muted">{r?.actualizado_en ? `Datos de Meta al ${fecha(r.actualizado_en)}` : 'Aún sin datos de Meta'}</span>
          <Boton tono="linea" disabled={accion.ocupado || !id} onClick={actualizar}>Actualizar</Boton>
        </div>
      </div>
      {accion.error && <Aviso tono="error">{accion.error}</Aviso>}
      {pedido && <Aviso tono="ok">Pedido a Meta. Los números se ponen al día en unos segundos.</Aviso>}
      <Estado cargando={cargando || !cuenta} error={error}>
        {r && <>
          {faltaAlcance && <Aviso>Meta entregó me gusta y comentarios, pero no el alcance de {a.publicadas - a.con_alcance} publicaciones. Falta dar a la app los permisos de estadísticas y volver a conectar en Conexiones.</Aviso>}
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-14">
            <Cifra titulo="Publicaciones" valor={n(a.publicadas)}><Cambio ahora={a.publicadas} antes={b.publicadas} dias={r.dias} /></Cifra>
            <Cifra titulo="Alcance" valor={a.con_alcance ? n(a.alcance) : '—'} nota={a.con_alcance ? undefined : 'Sin dato de Meta todavía'}>
              {a.con_alcance > 0 && <Cambio ahora={a.alcance} antes={b.con_alcance ? b.alcance : null} dias={r.dias} />}</Cifra>
            <Cifra titulo="Interacciones" valor={a.con_datos ? n(a.interacciones) : '—'} nota={a.con_datos ? undefined : 'Sin dato de Meta todavía'}>
              {a.con_datos > 0 && <Cambio ahora={a.interacciones} antes={b.con_datos ? b.interacciones : null} dias={r.dias} />}</Cifra>
            <Cifra titulo="Tasa de interacción" valor={a.tasa == null ? '—' : `${a.tasa}%`} nota="Interacciones entre alcance" />
          </ul>

          <PorSemana filas={r.por_semana ?? []} />

          <div className="grid gap-12 lg:grid-cols-3 mb-14">
            <section>
              <Titulo>Por red</Titulo>
              {r.por_red.length === 0 ? <p className="text-sm text-muted">Nada publicado en este periodo.</p> : (
                <table className="w-full border border-border bg-surface text-sm">
                  <thead><tr className="text-left font-mono text-2xs uppercase tracking-widest text-muted border-b border-border">
                    <th className="px-4 py-3 font-normal">Red</th><th className="px-4 py-3 font-normal text-right">Publ.</th><th className="px-4 py-3 font-normal text-right">Alcance</th><th className="px-4 py-3 font-normal text-right">Interac.</th></tr></thead>
                  <tbody className="divide-y divide-border">{r.por_red.map((x: J) => (
                    <tr key={x.red}><td className="px-4 py-3 text-ink">{CANAL[x.red] ?? x.red}</td><td className="px-4 py-3 text-right tabular-nums">{n(x.publicadas)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{x.alcance ? n(x.alcance) : '—'}</td><td className="px-4 py-3 text-right tabular-nums">{n(x.interacciones)}</td></tr>))}</tbody>
                </table>)}
            </section>
            <section>
              <Titulo>Seguidores</Titulo>
              {r.seguidores.length === 0 ? <p className="text-sm text-muted">Se empieza a registrar con la primera lectura de Meta.</p> : (
                <ul className="border border-border bg-surface divide-y divide-border">{r.seguidores.map((s: J) => (
                  <li key={s.red + s.nombre} className="px-4 py-3 flex items-baseline justify-between gap-3 text-sm">
                    <span className="text-ink">{CANAL[s.red] ?? s.red} <span className="text-muted">{s.nombre}</span></span>
                    <span className="tabular-nums text-ink">{n(s.ahora)}{s.antes != null && s.ahora !== s.antes && <span className="text-muted"> ({s.ahora > s.antes ? '+' : ''}{n(s.ahora - s.antes)} desde {fecha(s.desde, false)})</span>}</span>
                  </li>))}</ul>)}
            </section>
            <section>
              <Titulo>Lo que llegó al negocio</Titulo>
              <ul className="border border-border bg-surface divide-y divide-border text-sm">
                {[['Conversaciones nuevas', r.respuesta.conversaciones], ['Mensajes y comentarios recibidos', r.respuesta.mensajes], ['Oportunidades nuevas', r.respuesta.oportunidades]].map(([t, v]) => (
                  <li key={t} className="px-4 py-3 flex justify-between gap-3"><span className="text-ink">{t}</span><span className="tabular-nums text-ink">{n(v as number)}</span></li>))}
              </ul>
              <p className="mt-2 text-sm text-muted">En el mismo periodo. No prueba que una publicación las causó.</p>
            </section>
          </div>

          <section>
            <Titulo extra={<span className="text-sm text-muted">Programadas: {n(r.programadas)}{r.con_error > 0 && ` · Con error: ${n(r.con_error)}`}</span>}>Publicaciones, de mayor a menor interacción</Titulo>
            {r.piezas.length === 0 ? <p className="text-sm text-muted">Nada publicado en este periodo. Lo que salga desde Publicar aparece aquí con sus números.</p> : (
              <div className="overflow-x-auto border border-border bg-surface">
                <table className="w-full text-sm min-w-[720px]" data-piezas>
                  <thead><tr className="text-left font-mono text-2xs uppercase tracking-widest text-muted border-b border-border">
                    {['Publicación', 'Red', 'Salió'].map((t) => <th key={t} className="px-4 py-3 font-normal">{t}</th>)}
                    {['Alcance', 'Me gusta', 'Coment.', 'Compart.', 'Guard.', 'Total'].map((t) => <th key={t} className="px-4 py-3 font-normal text-right">{t}</th>)}</tr></thead>
                  <tbody className="divide-y divide-border">{r.piezas.map((p: J, i: number) => (
                    <tr key={i}>
                      <td className="px-4 py-3 text-ink">{p.enlace ? <a href={p.enlace} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-sea">{p.tema}</a> : p.tema}</td>
                      <td className="px-4 py-3 text-muted">{CANAL[p.red] ?? p.red}</td><td className="px-4 py-3 text-muted whitespace-nowrap">{fecha(p.publicada_en, false)}</td>
                      {[p.alcance, p.me_gusta, p.comentarios, p.compartidos, p.guardados].map((v, k) => <td key={k} className="px-4 py-3 text-right tabular-nums">{n(v)}</td>)}
                      <td className="px-4 py-3 text-right tabular-nums text-ink font-medium">{p.con_datos ? n(p.interacciones) : '—'}</td>
                    </tr>))}</tbody>
                </table>
              </div>)}
          </section>
        </>}
      </Estado>
    </>
  )
}
