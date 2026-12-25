import { Lightbulb } from "lucide-react";
import Link from "next/link";

export function Logo() {
  return (
    <Link
      href="/"
      className="flex shrink-0 items-center gap-1.5 whitespace-nowrap font-display text-[15px] font-extrabold text-ink no-underline"
    >
      <Lightbulb className="h-6 w-6 fill-sun text-sunline" aria-hidden />
      How It Works?
    </Link>
  );
}
