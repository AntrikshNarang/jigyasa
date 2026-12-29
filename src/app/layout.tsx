import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { isSupabaseConfigured } from '../server/auth/config'
import { getServerAuthSession } from '../server/auth/supabase'
import { LearningFeedbackToast } from '../ui/canvas/FeedbackToast'
import { Header } from '../ui/shell/Header'
import './globals.css'

export const metadata: Metadata = {
  title: 'Jigyasa · Interactive learning',
  description: 'Explore interactive lessons and set a learning goal in English or Hindi.',
  verification: {
    google: ['9cglCalWkF_Bh-4MWjGfD-sDPEMwAGiLltRptswd1CA'],
  },
}

export default async function Layout({ children }: { children: ReactNode }) {
  const session = await getServerAuthSession()
  const signInAvailable = isSupabaseConfigured()
  return <html lang="en"><body>
    <Header session={session} signInAvailable={signInAvailable} />
    <LearningFeedbackToast />
    {children}
  </body></html>
}
