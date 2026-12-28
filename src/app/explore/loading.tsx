export default function ExploreLoading() {
  return (
    <main
      role="status"
      aria-label="Loading courses"
      className="mx-auto max-w-[1080px] space-y-7 px-5 pb-16 pt-8"
    >
      <span className="sr-only">Loading Explore catalog…</span>
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
        <div className="space-y-2.5">
          <div className="h-9 w-72 animate-pulse rounded-control bg-surface-muted" />
          <div className="h-4 w-full max-w-md animate-pulse rounded bg-surface-muted" />
        </div>
        <div className="h-11 w-48 animate-pulse rounded-control bg-surface-muted" />
      </div>

      <div className="h-16 w-full animate-pulse rounded-card border border-border bg-surface" />

      <div className="space-y-3">
        <div className="h-7 w-52 animate-pulse rounded bg-surface-muted" />
        <div className="grid gap-3.5 sm:grid-cols-2">
          {[0, 1, 2, 3].map(i => (
            <div
              key={i}
              className="space-y-3 rounded-card border border-border bg-surface p-5"
            >
              <div className="h-5 w-36 animate-pulse rounded-full bg-surface-muted" />
              <div className="h-6 w-3/4 animate-pulse rounded bg-surface-muted" />
              <div className="h-4 w-full animate-pulse rounded bg-surface-muted" />
              <div className="h-4 w-2/3 animate-pulse rounded bg-surface-muted" />
            </div>
          ))}
        </div>
      </div>
    </main>
  )
}
