export default function LeaderboardLoading() {
  return (
    <main
      role="status"
      aria-label="Loading leaderboard"
      className="mx-auto max-w-[1040px] space-y-6 px-5 pb-16 pt-8"
    >
      <span className="sr-only">Loading community leaderboard…</span>
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
        <div className="space-y-2.5">
          <div className="h-9 w-64 animate-pulse rounded bg-surface-muted" />
          <div className="h-4 w-full max-w-lg animate-pulse rounded bg-surface-muted" />
        </div>
        <div className="h-11 w-36 animate-pulse rounded-control bg-surface-muted" />
      </div>

      <div className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface">
        {[0, 1, 2, 3, 4].map(i => (
          <div key={i} className="flex items-center justify-between gap-4 px-4 py-4">
            <div className="flex items-center gap-3">
              <div className="h-5 w-8 animate-pulse rounded bg-surface-muted" />
              <div className="h-8 w-8 animate-pulse rounded-full bg-surface-muted" />
              <div className="h-5 w-36 animate-pulse rounded bg-surface-muted" />
            </div>
            <div className="h-5 w-20 animate-pulse rounded bg-surface-muted" />
          </div>
        ))}
      </div>
    </main>
  )
}
