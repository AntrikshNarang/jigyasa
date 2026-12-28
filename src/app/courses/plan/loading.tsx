export default function CoursePlanLoading() {
  return (
    <main
      role="status"
      aria-label="Loading course workspace"
      className="mx-auto max-w-[1380px] space-y-4 px-4 pb-16 pt-5 sm:px-6"
    >
      <span className="sr-only">Loading course workspace…</span>
      <div className="h-12 w-full animate-pulse rounded-card border border-border bg-surface" />
      <div className="grid gap-5 lg:grid-cols-[248px_minmax(0,1fr)_340px]">
        <div className="hidden space-y-2.5 rounded-card border border-border bg-surface p-4 lg:block">
          {[0, 1, 2, 3].map(i => (
            <div key={i} className="h-12 w-full animate-pulse rounded-control bg-surface-muted" />
          ))}
        </div>
        <div className="space-y-4 rounded-card border border-border bg-surface p-5">
          <div className="h-7 w-2/3 animate-pulse rounded bg-surface-muted" />
          <div className="h-4 w-full animate-pulse rounded bg-surface-muted" />
          <div className="h-[280px] w-full animate-pulse rounded-control bg-surface-muted" />
          <div className="space-y-2.5 pt-2">
            <div className="h-11 w-full animate-pulse rounded-control bg-surface-muted" />
            <div className="h-11 w-full animate-pulse rounded-control bg-surface-muted" />
          </div>
        </div>
        <div className="hidden h-[460px] animate-pulse rounded-card border border-border bg-surface lg:block" />
      </div>
    </main>
  )
}
