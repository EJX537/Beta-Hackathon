import type { Component } from "solid-js";

export const Metric: Component<{
  label: string;
  value: string | number;
  tone?: "hot" | "calm" | "plain";
}> = (props) => {
  const accentColor = () =>
    props.tone === "hot"
      ? "bg-ember"
      : props.tone === "calm"
        ? "bg-moss"
        : "bg-skyglass";

  return (
    <div class="relative overflow-hidden rounded-xl bg-white p-5 shadow-soft transition-lift animate-fade-in">
      {/* Colored left accent bar */}
      <div class={`absolute left-0 top-0 h-full w-[3px] ${accentColor()}`} />

      <div class="pl-3">
        <div class="text-[11px] font-semibold uppercase tracking-[0.15em] text-ink/45">
          {props.label}
        </div>
        <div class="mt-1.5 text-3xl font-bold tracking-tight text-ink">
          {props.value}
        </div>
      </div>
    </div>
  );
};
