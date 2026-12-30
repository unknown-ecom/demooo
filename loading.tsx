export default function Loading() {
  return <main className="mx-auto max-w-6xl space-y-4 p-4">{[1, 2, 3].map((i) => <div key={i} className="bg-lavender-soft h-40 animate-pulse rounded-2xl" />)}</main>;
}
