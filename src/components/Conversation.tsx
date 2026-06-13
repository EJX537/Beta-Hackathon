import { createEffect, createSignal, For, Show } from "solid-js";
import type { Component } from "solid-js";
import type { ConversationMessage, Lead } from "../lib/types";

function formatTime(dateStr?: string): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export const Conversation: Component<{ lead?: Lead; messages: ConversationMessage[]; onSend?: (content: string) => Promise<void> }> = (props) => {
  const [sending, setSending] = createSignal(false);
  let scrollAnchor: HTMLDivElement | undefined;

  createEffect(() => {
    props.messages;
    if (scrollAnchor) {
      scrollAnchor.scrollIntoView({ behavior: "smooth" });
    }
  });

  async function submit(form: HTMLFormElement) {
    const data = new FormData(form);
    const content = String(data.get("content") || "").trim();
    if (!content || !props.onSend) return;
    setSending(true);
    try {
      await props.onSend(content);
      form.reset();
    } finally {
      setSending(false);
    }
  }

  return (
    <section class="flex min-h-[520px] flex-col rounded-lg border border-black/10 bg-white shadow-soft">
      <div class="border-b border-black/10 p-4">
        <div class="text-sm font-semibold">{props.lead?.name || props.lead?.phoneNumber || "Select a lead"}</div>
        <div class="mt-1 text-xs text-ink/60">{props.lead?.notes || "Conversation thread"}</div>
      </div>

      <div class="flex-1 space-y-3 overflow-auto p-4">
        <Show when={props.lead} fallback={<div class="text-sm text-ink/55">Choose a lead to inspect the thread.</div>}>
          <For each={props.messages}>
            {(message) => (
              <div class={`flex ${message.role === "assistant" ? "justify-start" : "justify-end"}`}>
                <div
                  class={`max-w-[82%] rounded-lg px-3 py-2 text-sm leading-6 ${
                    message.role === "assistant" ? "bg-mist text-ink" : "bg-ink text-white"
                  }`}
                >
                  {message.content}
                  <span class="text-xs text-gray-400 mt-1">
                    {formatTime(message.timestamp)}
                  </span>
                </div>
              </div>
            )}
          </For>
          <div ref={scrollAnchor} />
          <Show when={props.messages.length === 0}>
            <div class="text-sm text-ink/55">No messages yet.</div>
          </Show>
        </Show>
      </div>

      <form
        class="border-t border-black/10 p-3"
        onSubmit={(event) => {
          event.preventDefault();
          submit(event.currentTarget);
        }}
      >
        <div class="flex gap-2">
          <input
            name="content"
            disabled={!props.lead}
            placeholder="Manual reply..."
            class="min-w-0 flex-1 rounded-lg border border-black/10 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={!props.lead || sending()}
            class="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {sending() ? "Sending..." : "Send"}
          </button>
        </div>
      </form>
    </section>
  );
};
