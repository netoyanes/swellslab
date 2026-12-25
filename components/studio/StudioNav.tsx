'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { FLAGS } from '@/lib/flags'
import { NotificationCenter } from '@/components/NotificationCenter'

// Una sola barra: lo que se hace cada día, en el orden en que se hace.
export const SECCIONES = [
  { label: 'Hoy', href: '/studio', exact: true },
  { label: 'Oportunidades', href: '/studio/crm', exact: true, tambien: '/studio/crm/oportunidades' },
  { label: 'Bandeja', href: '/studio/crm/bandeja' },
  { label: 'Cola', href: '/admin/cola' },
  { label: 'Publicar', href: '/studio/crm/publicar' },
  { label: 'Resultados', href: '/studio/crm/resultados' },
  { label: 'Contactos', href: '/studio/crm/contactos' },
  { label: 'Conexiones', href: '/studio/crm/conexiones' },
  { label: 'Agentes', href: '/admin/agentes' },
  { label: 'Bitácora', href: '/admin', exact: true },
] as const

export const seccionActiva = (pathname: string) =>
  SECCIONES.find((s) => ('exact' in s && s.exact ? pathname === s.href : pathname.startsWith(s.href)) || ('tambien' in s && pathname.startsWith(s.tambien)))

export function StudioNav() {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const activa = seccionActiva(pathname)?.href

  async function signOut() {
    await createClient().auth.signOut()
    window.location.href = '/login'
  }

  return (
    <>
      <header className="fixed top-0 inset-x-0 z-40 h-14 bg-ink text-canvas">
        <div className="max-w-screen-xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-6">
          <div className="flex items-center gap-8 min-w-0 h-full">
            <Link href="/studio" className="font-display text-2xl leading-none text-canvas shrink-0">Swells</Link>
            <nav aria-label="Secciones" className="hidden lg:flex items-stretch gap-5 h-full">
              {SECCIONES.map(({ label, href }) => (
                <Link key={href} href={href} aria-current={activa === href ? 'page' : undefined}
                  className={['flex items-center text-sm border-b-2 pt-0.5 transition-colors',
                    activa === href ? 'text-canvas border-coral' : 'text-canvas/65 border-transparent hover:text-canvas'].join(' ')}>
                  {label}
                </Link>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-4">
            {FLAGS.notifications && <NotificationCenter dark />}
            <button onClick={signOut} className="hidden lg:block text-sm text-canvas/65 hover:text-canvas transition-colors">Salir</button>
            <button onClick={() => setOpen((v) => !v)} className="lg:hidden flex flex-col justify-center gap-1.5 w-11 h-11 items-center" aria-label="Menú" aria-expanded={open}>
              <span className={['block h-px w-6 bg-canvas transition-all', open ? 'rotate-45 translate-y-[3.5px]' : ''].join(' ')} />
              <span className={['block h-px w-6 bg-canvas transition-all', open ? 'opacity-0' : ''].join(' ')} />
              <span className={['block h-px w-6 bg-canvas transition-all', open ? '-rotate-45 -translate-y-[3.5px]' : ''].join(' ')} />
            </button>
          </div>
        </div>
      </header>

      {open && (
        <div className="fixed inset-0 z-30 lg:hidden bg-ink/40" onClick={() => setOpen(false)}>
          <nav aria-label="Secciones" className="absolute top-14 inset-x-0 bg-ink py-2 px-6 flex flex-col" onClick={(e) => e.stopPropagation()}>
            {SECCIONES.map(({ label, href }) => (
              <Link key={href} href={href} onClick={() => setOpen(false)}
                className={['py-3.5 text-base border-b border-white/10', activa === href ? 'text-canvas' : 'text-canvas/65'].join(' ')}>
                {activa === href && <span aria-hidden className="inline-block w-1.5 h-1.5 rounded-full bg-coral mr-3 align-middle" />}{label}
              </Link>
            ))}
            <button onClick={signOut} className="py-3.5 text-base text-canvas/65 text-left">Salir</button>
          </nav>
        </div>
      )}
    </>
  )
}
