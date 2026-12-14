import { Suspense } from "react";
import { TreeRoute } from "@/components/TreeRoute";

export default function Page({ params, searchParams }: PageProps<"/tree/[id]">) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-panel" />}>
      <TreeRoute params={params} searchParams={searchParams} />
    </Suspense>
  );
}
