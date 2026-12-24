import { createClient } from '@/lib/supabase/server'
import { isStudioRole } from '@/lib/roles'
import type { Profile } from '@/lib/supabase/types'

// Resolves the current user's profile (role + client_id) server-side.
// Returns null when unauthenticated.
export async function getProfile(): Promise<Profile | null> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return null

    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single()

    return (data as Profile | null) ?? null
  } catch {
    return null
  }
}

// Server actions are public endpoints: middleware and layouts do NOT protect
// them. Call this first in every studio action.
export async function requireStudio(): Promise<Profile> {
  const profile = await getProfile()
  if (!profile || !isStudioRole(profile.role)) throw new Error('unauthorized')
  return profile
}
