import { Network } from "lucide-react";
import { BENCHMARK_TOPICS } from "../../lab/benchmark";

// Placeholder home screen. The canvas and core loop arrive in week 2.
export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-6 py-20">
      <header className="flex items-center gap-3">
        <Network className="h-8 w-8" aria-hidden />
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">How It Works</h1>
          <p className="text-zinc-600 dark:text-zinc-400">Understand anything, one concept at a time.</p>
        </div>
      </header>
      <p className="text-zinc-700 dark:text-zinc-300">
        Week 1 is the prompt lab: tree quality is measured before any UI is built. Run{" "}
        <code className="rounded bg-zinc-100 px-1 dark:bg-zinc-800">npm run lab:mock</code> for an offline
        check, or see the README to benchmark real models.
      </p>
      <section>
        <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-zinc-500">Benchmark topics</h2>
        <ul className="grid gap-2 sm:grid-cols-2">
          {BENCHMARK_TOPICS.map((t) => (
            <li key={t.id} className="rounded-lg border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800">
              {t.topic}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
