import { createEffect, createSignal, For, Show } from "solid-js";
import { MessageCircle, Send } from "lucide-solid";
import type { Component } from "solid-js";
import type { ConversationMessage, Lead } from "../lib/types";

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

function formatTime(dateStr?: string): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

const statusBadge: Record<string, string> = {
  new: "bg-skyglass text-ink",
  qualifying: "bg-amber-100 text-amber-800",
  warm: "bg-amber-200 text-amber-900",
  hot: "bg-ember text-white",
  meeting_booked: "bg-purple-100 text-purple-800",
  converted: "bg-moss text-white",
  dead: "bg-zinc-100 text-zinc-500",
};

export const Conversation: Component<{
  lead?: Lead;
  messages: ConversationMessage[];
  onSend?: (content: string) => Promise<void>;
}> = (props) => {
  const [sending, setSending] = createSignal(false);
  const [input, setInput] = createSignal("");
  let scrollAnchor: HTMLDivElement | undefined;
  let inputRef: HTMLInputElement | undefined;

  createEffect(() => {
    props.messages;
    if (scrollAnchor) {
      setTimeout(() => {
        scrollAnchor?.scrollIntoView({ behavior: "smooth" });
      }, 50);
    }
  });

  async function handleSend() {
    const content = input().trim();
    if (!content || !props.onSend) return;
    setSending(true);
    try {
      await props.onSend(content);
      setInput("");
      inputRef?.focus();
    } finally {
      setSending(false);
    }
  }

  return (
    <Show
      when={props.lead}
      fallback={
        <div class="flex h-full flex-col items-center justify-center rounded-xl bg-white shadow-soft">
          <div class="flex h-16 w-16 items-center justify-center rounded-2xl bg-mist">
            <MessageCircle size={28} class="text-ink/30" />
          </div>
          <p class="mt-4 text-sm font-medium text-ink/40">
            Select a lead to view conversation
          </p>
          <p class="mt-1 text-xs text-ink/30">
            Choose a lead from the pipeline to see their messages
          </p>
        </div>
      }
    >
      <div class="flex h-full flex-col overflow-hidden rounded-xl bg-white shadow-soft">
        {/* Header */}
        <div class="flex items-center gap-3 border-b border-black/5 px-5 py-4">
          {/* AI avatar */}
          <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-moss text-[11px] font-bold text-white">
            AI
          </div>
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <span class="truncate text-sm font-semibold text-ink">
                {props.lead!.name || props.lead!.phoneNumber}
              </span>
              <span
                class={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                  statusBadge[props.lead!.status] || statusBadge.new
                }`}
              >
                {props.lead!.status === "meeting_booked"
                  ? "booked"
                  : props.lead!.status}
              </span>
            </div>
            <div class="text-[11px] text-ink/40">
              {props.lead!.phoneNumber}
            </div>
          </div>
        </div>

        {/* Messages */}
        <div class="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <Show
            when={props.messages.length > 0}
            fallback={
              <div class="flex flex-col items-center justify-center py-12">
                <MessageCircle size={20} class="text-ink/20" />
                <p class="mt-2 text-xs text-ink/30">
                  No messages yet. Send one below.
                </p>
              </div>
            }
          >
            <For each={props.messages}>
              {(message) => (
                <div class="flex flex-col gap-1">
                  <div
                    class={`flex ${
                      message.role === "assistant"
                        ? "justify-start"
                        : "justify-end"
                    }`}
                  >
                    <div
                      class={`max-w-[78%] px-4 py-2.5 text-sm leading-relaxed ${
                        message.role === "assistant"
                          ? "rounded-2xl rounded-bl-md border border-black/10 bg-white text-ink"
                          : "rounded-2xl rounded-br-md bg-ink text-white"
                      }`}
                    >
                      {message.content}
                    </div>
                  </div>
                  <div
                    class={`flex ${
                      message.role === "assistant"
                        ? "justify-start pl-1"
                        : "justify-end pr-1"
                    }`}
                  >
                    <span class="text-[10px] text-ink/30">
                      {formatTime(message.timestamp)}
                    </span>
                  </div>
                </div>
              )}
            </For>
          </Show>
          <div ref={scrollAnchor} />
        </div>

        {/* Send input */}
        <div class="border-t border-black/5 px-4 py-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
          >
            <div class="flex items-center gap-2">
              <input
                ref={inputRef}
                value={input()}
                onInput={(e) => setInput(e.currentTarget.value)}
                placeholder="Type a message..."
                disabled={sending()}
                class="min-w-0 flex-1 rounded-xl border border-black/10 bg-mist px-4 py-2.5 text-sm text-ink placeholder:text-ink/30 focus:border-ink/30 focus:outline-none focus:ring-0"
              />
              <button
                type="submit"
                disabled={!input().trim() || sending()}
                class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ink text-white transition hover:bg-ink/90 disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <Send size={16} />
              </button>
            </div>
          </form>
        </div>
      </div>
    </Show>
  );
};
