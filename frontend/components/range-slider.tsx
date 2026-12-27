"use client";

import { useEffect, useState, type ChangeEvent } from "react";
import { clamp, cn, formatDuration } from "@/lib/format";

/** Format seconds as ``mm:ss.d`` (or ``h:mm:ss.d``) for the editable time fields. */
export function formatTimeField(seconds: number): string {
  return formatDuration(seconds, true);
}

/** Parse "12.5", "01:05", "1:02:03.5" (comma decimals allowed) into seconds. */
export function parseTimeField(text: string): number | null {
  const cleaned = text.trim().replace(",", ".");
  if (!cleaned) return null;
  if (!/^\d+(?::\d{1,2}){0,2}(?:\.\d+)?$/.test(cleaned)) return null;
  let total = 0;
  for (const part of cleaned.split(":")) {
    const value = Number(part);
    if (!Number.isFinite(value)) return null;
    total = total * 60 + value;
  }
  return Number.isFinite(total) ? total : null;
}

/* -------------------------------------------------------------------------- time field */
interface TimeFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  disabled?: boolean;
  onCommit: (value: number) => void;
}

export function TimeField({ label, value, min, max, disabled, onCommit }: TimeFieldProps) {
  const [text, setText] = useState(() => formatTimeField(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setText(formatTimeField(value));
  }, [value, focused]);

  const commit = () => {
    const parsed = parseTimeField(text);
    if (parsed === null) {
      setText(formatTimeField(value));
      return;
    }
    const next = clamp(parsed, min, Math.max(min, max));
    setText(formatTimeField(next));
    onCommit(next);
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => setText(event.target.value);

  return (
    <label className="min-w-0 flex-1">
      <span className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-ink/55">
        {label}
      </span>
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        value={text}
        disabled={disabled}
        onChange={handleChange}
        onFocus={(event) => {
          setFocused(true);
          event.currentTarget.select();
        }}
        onBlur={() => {
          setFocused(false);
          commit();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          } else if (event.key === "Escape") {
            setText(formatTimeField(value));
            event.currentTarget.blur();
          }
        }}
        className="w-full rounded-lg border-2 border-ink bg-white px-2 py-2 text-center font-mono text-sm font-bold tabular-nums shadow-brutal-sm transition-shadow focus:shadow-brutal disabled:cursor-not-allowed disabled:opacity-50"
      />
    </label>
  );
}

/* -------------------------------------------------------------------------- dual range */
interface DualRangeProps {
  min: number;
  max: number;
  step?: number;
  start: number;
  end: number;
  minSpan?: number;
  disabled?: boolean;
  startLabel?: string;
  endLabel?: string;
  className?: string;
  onChange: (start: number, end: number) => void;
}

/**
 * Two layered native range inputs: a lime thumb for the start, a violet thumb
 * for the end and a thick black bar for the selected span in between.
 */
export function DualRange({
  min,
  max,
  step = 0.1,
  start,
  end,
  minSpan = 0.5,
  disabled = false,
  startLabel = "Waktu mulai klip",
  endLabel = "Waktu selesai klip",
  className,
  onChange,
}: DualRangeProps) {
  const safeMax = Math.max(max, min + minSpan, step);
  const span = safeMax - min;
  const safeStart = clamp(start, min, safeMax - minSpan);
  const safeEnd = clamp(end, safeStart + minSpan, safeMax);
  const startPct = span > 0 ? clamp(((safeStart - min) / span) * 100, 0, 100) : 0;
  const endPct = span > 0 ? clamp(((safeEnd - min) / span) * 100, 0, 100) : 100;
  // Layer order keeps both thumbs grabbable when they overlap at one edge.
  const startOnTop = startPct < 50;

  return (
    <div className={cn("relative h-9 select-none", className)}>
      <div className="pointer-events-none absolute inset-x-0 top-1/2 h-3.5 -translate-y-1/2 rounded-full border-2 border-ink bg-white" />
      <div
        className="pointer-events-none absolute top-1/2 h-3.5 -translate-y-1/2 rounded-full border-2 border-ink bg-ink"
        style={{ left: `${startPct}%`, width: `${Math.max(endPct - startPct, 0)}%` }}
      />
      <input
        type="range"
        min={min}
        max={safeMax}
        step={step}
        value={safeStart}
        disabled={disabled}
        aria-label={startLabel}
        onChange={(event) => {
          const next = Number(event.target.value);
          onChange(clamp(next, min, safeEnd - minSpan), safeEnd);
        }}
        className="range-input"
        style={{ zIndex: startOnTop ? 30 : 20 }}
      />
      <input
        type="range"
        min={min}
        max={safeMax}
        step={step}
        value={safeEnd}
        disabled={disabled}
        aria-label={endLabel}
        onChange={(event) => {
          const next = Number(event.target.value);
          onChange(safeStart, clamp(next, safeStart + minSpan, safeMax));
        }}
        className="range-input range-end"
        style={{ zIndex: startOnTop ? 20 : 30 }}
      />
    </div>
  );
}
