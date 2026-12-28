import { getServerAuthSession } from '../../server/auth/supabase'
import { getLeaderboard } from '../../server/db/activity'
import { LeaderboardView } from '../../ui/leaderboard/LeaderboardView'

export const metadata = {
  title: 'Leaderboard · Jigyasa',
  description: 'Community learning progress across guided lessons, custom courses, and published courses.',
}

export const dynamic = 'force-dynamic'

export default async function LeaderboardPage() {
  const [session, { entries, dbReady }] = await Promise.all([
    getServerAuthSession(),
    getLeaderboard(50),
  ])

  return (
    <LeaderboardView
      entries={entries}
      dbReady={dbReady}
      currentUserId={session.status === 'authenticated' ? session.userId : null}
    />
  )
}
