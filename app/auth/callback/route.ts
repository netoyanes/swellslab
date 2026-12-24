import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse, type NextRequest } from 'next/server'

import { SOLO_ROL } from '@/lib/roles'

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const code = searchParams.get('code')
  const pedido = searchParams.get('next') ?? '/'
  const next = pedido.startsWith('/') && !pedido.startsWith('//') ? pedido : '/'

  if (code) {
    const cookieStore = await cookies()
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() { return cookieStore.getAll() },
          setAll(cookiesToSet: { name: string; value: string; options?: Record<string, unknown> }[]) {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options as Parameters<typeof cookieStore.set>[2]),
            )
          },
        },
      },
    )
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) {
      // Por ahora solo entra el usuario master. Cualquier otra cuenta se cierra aquí mismo.
      const { data: { user } } = await supabase.auth.getUser()
      const { data } = user
        ? await supabase.from('profiles').select('role').eq('id', user.id).single()
        : { data: null }
      if (SOLO_ROL && (data as { role?: string } | null)?.role !== SOLO_ROL) {
        await supabase.auth.signOut()
        return NextResponse.redirect(new URL('/login?error=acceso', request.url))
      }
      return NextResponse.redirect(new URL(next, request.url))
    }
  }

  return NextResponse.redirect(new URL('/login?error=auth', request.url))
}
