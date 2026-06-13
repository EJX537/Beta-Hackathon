import type { Component } from "solid-js";

export const Metric: Component<{ label: string; value: string | number; tone?: "hot" | "calm" | "plain" }> = (props) => {
  const toneClass = () =>
    props.tone === "hot"
      ? "bg-ember text-white"
      : props.tone === "calm"
        ? "bg-skyglass text-ink"
        : "bg-white text-ink";

  return (
    <div class={`rounded-lg border border-black/10 p-4 shadow-soft ${toneClass()}`}>
      <div class="text-xs font-medium uppercase tracking-[0.14em] opacity-70">{props.label}</div>
      <div class="mt-2 text-2xl font-semibold">{props.value}</div>
    </div>
  );
};
