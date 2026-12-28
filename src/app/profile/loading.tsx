export default function ProfileLoading() {
  return (
    <main
      role="status"
      aria-label="Loading profile"
      className="mx-auto max-w-[1120px] space-y-8 px-5 pb-16 pt-8"
    >
      <span className="sr-only">Loading learner profile…</span>
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6">
        <div className="flex items-center gap-4">
          <div className="h-14 w-14 animate-pulse rounded-full bg-surface-muted" />
          <div className="space-y-2">
            <div className="h-8 w-48 animate-pulse rounded bg-surface-muted" />
            <div className="h-4 w-64 animate-pulse rounded bg-surface-muted" />
          </div>
        </div>
        <div className="flex gap-2.5">
          <div className="h-11 w-40 animate-pulse rounded-control bg-surface-muted" />
          <div className="h-11 w-32 animate-pulse rounded-control bg-surface-muted" />
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_330px] lg:items-start">
        <div className="space-y-6">
          {[0, 1].map(i => (
            <div key={i} className="space-y-3">
              <div className="h-7 w-44 animate-pulse rounded bg-surface-muted" />
              <div className="space-y-3 rounded-card border border-border bg-surface p-5">
                <div className="h-5 w-2/3 animate-pulse rounded bg-surface-muted" />
                <div className="h-4 w-1/2 animate-pulse rounded bg-surface-muted" />
              </div>
            </div>
          ))}
        </div>
        <div className="space-y-4 rounded-card border border-border bg-surface p-5">
          <div className="h-5 w-36 animate-pulse rounded bg-surface-muted" />
          <div className="h-8 w-28 animate-pulse rounded bg-surface-muted" />
          <div className="h-2.5 w-full animate-pulse rounded-full bg-surface-muted" />
          <div className="space-y-2 pt-2">
            <div className="h-4 w-full animate-pulse rounded bg-surface-muted" />
            <div className="h-4 w-full animate-pulse rounded bg-surface-muted" />
            <div className="h-4 w-5/6 animate-pulse rounded bg-surface-muted" />
          </div>
        </div>
      </div>
    </main>
  )
}
