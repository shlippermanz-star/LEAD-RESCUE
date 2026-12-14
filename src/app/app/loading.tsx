/** Skeleton shown while an app page loads its data. */
export default function Loading() {
  return (
    <div className="animate-pulse" aria-busy="true" aria-label="Loading">
      <div className="h-7 w-56 rounded-md bg-white/[0.05]" />
      <div className="mt-2 h-4 w-80 rounded-md bg-white/[0.03]" />
      <div className="mt-7 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <div key={i} className="h-28 rounded-xl border border-line bg-surface" />)}
      </div>
      <div className="mt-4 h-80 rounded-xl border border-line bg-surface" />
    </div>
  );
}
