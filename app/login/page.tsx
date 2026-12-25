'use client'

import { Suspense, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

const AVISOS: Record<string, string> = {
  acceso: 'Esa cuenta de Google no tiene acceso a este portal.',
  auth: 'No se pudo iniciar sesión. Intenta de nuevo.',
}

function Entrada() {
  const params = useSearchParams()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(AVISOS[params.get('error') ?? ''] ?? null)

  async function entrar() {
    setLoading(true)
    setError(null)
    const next = params.get('next')
    const destino = next && next.startsWith('/') && !next.startsWith('//') ? next : '/'
    const { error } = await createClient().auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(destino)}`,
        queryParams: { prompt: 'select_account' },
      },
    })
    if (error) {
      setError(`No se pudo abrir Google: ${error.message}`)
      setLoading(false)
    }
  }

  // Respaldo por si Google falla: la contraseña del usuario master. El servidor aplica el mismo candado.
  const router = useRouter()
  const [conClave, setConClave] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  async function entrarConClave(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    const { error } = await createClient().auth.signInWithPassword({ email, password })
    if (error) { setError(`No se pudo entrar: ${error.message}`); setLoading(false); return }
    router.push('/')
    router.refresh()
  }
  const field = 'w-full bg-transparent border-b border-border pb-3 text-base text-ink placeholder:text-muted/60 outline-none focus:border-ink transition-colors'

  return (
    <div className="space-y-5">
      <button type="button" onClick={entrar} disabled={loading}
        className="w-full py-3.5 bg-coral text-ink text-sm font-medium hover:brightness-95 disabled:opacity-40 transition-colors">
        {loading ? 'Abriendo Google…' : 'Entrar con Google'}
      </button>
      {error && <p role="alert" className="text-sm text-red-700 text-center">{error}</p>}
      {conClave ? (
        <form onSubmit={entrarConClave} className="space-y-5 pt-6">
          <input type="email" aria-label="Correo electrónico" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" placeholder="tu@correo.com" className={field} />
          <input type="password" aria-label="Contraseña" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" placeholder="Contraseña" className={field} />
          <button type="submit" disabled={loading || !email || !password} className="w-full py-3.5 border border-ink/25 text-ink text-sm font-medium disabled:opacity-40">Entrar con contraseña</button>
        </form>
      ) : (
        <button type="button" onClick={() => setConClave(true)} className="w-full text-center text-sm text-muted hover:text-ink transition-colors">
          Usar contraseña
        </button>
      )}
    </div>
  )
}

export default function LoginPage() {
  return (
    <main className="min-h-screen bg-canvas flex flex-col items-center justify-center px-6">
      <div className="w-full max-w-sm animate-fade-up">
        <div className="mb-12 text-center">
          <p className="font-display text-6xl leading-none text-ink">Swells</p>
          <p className="mt-4 font-mono text-2xs uppercase tracking-widest text-muted">Portal de operación</p>
        </div>
        <Suspense><Entrada /></Suspense>
      </div>
    </main>
  )
}
