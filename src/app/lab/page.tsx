import { isSupabaseConfigured } from '../../server/auth/config'
import { resolveEffectivePageSession } from '../../server/auth/supabase'
import { LabDemo } from '../../ui/canvas/LabDemo'

export const metadata = {
  title: 'Jigyasa · Interactive Visual Lab',
  description: 'Explore interactive simulations and multi-subject visual learning components.',
}

export default async function LabPage() {
  const session = await resolveEffectivePageSession()
  const signInAvailable = isSupabaseConfigured()
  return <LabDemo initialSession={session} signInAvailable={signInAvailable} />
}
