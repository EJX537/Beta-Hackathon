import {
  createEffect,
  createMemo,
  createResource,
  createSignal,
  For,
  Match,
  onCleanup,
  onMount,
  Show,
  Switch,
} from "solid-js";
import {
  Activity,
  Archive,
  BarChart3,
  Bug,
  Calendar,
  FileText,
  LogOut,
  RefreshCw,
  Save,
  Settings,
  Trash2,
  Upload,
} from "lucide-solid";
import {
  uploadDoc,
  bookMeeting,
  checkAuth,
  clearDebugEvents,
  createBusiness,
  getCalendarStatus,
  getDebugDiagnostics,
  getDebugEvents,
  getState,
  logout,
  sendManualReply,
  updateBusiness,
  updateLead,
} from "./lib/api";
import type { LeadStatus } from "./lib/types";
import Login from "./components/Login";
import { LeadCard } from "./components/LeadCard";
import { Conversation } from "./components/Conversation";
import { Metric } from "./components/Metric";

interface ButterbaseChangeEvent {
  type: "change";
  table: string;
  op: "INSERT" | "UPDATE" | "DELETE";
  record: Record<string, unknown>;
  old_record: Record<string, unknown> | null;
  timestamp: string;
}

const statuses: LeadStatus[] = [
  "new",
  "qualifying",
  "warm",
  "hot",
  "meeting_booked",
  "converted",
  "dead",
];

const navItems = [
  { id: "pipeline" as const, label: "Dashboard", icon: BarChart3 },
  { id: "settings" as const, label: "Settings", icon: Settings },
  { id: "debug" as const, label: "Debug", icon: Bug },
];

export default function App() {
  const [authenticated, setAuthenticated] = createSignal<boolean | "loading">("loading");
  const [initialized, setInitialized] = createSignal(false);

  async function loadDashboard() {
    try {
      return await getState();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load dashboard");
      throw e;
    }
  }

  // Resources won't fetch until initialized() becomes true (after auth)
  const [state, { refetch }] = createResource(() => initialized() || undefined, loadDashboard);
  const [diagnostics, { refetch: refetchDiagnostics }] =
    createResource(() => initialized() || undefined, getDebugDiagnostics);
  const [debugEvents, { refetch: refetchDebugEvents }] =
    createResource(() => initialized() || undefined, getDebugEvents);
  const [activeLeadId, setActiveLeadId] = createSignal<string>();
  const [view, setView] = createSignal<"pipeline" | "settings" | "debug">(
    "pipeline",
  );
  const [saving, setSaving] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [showingBookingForm, setShowingBookingForm] = createSignal(false);
  const [bookingSaving, setBookingSaving] = createSignal(false);
  const [calendarConfigured, setCalendarConfigured] = createSignal(false);
  const [bookingResult, setBookingResult] = createSignal<{
    success: boolean;
    event?: any;
    error?: string;
  } | null>(null);
  const [bookingError, setBookingError] = createSignal<string | null>(null);

  const dashboard = createMemo(() => state.latest || state());
  const business = createMemo(() => dashboard()?.businesses[0]);
  const currentBusiness = createMemo(() => business() || {
    id: "",
    name: "",
    description: "",
    phoneNumber: "",
    ownerEmail: "",
    humanName: "",
    agentName: "Alex",
    leadScoreThreshold: 70,
    createdAt: "",
    updatedAt: "",
  });
  const leads = createMemo(() => dashboard()?.leads || []);
  const activeLead = createMemo(
    () => leads().find((lead) => lead.id === activeLeadId()) || leads()[0],
  );
  const activeMessages = createMemo(() => {
    const selected = activeLead();
    return selected
      ? (dashboard()?.conversations || []).filter(
          (message) => message.leadId === selected.id,
        )
      : [];
  });

  createEffect(() => {
    if (!activeLeadId() && leads()[0]) setActiveLeadId(leads()[0].id);
  });

  const metrics = createMemo(() => {
    const all = leads();
    return {
      total: all.length,
      newThisSession: all.filter(
        (lead) =>
          lead.status === "new" &&
          lead.lastMessageAt &&
          Date.now() - new Date(lead.lastMessageAt).getTime() < 3600000,
      ).length,
      hot: all.filter((lead) => lead.status === "hot").length,
      avgScore: all.length
        ? Math.round(
            all.reduce((sum, lead) => sum + lead.leadScore, 0) / all.length,
          )
        : 0,
    };
  });

  const sseConnected = createSignal(false);

  async function refreshAll() {
    await Promise.all([
      refetch(),
      refetchDiagnostics(),
      refetchDebugEvents(),
    ]);
  }

  async function handleLogout() {
    await logout();
    setAuthenticated(false);
  }

  // Track eventSource ref for cleanup
  let eventSourceRef: EventSource | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;

  function connectSSE() {
    if (eventSourceRef) {
      eventSourceRef.close();
      eventSourceRef = null;
    }

    const es = new EventSource("/api/events");
    eventSourceRef = es;

    es.addEventListener("connected", () => {
      sseConnected[1](true);
    });

    es.addEventListener("message", (event) => {
      try {
        const msg: ButterbaseChangeEvent = JSON.parse(event.data);
        if (msg.type !== "change") return;
        refetch();
      } catch {
        // skip malformed messages
      }
    });

    es.addEventListener("error", () => {
      sseConnected[1](false);
      // Auto-reconnect after 3 seconds
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => {
        if (eventSourceRef === es) connectSSE();
      }, 3000);
    });
  }

  // Polling fallback: refresh every 5s regardless of SSE
  function startPolling() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(() => refetch(), 5000);
  }

  onMount(() => {
    checkAuth().then((ok) => {
      setAuthenticated(ok);
      if (ok) {
        setInitialized(true);

        // Check if Google Calendar is configured
        getCalendarStatus()
          .then((status) => setCalendarConfigured(status.configured))
          .catch(() => {});

        connectSSE();
        startPolling();
      }
    });
  });

  onCleanup(() => {
    if (reconnectTimer) clearTimeout(reconnectTimer);
    if (pollTimer) clearInterval(pollTimer);
    if (eventSourceRef) {
      eventSourceRef.close();
      eventSourceRef = null;
    }
  });



  const events = createMemo(() => debugEvents()?.events || []);

  function boolLabel(value: boolean) {
    return value ? "Yes" : "No";
  }

  function detailText(details: Record<string, unknown> | undefined) {
    return details ? JSON.stringify(details, null, 2) : "";
  }

  const activeNavLabel = () =>
    navItems.find((n) => n.id === view())?.label || "Pipeline";

  return (
    <Show when={authenticated() !== "loading"} fallback={
      <div class="flex h-screen items-center justify-center bg-mist">
        <div class="flex items-center gap-3 rounded-xl bg-white px-6 py-4 shadow-soft">
          <RefreshCw size={18} class="animate-spin text-moss" />
          <span class="text-sm text-ink/60">Loading...</span>
        </div>
      </div>
    }>
      <Show when={authenticated()} fallback={<Login onLogin={() => setAuthenticated(true)} />}>
    <div class="flex h-screen bg-mist">
      {/* Error toast */}
      <Show when={error()}>
        <div class="fixed top-4 right-4 z-50 animate-scale-in rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 shadow-lg">
          {error()}
        </div>
      </Show>

      {/* ====== SIDEBAR ====== */}
      <aside class="flex w-[220px] shrink-0 flex-col bg-ink">
        {/* Logo */}
        <div class="flex items-center gap-2.5 px-5 pt-6 pb-8">
          <div class="flex h-8 w-8 items-center justify-center rounded-lg bg-moss">
            <BarChart3 size={16} class="text-white" />
          </div>
          <span class="text-base font-bold tracking-tight text-white">
            TextRep
          </span>
        </div>

        {/* Nav */}
        <nav class="flex-1 space-y-1 px-3">
          <For each={navItems}>
            {(item) => (
              <button
                type="button"
                class={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all ${
                  view() === item.id
                    ? "bg-white/10 text-white"
                    : "text-white/50 hover:bg-white/5 hover:text-white/80"
                }`}
                onClick={() => setView(item.id)}
              >
                <item.icon size={16} />
                {item.label}
              </button>
            )}
          </For>
        </nav>

        {/* Status dot */}
        <div class="flex items-center gap-2 border-t border-white/10 px-5 py-4">
          <span
            class={`h-2 w-2 rounded-full ${
              sseConnected[0]() ? "bg-moss" : "bg-ember"
            }`}
          />
          <span class="text-xs text-white/40">
            {sseConnected[0]() ? "Connected" : "Disconnected"}
          </span>
        </div>
      </aside>

      {/* ====== MAIN CONTENT ====== */}
      <div class="flex flex-1 flex-col overflow-hidden">
        {/* Header */}
        <header class="flex shrink-0 items-center justify-between border-b border-black/5 bg-white px-6 py-4">
          <div>
            <h1 class="text-lg font-semibold text-ink">{activeNavLabel()}</h1>
            <p class="text-xs text-ink/40">
              {business()?.name || "AI sales agent"}
            </p>
          </div>
          <div class="flex items-center gap-3">
            <Show when={activeLead() && view() === "pipeline"}>
              <span class="text-xs text-ink/40">
                {activeLead()?.name || activeLead()?.phoneNumber}
              </span>
            </Show>
            <button
              type="button"
              title="Sign out"
              class="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-black/10 bg-white text-ink/50 hover:bg-mist hover:text-ink transition-colors"
              onClick={handleLogout}
            >
              <LogOut size={16} />
            </button>
            <button
              type="button"
              title="Refresh"
              class="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-black/10 bg-white text-ink/50 hover:bg-mist hover:text-ink transition-colors"
              onClick={() => refreshAll()}
            >
              <RefreshCw size={16} />
            </button>
          </div>
        </header>

        {/* Page content */}
        <main class="relative flex flex-1 flex-col overflow-hidden">
          {/* Thin loading bar — overlays top, doesn't push content */}
          <Show when={state.loading}>
            <div class="absolute left-0 right-0 top-0 z-50 h-0.5 animate-pulse bg-moss" />
          </Show>

          <Switch>
            {/* ========== PIPELINE VIEW ========== */}
            <Match when={view() === "pipeline"}>
              <div class="flex h-full flex-col overflow-hidden px-6 py-6">
                {/* Metric cards row - fixed at top */}
                <div class="grid shrink-0 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Metric label="Total Leads" value={metrics().total} />
                  <Metric
                    label="New This Session"
                    value={metrics().newThisSession}
                    tone="calm"
                  />
                  <Metric label="Hot Leads" value={metrics().hot} tone="hot" />
                  <Metric label="Avg Score" value={metrics().avgScore} tone="calm" />
                </div>

                {/* Pipeline content — fills remaining space */}
                <div class="mt-6 flex min-h-0 flex-1 gap-6 overflow-hidden">
                  {/* LEFT: Lead list grouped by status - scrolls internally */}
                  <section class="w-[360px] shrink-0 space-y-5 overflow-y-auto">
                    <For each={statuses}>
                      {(status) => {
                        const group = createMemo(() =>
                          leads().filter((lead) => lead.status === status),
                        );
                        return (
                          <Show when={group().length > 0}>
                            <div>
                              <div class="mb-2 flex items-center gap-2 px-0.5">
                                <span class="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/35">
                                  {status === "meeting_booked"
                                    ? "Booked"
                                    : status}
                                </span>
                                <span class="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-ink/5 px-1.5 text-[10px] font-semibold text-ink/40">
                                  {group().length}
                                </span>
                              </div>
                              <div class="space-y-2.5">
                                <For each={group()}>
                                  {(lead) => (
                                    <LeadCard
                                      lead={lead}
                                      active={
                                        activeLead()?.id === lead.id
                                      }
                                      onSelect={() =>
                                        setActiveLeadId(lead.id)
                                      }
                                    />
                                  )}
                                </For>
                              </div>
                            </div>
                          </Show>
                        );
                      }}
                    </For>
                  </section>

                  {/* RIGHT: Conversation + Lead Profile */}
                  <div class="flex min-w-0 flex-1 gap-5 overflow-hidden">
                    <div class="flex-1 overflow-y-auto min-w-0">
                      <Conversation
                        lead={activeLead()}
                        messages={activeMessages()}
                        onSend={async (content) => {
                          const lead = activeLead();
                          if (!lead) return;
                          try {
                            await sendManualReply(lead.id, content);
                            await refetch();
                          } catch (e) {
                            setError(
                              e instanceof Error
                                ? e.message
                                : "Failed to send message",
                            );
                          }
                        }}
                      />
                    </div>

                    {/* Lead Profile sidebar */}
                    <aside class="w-[300px] shrink-0 overflow-y-auto rounded-xl bg-white p-5 shadow-soft">
                      <h2 class="text-xs font-bold uppercase tracking-[0.14em] text-ink/40">
                        Lead Profile
                      </h2>
                      <dl class="mt-4 space-y-3.5 text-sm">
                        <For
                          each={[
                            ["Name", activeLead()?.name || "-"],
                            ["Email", activeLead()?.email || "-"],
                            ["Company", activeLead()?.company || "-"],
                            ["Role", activeLead()?.role || "-"],
                            ["Use case", activeLead()?.useCase || "-"],
                            ["Budget", activeLead()?.budget || "-"],
                            ["Timeline", activeLead()?.timeline || "-"],
                            ["Score", String(activeLead()?.leadScore ?? "-")],
                          ]}
                        >
                          {([label, value]) => (
                            <div>
                              <dt class="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink/35">
                                {label}
                              </dt>
                              <dd class="mt-0.5 break-words font-medium text-ink">
                                {value}
                              </dd>
                            </div>
                          )}
                        </For>
                      </dl>

                      {/* Meeting section */}
                      <Show
                        when={
                          calendarConfigured() &&
                          activeLead() &&
                          !["dead", "converted"].includes(activeLead()!.status)
                        }
                      >
                        <div class="mt-5 border-t border-black/5 pt-4">
                          <div class="flex items-center justify-between">
                            <h3 class="text-xs font-bold uppercase tracking-[0.12em] text-ink/40">
                              <Calendar size={13} class="mr-1 inline" />
                              Meeting
                            </h3>
                            <Show
                              when={
                                activeLead()?.status !== "meeting_booked"
                              }
                            >
                              <button
                                type="button"
                                class="text-[11px] font-medium text-moss hover:text-moss/80 transition-colors"
                                onClick={() =>
                                  setShowingBookingForm(
                                    !showingBookingForm(),
                                  )
                                }
                              >
                                {showingBookingForm()
                                  ? "Cancel"
                                  : "Book Meeting"}
                              </button>
                            </Show>
                          </div>

                          {/* Show meeting link if already booked */}
                          <Show
                            when={
                              activeLead()?.status === "meeting_booked" ||
                              bookingResult()?.success
                            }
                          >
                            <div class="mt-2 space-y-2">
                              <Show
                                when={
                                  (() => {
                                    const lead = activeLead();
                                    const match =
                                      lead?.notes?.match(
                                        /Google Meet: ([^\]]+)/,
                                      );
                                    return match?.[1];
                                  })() as any
                                }
                              >
                                {(url) => (
                                  <a
                                    href={url()}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    class="block rounded-lg bg-moss/10 p-3 text-sm font-medium text-moss hover:bg-moss/20 transition-colors"
                                  >
                                    <Calendar size={14} class="mr-1 inline" />
                                    Join Google Meet
                                  </a>
                                )}
                              </Show>
                              <div class="text-[11px] text-ink/40">
                                Meeting confirmed
                              </div>
                            </div>
                          </Show>

                          {/* Booking form */}
                          <Show
                            when={
                              showingBookingForm() &&
                              activeLead()?.status !== "meeting_booked"
                            }
                          >
                            <form
                              class="mt-3 space-y-3"
                              onSubmit={async (event) => {
                                event.preventDefault();
                                const lead = activeLead();
                                if (!lead) return;
                                const form = event.currentTarget;
                                const data = new FormData(form);
                                const date = String(data.get("date") || "");
                                const time = String(data.get("time") || "");
                                const duration = Number(
                                  data.get("duration") || 30,
                                );
                                const attendeeEmail = String(
                                  data.get("attendeeEmail") || "",
                                );
                                const attendeeName = String(
                                  data.get("attendeeName") || "",
                                );

                                if (!date || !time) {
                                  setBookingError(
                                    "Date and time are required",
                                  );
                                  return;
                                }

                                const startDateTime = `${date}T${time}:00`;
                                const startMs = new Date(
                                  startDateTime,
                                ).getTime();
                                const endMs =
                                  startMs + duration * 60 * 1000;
                                const endDateTime = new Date(
                                  endMs,
                                ).toISOString();

                                setBookingSaving(true);
                                setBookingError(null);
                                try {
                                  const result = await bookMeeting(
                                    lead.id,
                                    {
                                      startTime: new Date(
                                        startMs,
                                      ).toISOString(),
                                      endTime: endDateTime,
                                      timeZone:
                                        Intl.DateTimeFormat()
                                          .resolvedOptions()
                                          .timeZone,
                                      summary: `Meeting with ${lead.name || lead.phoneNumber} - ${business()?.name || "TextRep"}`,
                                      attendeeEmail:
                                        attendeeEmail || undefined,
                                      attendeeName:
                                        attendeeName || undefined,
                                    },
                                  );
                                  setBookingResult(result);
                                  if (result.success) {
                                    setShowingBookingForm(false);
                                    refetch();
                                  } else {
                                    setBookingError(
                                      result.error ||
                                        "Booking failed",
                                    );
                                  }
                                } catch (e) {
                                  setBookingError(
                                    e instanceof Error
                                      ? e.message
                                      : "Booking failed",
                                  );
                                } finally {
                                  setBookingSaving(false);
                                }
                              }}
                            >
                              <label class="block text-xs">
                                <span class="font-medium text-ink/70">
                                  Date
                                </span>
                                <input
                                  name="date"
                                  type="date"
                                  class="mt-1 w-full rounded-lg border border-black/10 px-3 py-2 text-sm focus:border-ink/30 focus:outline-none"
                                  required
                                />
                              </label>
                              <label class="block text-xs">
                                <span class="font-medium text-ink/70">
                                  Time
                                </span>
                                <input
                                  name="time"
                                  type="time"
                                  class="mt-1 w-full rounded-lg border border-black/10 px-3 py-2 text-sm focus:border-ink/30 focus:outline-none"
                                  required
                                />
                              </label>
                              <label class="block text-xs">
                                <span class="font-medium text-ink/70">
                                  Duration
                                </span>
                                <select
                                  name="duration"
                                  class="mt-1 w-full rounded-lg border border-black/10 px-3 py-2 text-sm focus:border-ink/30 focus:outline-none"
                                >
                                  <option value="30">30 minutes</option>
                                  <option value="60">60 minutes</option>
                                </select>
                              </label>
                              <label class="block text-xs">
                                <span class="font-medium text-ink/70">
                                  Prospect email
                                </span>
                                <input
                                  name="attendeeEmail"
                                  type="email"
                                  value={activeLead()?.email || ""}
                                  class="mt-1 w-full rounded-lg border border-black/10 px-3 py-2 text-sm focus:border-ink/30 focus:outline-none"
                                  placeholder="for calendar invite"
                                />
                              </label>
                              <label class="block text-xs">
                                <span class="font-medium text-ink/70">
                                  Prospect name
                                </span>
                                <input
                                  name="attendeeName"
                                  value={activeLead()?.name || ""}
                                  class="mt-1 w-full rounded-lg border border-black/10 px-3 py-2 text-sm focus:border-ink/30 focus:outline-none"
                                />
                              </label>
                              <Show when={bookingError()}>
                                <div class="text-[11px] text-red-500">
                                  {bookingError()}
                                </div>
                              </Show>
                              <button
                                type="submit"
                                disabled={bookingSaving()}
                                class="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-moss px-3 py-2.5 text-sm font-medium text-white hover:bg-moss/90 disabled:opacity-50 transition-colors"
                              >
                                <Calendar size={14} />
                                {bookingSaving()
                                  ? "Booking..."
                                  : "Confirm Booking"}
                              </button>
                            </form>
                          </Show>
                        </div>
                      </Show>

                      <Show
                        when={!calendarConfigured() && activeLead()}
                      >
                        <div class="mt-5 border-t border-black/5 pt-4">
                          <div class="flex items-center gap-2 text-[11px] text-ink/35">
                            <Calendar size={12} />
                            Calendar not configured
                          </div>
                        </div>
                      </Show>

                      {/* Action buttons */}
                      <div class="mt-5 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          class="inline-flex items-center justify-center gap-2 rounded-lg bg-moss px-3 py-2.5 text-sm font-medium text-white hover:bg-moss/90 disabled:opacity-40 transition-colors"
                          disabled={!activeLead()}
                          onClick={async () => {
                            const lead = activeLead();
                            if (!lead) return;
                            await updateLead(lead.id, {
                              status: "converted",
                            });
                            refetch();
                          }}
                        >
                          <Save size={14} /> Convert
                        </button>
                        <button
                          type="button"
                          class="inline-flex items-center justify-center gap-2 rounded-lg border border-black/10 px-3 py-2.5 text-sm font-medium text-ink/60 hover:bg-mist disabled:opacity-40 transition-colors"
                          disabled={!activeLead()}
                          onClick={async () => {
                            const lead = activeLead();
                            if (!lead) return;
                            await updateLead(lead.id, {
                              status: "dead",
                            });
                            refetch();
                          }}
                        >
                          <Archive size={14} /> Archive
                        </button>
                      </div>
                    </aside>
                  </div>
                </div>
              </div>
            </Match>

            {/* ========== SETTINGS VIEW ========== */}
            <Match when={view() === "settings"}>
              <div class="overflow-y-auto px-6 py-6">
                <div class="grid gap-6 lg:grid-cols-[1fr_380px]">
                  <form
                    class="rounded-xl bg-white p-6 shadow-soft"
                    onSubmit={async (event) => {
                      event.preventDefault();
                      setSaving(true);
                      const form = event.currentTarget;
                      const data = new FormData(form);
                      const body = {
                        name: String(data.get("name") || ""),
                        description: String(data.get("description") || ""),
                        phoneNumber: String(data.get("phoneNumber") || ""),
                        ownerEmail: String(data.get("ownerEmail") || ""),
                        humanName: String(data.get("humanName") || ""),
                        agentName: String(data.get("agentName") || "Alex"),
                        agentPrompt: String(data.get("agentPrompt") || ""),
                        leadScoreThreshold: Number(data.get("leadScoreThreshold") || 70),
                      };
                      try {
                        if (currentBusiness().id) {
                          await updateBusiness(currentBusiness().id, body);
                        } else {
                          await createBusiness(body);
                        }
                        await refetch();
                      } catch (e) {
                        setError(e instanceof Error ? e.message : "Failed to save");
                      } finally {
                        setSaving(false);
                      }
                    }}
                  >
                    <h1 class="text-base font-semibold">
                      Business Profile
                    </h1>
                    <div class="mt-6 grid gap-5 md:grid-cols-2">
                      <label class="text-sm">
                        <span class="font-medium text-ink/70">
                          Business name
                        </span>
                        <input
                          name="name"
                          value={currentBusiness().name ?? ""}
                          class="mt-1 w-full rounded-lg border border-black/10 px-3 py-2.5 text-sm focus:border-ink/30 focus:outline-none"
                        />
                      </label>
                      <label class="text-sm">
                        <span class="font-medium text-ink/70">
                          TextRep number
                        </span>
                        <input
                          name="phoneNumber"
                          value={currentBusiness().phoneNumber ?? ""}
                          class="mt-1 w-full rounded-lg border border-black/10 px-3 py-2.5 text-sm focus:border-ink/30 focus:outline-none"
                        />
                      </label>
                      <label class="text-sm">
                        <span class="font-medium text-ink/70">
                          Owner email
                        </span>
                        <input
                          name="ownerEmail"
                          value={currentBusiness().ownerEmail ?? ""}
                          class="mt-1 w-full rounded-lg border border-black/10 px-3 py-2.5 text-sm focus:border-ink/30 focus:outline-none"
                        />
                      </label>
                      <label class="text-sm">
                        <span class="font-medium text-ink/70">
                          Agent name
                        </span>
                        <input
                          name="agentName"
                          value={currentBusiness().agentName ?? ""}
                          class="mt-1 w-full rounded-lg border border-black/10 px-3 py-2.5 text-sm focus:border-ink/30 focus:outline-none"
                        />
                      </label>
                      <label class="text-sm">
                        <span class="font-medium text-ink/70">
                          Human handoff name
                        </span>
                        <input
                          name="humanName"
                          value={currentBusiness().humanName ?? ""}
                          class="mt-1 w-full rounded-lg border border-black/10 px-3 py-2.5 text-sm focus:border-ink/30 focus:outline-none"
                        />
                      </label>
                      <label class="text-sm">
                        <span class="font-medium text-ink/70">
                          Hot lead threshold
                        </span>
                        <input
                          name="leadScoreThreshold"
                          type="number"
                          min="0"
                          max="100"
                          value={currentBusiness().leadScoreThreshold}
                          class="mt-1 w-full rounded-lg border border-black/10 px-3 py-2.5 text-sm focus:border-ink/30 focus:outline-none"
                        />
                      </label>

                      <label class="text-sm md:col-span-2">
                        <span class="font-medium text-ink/70">
                          Business description
                        </span>
                        <textarea
                          name="description"
                          rows="5"
                          class="mt-1 w-full rounded-lg border border-black/10 px-3 py-2.5 text-sm focus:border-ink/30 focus:outline-none"
                        >
                          {currentBusiness().description ?? ""}
                        </textarea>
                      </label>
                      <label class="text-sm md:col-span-2">
                        <span class="font-medium text-ink/70">
                          Agent instructions
                        </span>
                        <textarea
                          name="agentPrompt"
                          rows="6"
                          placeholder="Custom instructions for the AI agent, e.g. response style, deal-breakers, specific qualification criteria..."
                          class="mt-1 w-full rounded-lg border border-black/10 px-3 py-2.5 text-sm font-mono focus:border-ink/30 focus:outline-none"
                        >
                          {currentBusiness().agentPrompt ?? ""}
                        </textarea>
                      </label>
                    </div>
                    <button
                      type="submit"
                      class="mt-6 inline-flex items-center gap-2 rounded-lg bg-ink px-5 py-2.5 text-sm font-medium text-white hover:bg-ink/90 transition-colors"
                    >
                      <Save size={16} />{" "}
                      {saving() ? "Saving..." : "Save Changes"}
                    </button>
                  </form>

                  <aside class="rounded-xl bg-white p-6 shadow-soft">
                    <h2 class="text-base font-semibold">Product Docs</h2>
                    <label class="mt-4 flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-black/15 px-4 py-8 text-sm font-medium text-ink/50 hover:bg-mist hover:text-ink/70 transition-colors">
                      <Upload size={18} /> Upload file
                      <input
                        type="file"
                        accept=".txt,.md,.pdf,.csv"
                        class="hidden"
                        onChange={async (e) => {
                          const file = e.currentTarget.files?.[0];
                          if (!file) return;
                          try {
                            setError(null);
                            await uploadDoc(currentBusiness().id, file);
                            refetch();
                          } catch (err) {
                            setError(
                              err instanceof Error
                                ? err.message
                                : "Failed to upload doc",
                            );
                          }
                        }}
                      />
                    </label>
                    <div class="mt-5 space-y-2">
                      <For
                        each={(
                          dashboard()?.docs || []
                        ).filter(
                          (doc) => doc.businessId === currentBusiness().id,
                        )}
                      >
                        {(doc) => (
                          <div class="flex items-center gap-3 rounded-lg bg-mist px-4 py-3 text-sm">
                            <FileText size={16} class="text-ink/40" />
                            <div class="min-w-0 flex-1">
                              <div class="truncate font-medium text-ink">
                                {doc.filename}
                              </div>
                              <div class="flex items-center gap-1.5 text-xs text-ink/45">
                                <Show when={doc.status === "processing"}>
                                  <RefreshCw size={10} class="animate-spin" />
                                </Show>
                                <Show when={doc.status === "error"}>
                                  <span class="text-ember">error</span>
                                </Show>
                                <Show when={doc.status === "ready"}>
                                  ready
                                </Show>
                                <Show when={!["ready","processing","error"].includes(doc.status)}>
                                  {doc.status}
                                </Show>
                              </div>
                            </div>
                          </div>
                        )}
                      </For>
                    </div>
                  </aside>
                </div>
              </div>
            </Match>

            {/* ========== DEBUG VIEW ========== */}
            <Match when={view() === "debug"}>
              <div class="overflow-y-auto px-6 py-6">
                <div class="grid gap-6 lg:grid-cols-[360px_1fr]">
                  <aside class="rounded-xl bg-white p-6 shadow-soft">
                    <div class="flex items-center justify-between">
                      <h1 class="text-base font-semibold">Debug Status</h1>
                      <button
                        type="button"
                        title="Clear logs"
                        class="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-black/10 text-ink/50 hover:bg-mist hover:text-ink transition-colors"
                        onClick={async () => {
                          await clearDebugEvents();
                          await refetchDebugEvents();
                          await refetchDiagnostics();
                        }}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>

                    <Show when={diagnostics()}>
                      {(diag) => (
                        <div class="mt-5 space-y-4 text-sm">
                          <Show when={diag().likelyIssue}>
                            <div class="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                              {diag().likelyIssue}
                            </div>
                          </Show>

                          <div class="grid grid-cols-2 gap-2">
                            <For
                              each={[
                                [
                                  "Spectrum",
                                  diag().spectrum.listening
                                    ? "Listening"
                                    : diag().spectrum.connecting
                                      ? "Connecting"
                                      : diag().spectrum.connected
                                        ? "Connected"
                                        : "Off",
                                ],
                                [
                                  "Project ID",
                                  boolLabel(diag().photon.hasProjectId),
                                ],
                                [
                                  "Secret",
                                  boolLabel(diag().photon.hasProjectSecret),
                                ],
                                ["Dry run", boolLabel(diag().photon.dryRun)],
                                ["Store", diag().store],
                                [
                                  "Butterbase",
                                  boolLabel(diag().butterbase.configured),
                                ],
                              ]}
                            >
                              {([label, value]) => (
                                <div class="rounded-lg bg-mist p-3">
                                  <div class="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink/35">
                                    {label}
                                  </div>
                                  <div class="mt-0.5 font-medium text-ink">
                                    {value}
                                  </div>
                                </div>
                              )}
                            </For>
                          </div>

                          <div>
                            <div class="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink/35">
                              Business Numbers
                            </div>
                            <div class="mt-2 space-y-2">
                              <For each={diag().businesses}>
                                {(item) => (
                                  <div class="rounded-lg bg-mist p-3">
                                    <div class="font-medium text-ink">
                                      {item.name}
                                    </div>
                                    <div class="text-xs text-ink/50">
                                      {item.phoneNumber || "Not set"}
                                    </div>
                                  </div>
                                )}
                              </For>
                            </div>
                          </div>

                          <div class="space-y-1 text-xs text-ink/45">
                            <div>
                              Local webhook: {diag().server.localInboundUrl}
                            </div>
                            <div>
                              Last Spectrum event:{" "}
                              {diag().spectrum.lastEventAt || "-"}
                            </div>
                            <div>
                              Project:{" "}
                              {diag().spectrum.project?.name ||
                                diag().spectrum.project?.slug ||
                                "-"}
                            </div>
                          </div>
                        </div>
                      )}
                    </Show>
                  </aside>

                  <section class="rounded-xl bg-white p-6 shadow-soft">
                    <div class="flex items-center justify-between">
                      <h2 class="text-base font-semibold">Recent Events</h2>
                      <span class="text-xs text-ink/40">
                        {events().length} retained
                      </span>
                    </div>

                    <div class="mt-5 space-y-3">
                      <Show
                        when={events().length > 0}
                        fallback={
                          <div class="rounded-lg bg-mist p-5 text-sm text-ink/50">
                            No debug events yet. Send a text to the agent number
                            while the API server is running.
                          </div>
                        }
                      >
                        <For each={events()}>
                          {(event) => (
                            <div class="rounded-lg border border-black/5 p-4 transition hover:bg-mist/50">
                              <div class="flex flex-wrap items-center gap-2 text-sm">
                                <span
                                  class={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                    event.level === "error"
                                      ? "bg-red-100 text-red-600"
                                      : event.level === "warn"
                                        ? "bg-amber-100 text-amber-700"
                                        : "bg-moss/10 text-moss"
                                  }`}
                                >
                                  {event.level}
                                </span>
                                <span class="rounded bg-mist px-2 py-0.5 text-[10px] font-medium text-ink/60">
                                  {event.area}
                                </span>
                                <span class="font-medium text-ink">
                                  {event.message}
                                </span>
                                <span class="ml-auto text-xs text-ink/35">
                                  {new Date(
                                    event.timestamp,
                                  ).toLocaleTimeString()}
                                </span>
                              </div>
                              <Show when={detailText(event.details)}>
                                {(details) => (
                                  <pre class="mt-3 max-h-44 overflow-auto rounded-lg bg-mist p-3 text-xs text-ink/60">
                                    {details()}
                                  </pre>
                                )}
                              </Show>
                            </div>
                          )}
                        </For>
                      </Show>
                    </div>
                  </section>
                </div>
              </div>
            </Match>
          </Switch>
        </main>
      </div>
    </div>
      </Show>
    </Show>
  );
}
