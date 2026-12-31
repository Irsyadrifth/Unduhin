"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { ArrowDownToLine } from "lucide-react";
import { cn } from "@/lib/format";

/* -------------------------------------------------------------------------- helpers */
export function focusUrlInput(): void {
  if (typeof window === "undefined") return;
  const element = document.getElementById("url-input") as HTMLTextAreaElement | HTMLInputElement | null;
  if (!element) return;
  const rect = element.getBoundingClientRect();
  const visible = rect.top >= 0 && rect.bottom <= window.innerHeight;
  if (!visible) {
    element.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  window.setTimeout(() => element.focus({ preventScroll: true }), visible ? 0 : 450);
}

export function scrollToId(id: string): void {
  if (typeof window === "undefined") return;
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

/* -------------------------------------------------------------------------- marquee */
interface MarqueeProps {
  children: ReactNode;
  reverse?: boolean;
  fast?: boolean;
  className?: string;
}

/** Infinite horizontal ticker: renders two identical copies and slides by -50%. */
export function Marquee({ children, reverse = false, fast = false, className }: MarqueeProps) {
  return (
    <div className={cn("flex w-full overflow-hidden", className)}>
      <div
        className={cn(
          "flex w-max",
          fast ? "animate-marquee-fast" : reverse ? "animate-marquee-reverse" : "animate-marquee",
        )}
      >
        <div className="flex shrink-0 items-center">{children}</div>
        <div className="flex shrink-0 items-center" aria-hidden="true">
          {children}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- logo */
export function Logo({ light = false, className }: { light?: boolean; className?: string }) {
  return (
    <a
      href="#top"
      aria-label="Unduhin — kembali ke atas"
      className={cn("group inline-flex shrink-0 items-center gap-2.5", className)}
    >
      <span className="flex h-10 w-10 items-center justify-center rounded-lg border-[3px] border-ink bg-ink shadow-brutal-sm transition-transform duration-200 group-hover:-rotate-6">
        <ArrowDownToLine className="h-5 w-5 text-lime" strokeWidth={3} aria-hidden="true" />
      </span>
      <span
        className={cn(
          "font-display text-[22px] font-bold leading-none tracking-[-0.05em]",
          light ? "text-white" : "text-ink",
        )}
      >
        UNDUH
        <span className={light ? "text-lime" : "text-violet"}>IN</span>
        <span className="text-violet">.</span>
      </span>
    </a>
  );
}

/* -------------------------------------------------------------------------- section header */
interface SectionHeaderProps {
  tag: string;
  tagClassName?: string;
  title: ReactNode;
  description?: ReactNode;
  align?: "left" | "center";
  light?: boolean;
  className?: string;
}

export function SectionHeader({
  tag,
  tagClassName,
  title,
  description,
  align = "left",
  light = false,
  className,
}: SectionHeaderProps) {
  return (
    <div className={cn("max-w-3xl", align === "center" && "mx-auto text-center", className)}>
      <span className={cn("section-tag", tagClassName ?? "bg-lime text-ink")}>{tag}</span>
      <h2
        className={cn(
          "mt-5 text-balance text-[34px] leading-[1.02] sm:text-5xl lg:text-[54px]",
          light ? "text-white" : "text-ink",
        )}
      >
        {title}
      </h2>
      {description ? (
        <p
          className={cn(
            "mt-4 max-w-2xl text-pretty text-base font-medium leading-relaxed sm:text-lg",
            align === "center" && "mx-auto",
            light ? "text-white/80" : "text-ink/70",
          )}
        >
          {description}
        </p>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- pill button */
type PillTone = "violet" | "lime" | "ink" | "orange";

const PILL_ACTIVE: Record<PillTone, string> = {
  violet: "bg-violet text-white",
  lime: "bg-lime text-ink",
  ink: "bg-ink text-white",
  orange: "bg-orange text-ink",
};

interface PillButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> {
  selected?: boolean;
  tone?: PillTone;
  className?: string;
  children: ReactNode;
}

export function PillButton({
  selected = false,
  tone = "violet",
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: PillButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      aria-pressed={selected}
      disabled={disabled}
      className={cn(
        "btn-pop inline-flex items-center justify-center gap-1.5 rounded-lg border-2 border-ink px-3.5 py-2 font-mono text-xs font-bold leading-none transition-colors sm:text-[13px]",
        selected ? PILL_ACTIVE[tone] : "bg-white text-ink hover:bg-cream",
        disabled ? "cursor-not-allowed opacity-40 shadow-none" : "shadow-brutal-sm",
        className,
      )}
    >
      {children}
    </button>
  );
}

/* -------------------------------------------------------------------------- progress bar */
type ProgressTone = "violet" | "lime" | "orange" | "ink";

const PROGRESS_FILL: Record<ProgressTone, string> = {
  violet: "bg-violet",
  lime: "bg-lime",
  orange: "bg-orange",
  ink: "bg-ink",
};

interface ProgressBarProps {
  value: number;
  tone?: ProgressTone;
  striped?: boolean;
  className?: string;
  label?: string;
}

export function ProgressBar({ value, tone = "violet", striped = true, className, label }: ProgressBarProps) {
  const pct = Math.max(0, Math.min(100, Math.round(Number.isFinite(value) ? value : 0)));
  const complete = pct >= 100;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className={cn(
        "h-6 w-full overflow-hidden rounded-lg border-[3px] border-ink bg-white",
        className,
      )}
    >
      <div
        className={cn(
          "h-full transition-[width] duration-500 ease-out",
          PROGRESS_FILL[tone],
          !complete && "border-r-[3px] border-ink",
          striped && !complete && "progress-stripes",
        )}
        style={{ width: complete ? "100%" : `${Math.max(pct, 3)}%` }}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- step label */
export function StepLabel({
  number,
  title,
  hint,
}: {
  number: string;
  title: string;
  hint?: string;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 border-ink bg-ink font-mono text-xs font-bold text-lime">
        {number}
      </span>
      <h3 className="text-lg font-bold leading-none">{title}</h3>
      {hint ? (
        <span className="ml-auto hidden font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-ink/40 sm:inline">
          {hint}
        </span>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- small chips */
export function MonoChip({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border-2 border-ink px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em]",
        className,
      )}
    >
      {children}
    </span>
  );
}
