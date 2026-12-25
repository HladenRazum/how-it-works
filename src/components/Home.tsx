"use client";

import { ArrowRight, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useState } from "react";
import { browser } from "react-dom";
import { LevelSwitch } from "@/components/LevelSwitch";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Logo } from "@/components/Logo";
import { deleteTree, listTrees, type TreeSummary } from "@/lib/client/storage";
import type { LearningLevel } from "@/lib/schema/node";

const EXAMPLES = [
  "How does a jet engine work?",
  "How does DNS work?",
  "How does inflation work?",
  "How do computers execute code?",
  "How do vaccines work?",
];

function ago(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

/** Landing page: one input, the level switch, examples and the trees on this device. */
export function Home() {
  use(browser("The list of saved trees comes from localStorage."));
  const router = useRouter();
  const [topic, setTopic] = useState("");
  const [level, setLevel] = useState<LearningLevel>("grown_up");
  const [trees, setTrees] = useState<TreeSummary[]>(() => listTrees());

  const start = (text: string) => {
    const t = text.trim();
    if (!t) return;
    const params = new URLSearchParams({ topic: t, level });
    router.push(`/tree/${crypto.randomUUID()}?${params}`);
  };

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex h-[52px] items-center gap-3.5 border-b border-line bg-card px-4">
        <Logo />
        <div className="flex-1" />
        <ThemeToggle />
      </header>
      <main className="flex flex-1 flex-col items-center bg-[radial-gradient(ellipse_at_50%_0,var(--accbg),transparent_60%)] px-5 pb-16 pt-16 sm:pt-[70px]">
        <h1 className="mb-2.5 text-center font-display text-4xl font-extrabold leading-[1.05] sm:text-[46px]">
          What do you want to understand?
        </h1>
        <p className="mb-7 text-center text-base text-mute">
          Ask anything. We&apos;ll map it, and you open what you don&apos;t get yet.
        </p>
        <form
          className="flex h-[60px] w-full max-w-[640px] items-center gap-2.5 rounded-2xl border-2 border-acc bg-card py-0 pl-5 pr-2 shadow-[0_0_0_6px_var(--accbg)]"
          onSubmit={(e) => {
            e.preventDefault();
            start(topic);
          }}
        >
          <Search className="h-[18px] w-[18px] flex-none text-mute" aria-hidden />
          <input
            autoFocus
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            maxLength={300}
            placeholder="How does DNS work?"
            aria-label="Topic or question"
            className="min-w-0 flex-1 bg-transparent text-lg outline-none placeholder:text-mute/70"
          />
          <button
            type="submit"
            disabled={!topic.trim()}
            className="inline-flex h-11 items-center gap-1.5 rounded-[11px] bg-acc px-[18px] text-[15px] font-semibold text-white disabled:opacity-50"
          >
            Map it <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
        </form>
        <div className="mt-4 flex items-center gap-2.5 text-sm text-mute">
          Explain it <LevelSwitch value={level} onChange={setLevel} />
        </div>
        <div className="mb-9 mt-4 flex max-w-[700px] flex-wrap justify-center gap-2 text-[13px]">
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => start(ex)}
              className="rounded-full border border-line2 bg-card px-3 py-1.5 text-mute hover:border-acc hover:text-ink"
            >
              {ex}
            </button>
          ))}
        </div>

        <section className="w-full max-w-[900px]" aria-labelledby="device">
          <h2 id="device" className="mb-2.5 flex flex-wrap justify-between gap-2 text-sm font-bold">
            On this device
            <span className="font-medium text-mute">Saved in this browser · lost if you clear browser data</span>
          </h2>
          {trees.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line2 px-4 py-6 text-center text-[13px] text-mute">
              Trees you make are saved here, in this browser. No account needed.
            </p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {trees.map((t) => (
                <li key={t.id} className="group relative rounded-xl border border-line bg-card p-3.5 hover:border-acc">
                  <Link href={`/tree/${t.id}`} className="block text-ink no-underline">
                    <b className="block font-display text-[15px] font-bold">{t.title}</b>
                    <span className="text-xs text-mute">
                      {t.nodeCount} nodes · {ago(t.updatedAt)}
                    </span>
                  </Link>
                  <button
                    type="button"
                    aria-label={`Delete ${t.title}`}
                    title="Delete from this device"
                    onClick={() => {
                      if (!window.confirm(`Delete "${t.title}" from this device?`)) return;
                      deleteTree(t.id);
                      setTrees(listTrees());
                    }}
                    className="absolute right-2 top-2 rounded-md p-1.5 text-mute opacity-0 hover:bg-panel hover:text-ink focus:opacity-100 group-hover:opacity-100"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
