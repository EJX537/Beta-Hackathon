import { Mail, MessageSquare, Phone, Smartphone } from "lucide-solid";
import type { Component } from "solid-js";
import type { Lead } from "../lib/types";

const statusColor: Record<string, string> = {
  new: "bg-blue-100 text-blue-800",
  qualif: "bg-yellow-100 text-yellow-800",
  meeting_booked: "bg-purple-100 text-purple-800",
  converted: "bg-green-100 text-green-800",
  closed: "bg-gray-100 text-gray-800",
  archived: "bg-red-100 text-red-800",
  qualifying: "bg-skyglass text-ink",
  warm: "bg-amber-100 text-amber-900",
  hot: "bg-ember text-white",
  dead: "bg-zinc-200 text-zinc-500"
};

export const LeadCard: Component<{ lead: Lead; active: boolean; onSelect: () => void }> = (props) => {
  const displayName = () => props.lead.name || props.lead.phoneNumber;

  return (
    <button
      type="button"
      class={`w-full rounded-lg border bg-white p-4 text-left shadow-soft transition hover:-translate-y-0.5 ${
        props.active ? "border-ember ring-2 ring-ember/20" : "border-black/10"
      }`}
      onClick={props.onSelect}
    >
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <div class="truncate text-sm font-semibold text-ink">{displayName()}</div>
          <div class="mt-1 truncate text-xs text-ink/60">{props.lead.company || props.lead.useCase || "New conversation"}</div>
        </div>
        <span class={`shrink-0 rounded-full px-2 py-1 text-[11px] font-semibold ${statusColor[props.lead.status]}`}>
          {props.lead.status}
        </span>
      </div>

      <div class="mt-4 flex items-center justify-between">
        <div class="flex items-center gap-3 text-xs text-ink/55">
          <span class="inline-flex items-center gap-1">
            {props.lead.platform === "imessage" ? <Smartphone size={13} /> : <MessageSquare size={13} />}
            {props.lead.platform}
          </span>
          <span class="inline-flex items-center gap-1"><MessageSquare size={13} />{props.lead.leadScore}</span>
          {props.lead.email && <span class="inline-flex items-center gap-1"><Mail size={13} />email</span>}
        </div>
      </div>
    </button>
  );
};
