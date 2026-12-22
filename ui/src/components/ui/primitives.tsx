import React from "react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "icon";
}

export function Button({
  className,
  variant = "secondary",
  size = "md",
  ...props
}: ButtonProps) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-[5px] font-medium transition-colors select-none",
        "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent",
        "disabled:opacity-45 disabled:pointer-events-none active:scale-[0.98]",
        variant === "primary" && "bg-[#f4f4f5] text-[#09090b] hover:bg-white",
        variant === "secondary" &&
          "bg-card border border-border text-ink hover:bg-hover hover:border-border-strong",
        variant === "ghost" && "text-ink-2 hover:bg-hover hover:text-ink",
        variant === "danger" &&
          "bg-[#2a1717] border border-[#5c2828] text-[#fca5a5] hover:bg-[#3a1f1f]",
        size === "sm" && "h-7 px-2.5 text-[11px]",
        size === "md" && "h-8 px-3 text-[12px]",
        size === "icon" && "h-7 w-7 p-0",
        className
      )}
      {...props}
    />
  );
}

export function Card({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("rounded-[6px] bg-card border border-border", className)}
      {...props}
    />
  );
}

export function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-8 w-full rounded-[5px] bg-input border border-border px-2.5 text-[12px] text-ink placeholder:text-muted",
        "focus:outline-none focus:border-accent transition-colors",
        className
      )}
      {...props}
    />
  );
}

export function Select({
  className,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "h-8 w-full rounded-[5px] bg-input border border-border px-2 text-[12px] text-ink",
        "focus:outline-none focus:border-accent transition-colors",
        className
      )}
      {...props}
    />
  );
}

export function SliderRow({
  label,
  value,
  min,
  max,
  step = 1,
  suffix = "",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange: (val: number) => void;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-ink-2">{label}</span>
        <span className="text-ink tabular-nums">
          {Number.isInteger(step) ? value : value.toFixed(2)}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full"
      />
    </div>
  );
}

export function SwitchRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="w-full flex items-center justify-between gap-3 py-1.5 text-left"
    >
      <div className="min-w-0">
        <div className="text-[12px] text-ink">{label}</div>
        {description && <div className="text-[11px] text-muted">{description}</div>}
      </div>
      <span
        className={cn(
          "relative inline-flex h-4 w-7 shrink-0 items-center rounded-full border transition-colors",
          checked ? "bg-accent border-accent" : "bg-input border-border-strong"
        )}
      >
        <span
          className={cn(
            "inline-block h-3 w-3 rounded-full bg-white transition-transform",
            checked ? "translate-x-[13px]" : "translate-x-[1px]"
          )}
        />
      </span>
    </button>
  );
}

export function SegmentedTabs<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (val: T) => void;
}) {
  return (
    <div className="flex w-full rounded-[5px] bg-input border border-border p-0.5 gap-0.5">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          className={cn(
            "flex-1 h-6 rounded-[4px] text-[11px] font-medium transition-colors px-2 truncate",
            value === opt.value
              ? "bg-card text-ink border border-border"
              : "text-muted hover:text-ink-2 border border-transparent"
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
