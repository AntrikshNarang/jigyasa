export default function LabLoading() {
  return (
    <main
      role="status"
      aria-label="Loading Visual Lab"
      className="mx-auto max-w-7xl space-y-4 px-4 py-4 sm:px-6 lg:px-8"
    >
      <span className="sr-only">Loading Interactive Visual Lab…</span>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div className="h-8 w-56 animate-pulse rounded bg-surface-muted" />
        <div className="h-11 w-72 animate-pulse rounded-control bg-surface-muted" />
      </div>
      <div className="flex gap-2 overflow-hidden">
        {[0, 1, 2, 3, 4].map(i => (
          <div key={i} className="h-11 w-32 shrink-0 animate-pulse rounded-control bg-surface-muted" />
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="h-[460px] animate-pulse rounded-card border border-border bg-surface" />
        <div className="h-[460px] animate-pulse rounded-card border border-border bg-surface" />
      </div>
    </main>
  )
}
