"use client";

import dynamic from "next/dynamic";
import { use } from "react";
import { LearningLevel } from "@/lib/schema/node";

// The workspace reads localStorage and measures the window, so it renders only in the browser.
const Workspace = dynamic(() => import("@/components/Workspace").then((m) => m.Workspace), {
  ssr: false,
  loading: () => <div className="min-h-screen bg-panel" />,
});

export function TreeRoute({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = use(params);
  const query = use(searchParams);
  const topic = typeof query.topic === "string" ? query.topic : undefined;
  const level = LearningLevel.safeParse(query.level);
  return <Workspace key={id} id={id} topic={topic} level={level.success ? level.data : "grown_up"} />;
}
