import { createMemo, Show } from "solid-js";
import { MessageSquare, Smartphone } from "lucide-solid";
import type { Component } from "solid-js";
import type { Lead } from "../lib/types";

const statusBadge: Record<string, string> = {
  new: "bg-skyglass text-ink border border-skyglass/50",
  qualifying: "bg-amber-100 text-amber-800 border border-amber-200",
  warm: "bg-amber-200 text-amber-900 border border-amber-300",
  hot: "bg-ember text-white border border-ember/80",
  meeting_booked: "bg-purple-100 text-purple-800 border border-purple-200",
  converted: "bg-moss text-white border border-moss/80",
  dead: "bg-zinc-100 text-zinc-500 border border-zinc-200",
};

const statusAccent: Record<string, string> = {
  new: "bg-skyglass",
  qualifying: "bg-amber-400",
  warm: "bg-amber-500",
  hot: "bg-ember",
  meeting_booked: "bg-purple-500",
  converted: "bg-moss",
  dead: "bg-zinc-300",
};

function scoreColor(score: number): string {
  if (score >= 70) return "bg-ember";
  if (score >= 40) return "bg-amber-400";
  return "bg-moss";
}

function relativeTime(dateStr?: string): string {
  if (!dateStr) return "";
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diffSec = Math.floor((now - then) / 1000);
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export const LeadCard: Component<{
  lead: Lead;
  active: boolean;
  onSelect: () => void;
}> = (props) => {
  const displayName = () => props.lead.name || props.lead.phoneNumber;
  const badge = () => statusBadge[props.lead.status] || statusBadge.new;
  const accent = () =>
    statusAccent[props.lead.status] || statusAccent.new;
  const score = createMemo(() => props.lead.leadScore);
  const PlatformIcon = () => {
    const Icon = props.lead.platform === "imessage" ? Smartphone : MessageSquare;
    return (
      <span class="inline-flex h-4 w-4 items-center justify-center rounded bg-ink/5 text-ink/40">
        <Icon size={10} />
      </span>
    );
  };

  return (
    <button
      type="button"
      class={`group relative w-full overflow-hidden rounded-xl bg-white text-left shadow-soft transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg ${
        props.active
          ? "ring-2 ring-ember/40 ring-offset-2 ring-offset-mist"
          : "border border-black/5"
      }`}
      onClick={props.onSelect}
    >
      {/* Left accent bar */}
      <div
        class={`absolute left-0 top-0 h-full w-[3px] ${accent()}`}
      />

      <div class="pl-4 pr-4 py-3.5">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <span class="truncate text-sm font-semibold text-ink">
                {displayName()}
              </span>
              <PlatformIcon />
            </div>
            <div class="mt-0.5 truncate text-xs text-ink/50">
              {props.lead.company || props.lead.useCase || "New conversation"}
            </div>
          </div>
          <span
            class={`shrink-0 inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${badge()}`}
          >
            {props.lead.status === "meeting_booked" ? "booked" : props.lead.status}
          </span>
        </div>

        {/* Score bar */}
        <div class="mt-3 flex items-center gap-2">
          <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-black/5">
            <div
              class={`h-full rounded-full transition-all duration-500 ${scoreColor(score())}`}
              style={{ width: `${score()}%` }}
            />
          </div>
          <span class="text-[11px] font-semibold tabular-nums text-ink/50">
            {score()}
          </span>
        </div>

        {/* Footer */}
        <div class="mt-2.5 flex items-center justify-between text-[11px]">
          <span class="text-ink/40">
            <Show when={props.lead.lastMessageAt} fallback="New lead">
              {relativeTime(props.lead.lastMessageAt)}
            </Show>
          </span>
        </div>
      </div>
    </button>
  );
};


