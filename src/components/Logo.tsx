import Link from "next/link";

export function Logo() {
  return (
    <Link href="/" className="shrink-0 whitespace-nowrap flex items-center gap-2 font-display text-[15px] font-extrabold text-ink no-underline">
      <span className="grid h-[22px] w-[22px] place-items-center rounded-[7px] bg-acc">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
          <circle cx="6" cy="12" r="2" />
          <circle cx="18" cy="6" r="2" />
          <circle cx="18" cy="18" r="2" />
          <path d="M8 11l8-4M8 13l8 4" />
        </svg>
      </span>
      How It Works
    </Link>
  );
}
