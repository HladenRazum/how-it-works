"use client";

import { LEARNING_LEVEL_LABELS, LEARNING_LEVELS, type LearningLevel } from "@/lib/schema/node";

/** The "Explain it" switch: Like I'm 5 / Grown-up / Expert (spec 3.7). */
export function LevelSwitch({
  value,
  onChange,
  disabled,
}: {
  value: LearningLevel;
  onChange: (level: LearningLevel) => void;
  disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label="Explain it" className="inline-flex gap-0.5 rounded-[10px] border border-line bg-panel p-[3px] text-xs font-semibold">
      {LEARNING_LEVELS.map((level) => {
        const on = level === value;
        return (
          <button
            key={level}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(level)}
            className={`whitespace-nowrap rounded-[7px] px-2.5 py-[5px] transition-colors disabled:opacity-60 ${
              on ? "bg-card text-ink shadow-sm" : "text-mute hover:text-ink"
            }`}
          >
            {LEARNING_LEVEL_LABELS[level]}
          </button>
        );
      })}
    </div>
  );
}
