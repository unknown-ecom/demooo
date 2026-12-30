"use client";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return <main className="p-8 text-center"><p className="mb-3 font-bold">The studio stopped unexpectedly. Reload it and add your PNG again.</p><button className="btn btn-primary" onClick={reset}>Reload studio</button></main>;
}
