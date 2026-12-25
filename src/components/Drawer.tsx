"use client";

import type { KeyboardEvent, PointerEvent, ReactNode } from "react";
import type { DrawerSettings } from "@/lib/client/storage";

const MIN_WIDTH = 300;
const MAX_SHARE_OF_WINDOW = 0.6;
const KEYBOARD_STEP = 20;

/** Holds the side panel. On wide screens its inner edge can be dragged, or moved with the arrow keys. */
export function Drawer({
  settings,
  onChange,
  children,
}: {
  settings: DrawerSettings;
  onChange: (next: DrawerSettings) => void;
  children: ReactNode;
}) {
  const { side, width } = settings;

  const resize = (wanted: number) => {
    const maxWidth = window.innerWidth * MAX_SHARE_OF_WINDOW;
    onChange({ side, width: Math.round(Math.max(MIN_WIDTH, Math.min(wanted, maxWidth))) });
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault(); // Don't select text while dragging.
    // From here on, this handle gets all pointer events, even when the pointer moves off it.
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    resize(side === "right" ? window.innerWidth - e.clientX : e.clientX);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const growKey = side === "right" ? "ArrowLeft" : "ArrowRight";
    // The window may have shrunk since the width was saved, so start from what is on screen.
    const shownWidth = Math.min(width, window.innerWidth * MAX_SHARE_OF_WINDOW);
    resize(shownWidth + (e.key === growKey ? KEYBOARD_STEP : -KEYBOARD_STEP));
  };

  return (
    <div
      className={`relative flex min-h-0 min-w-0 flex-col border-line bg-card ${
        side === "left" ? "md:order-first md:border-r" : "md:border-l"
      }`}
    >
      {children}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize the explanation panel"
        aria-valuenow={width}
        aria-valuemin={MIN_WIDTH}
        tabIndex={0}
        title="Drag to resize"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onKeyDown={onKeyDown}
        className={`absolute inset-y-0 z-10 hidden w-2 cursor-col-resize touch-none transition-colors hover:bg-acc/40 focus-visible:bg-acc/40 focus-visible:outline-none active:bg-acc/40 md:block ${
          side === "left" ? "-right-1" : "-left-1"
        }`}
      />
    </div>
  );
}
