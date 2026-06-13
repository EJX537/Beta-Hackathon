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
    FileText,
    Flame,
    RefreshCw,
    Save,
    Settings,
    Trash2,
    Upload,
} from "lucide-solid";
import {
    addDemoDoc,
    clearDebugEvents,
    getDebugDiagnostics,
    getDebugEvents,
    getState,
    sendManualReply,
    updateBusiness,
    updateLead,
} from "./lib/api";
import type { Business, LeadStatus } from "./lib/types";
import { LeadCard } from "./components/LeadCard";
import { Conversation } from "./components/Conversation";
import { Metric } from "./components/Metric";

const statuses: LeadStatus[] = [
    "new",
    "qualifying",
    "warm",
    "hot",
    "converted",
    "dead",
];

export default function App() {
    async function loadDashboard() {
        try {
            return await getState();
        } catch (e) {
            setError(e instanceof Error ? e.message : "Failed to load dashboard");
            throw e;
        }
    }

    const [state, { refetch }] = createResource(loadDashboard);
    const [diagnostics, { refetch: refetchDiagnostics }] =
        createResource(getDebugDiagnostics);
    const [debugEvents, { refetch: refetchDebugEvents }] =
        createResource(getDebugEvents);
    const [activeLeadId, setActiveLeadId] = createSignal<string>();
    const [view, setView] = createSignal<"pipeline" | "settings" | "debug">(
        "pipeline",
    );
    const [saving, setSaving] = createSignal(false);
    const [error, setError] = createSignal<string | null>(null);

    const dashboard = createMemo(() => state.latest || state());
    const business = createMemo(() => dashboard()?.businesses[0]);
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

    const metrics = createMemo(() => ({
        total: leads().length,
        hot: leads().filter((lead) => lead.status === "hot").length,
        avgScore: leads().length
            ? Math.round(
                  leads().reduce((sum, lead) => sum + lead.leadScore, 0) /
                      leads().length,
              )
            : 0,
    }));

    async function refreshAll() {
        await Promise.all([
            refetch(),
            refetchDiagnostics(),
            refetchDebugEvents(),
        ]);
    }

    onMount(() => {
        const interval = setInterval(() => {
            refetch();
            refetchDiagnostics();
            refetchDebugEvents();
        }, 4000);
        onCleanup(() => clearInterval(interval));
    });

    async function saveBusiness(form: HTMLFormElement, current: Business) {
        setSaving(true);
        const data = new FormData(form);
        await updateBusiness(current.id, {
            name: String(data.get("name") || ""),
            description: String(data.get("description") || ""),
            phoneNumber: String(data.get("phoneNumber") || ""),
            ownerEmail: String(data.get("ownerEmail") || ""),
            slackWebhookUrl: String(data.get("slackWebhookUrl") || ""),
            calendlyUrl: String(data.get("calendlyUrl") || ""),
            humanName: String(data.get("humanName") || ""),
            agentName: String(data.get("agentName") || "Alex"),
            leadScoreThreshold: Number(data.get("leadScoreThreshold") || 70),
        });
        await refetch();
        setSaving(false);
    }

    const events = createMemo(() => debugEvents()?.events || []);

    function boolLabel(value: boolean) {
        return value ? "Yes" : "No";
    }

    function detailText(details: Record<string, unknown> | undefined) {
        return details ? JSON.stringify(details, null, 2) : "";
    }

    return (
        <div class="min-h-screen bg-mist">
            <Show when={error()}>
                <div class="bg-red-50 border-l-4 border-red-400 p-4 mb-4">
                    <p class="text-red-700">{error()}</p>
                </div>
            </Show>
            <header class="border-b border-black/10 bg-white">
                <div class="mx-auto flex max-w-7xl items-center justify-between px-5 py-4">
                    <div>
                        <div class="text-lg font-semibold tracking-tight">
                            TextRep
                        </div>
                        <div class="text-xs text-ink/60">
                            {business()?.name || "AI sales agent"} dashboard
                        </div>
                    </div>
                    <div class="flex items-center gap-2">
                        <button
                            type="button"
                            title="Refresh"
                            class="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-black/10 bg-white hover:bg-mist"
                            onClick={() => refreshAll()}
                        >
                            <RefreshCw size={18} />
                        </button>
                        <button
                            type="button"
                            class={`inline-flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium ${
                                view() === "pipeline"
                                    ? "bg-ink text-white"
                                    : "border border-black/10 bg-white text-ink"
                            }`}
                            onClick={() => setView("pipeline")}
                        >
                            <Flame size={16} /> Pipeline
                        </button>
                        <button
                            type="button"
                            class={`inline-flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium ${
                                view() === "settings"
                                    ? "bg-ink text-white"
                                    : "border border-black/10 bg-white text-ink"
                            }`}
                            onClick={() => setView("settings")}
                        >
                            <Settings size={16} /> Settings
                        </button>
                        <button
                            type="button"
                            class={`inline-flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium ${
                                view() === "debug"
                                    ? "bg-ink text-white"
                                    : "border border-black/10 bg-white text-ink"
                            }`}
                            onClick={() => setView("debug")}
                        >
                            <Activity size={16} /> Debug
                        </button>
                    </div>
                </div>
            </header>

            <main class="mx-auto max-w-7xl px-5 py-6">
                <Show when={state.loading && !dashboard()}>
                    <div class="rounded-lg border border-black/10 bg-white p-5 text-sm shadow-soft">
                        Loading dashboard...
                    </div>
                </Show>

                <Switch>
                    <Match when={view() === "pipeline"}>
                        <div class="grid gap-4 md:grid-cols-3">
                            <Metric
                                label="Total leads"
                                value={metrics().total}
                            />
                            <Metric
                                label="Hot leads"
                                value={metrics().hot}
                                tone="hot"
                            />
                            <Metric
                                label="Average score"
                                value={metrics().avgScore}
                                tone="calm"
                            />
                        </div>

                        <div class="mt-6 grid gap-5 lg:grid-cols-[minmax(320px,420px)_1fr]">
                            <section class="space-y-3">
                                <div class="flex items-center justify-between">
                                    <h1 class="text-base font-semibold">
                                        Pipeline
                                    </h1>
                                    <span class="text-xs text-ink/55">
                                        {business()?.phoneNumber}
                                    </span>
                                </div>
                                <For each={statuses}>
                                    {(status) => {
                                        const group = createMemo(() =>
                                            leads().filter(
                                                (lead) =>
                                                    lead.status === status,
                                            ),
                                        );
                                        return (
                                            <div>
                                                <div class="mb-2 flex items-center justify-between text-xs font-semibold uppercase tracking-[0.14em] text-ink/55">
                                                    <span>{status}</span>
                                                    <span>
                                                        {group().length}
                                                    </span>
                                                </div>
                                                <div class="space-y-2">
                                                    <For each={group()}>
                                                        {(lead) => (
                                                            <LeadCard
                                                                lead={lead}
                                                                active={
                                                                    activeLead()
                                                                        ?.id ===
                                                                    lead.id
                                                                }
                                                                onSelect={() =>
                                                                    setActiveLeadId(
                                                                        lead.id,
                                                                    )
                                                                }
                                                            />
                                                        )}
                                                    </For>
                                                </div>
                                            </div>
                                        );
                                    }}
                                </For>
                            </section>

                            <div class="grid gap-5 xl:grid-cols-[1fr_320px]">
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
                                <aside class="rounded-lg border border-black/10 bg-white p-4 shadow-soft">
                                    <h2 class="text-sm font-semibold">
                                        Lead Profile
                                    </h2>
                                    <dl class="mt-4 space-y-3 text-sm">
                                        <For
                                            each={[
                                                [
                                                    "Name",
                                                    activeLead()?.name || "-",
                                                ],
                                                [
                                                    "Email",
                                                    activeLead()?.email || "-",
                                                ],
                                                [
                                                    "Company",
                                                    activeLead()?.company ||
                                                        "-",
                                                ],
                                                [
                                                    "Role",
                                                    activeLead()?.role || "-",
                                                ],
                                                [
                                                    "Use case",
                                                    activeLead()?.useCase ||
                                                        "-",
                                                ],
                                                [
                                                    "Budget",
                                                    activeLead()?.budget || "-",
                                                ],
                                                [
                                                    "Timeline",
                                                    activeLead()?.timeline ||
                                                        "-",
                                                ],
                                                [
                                                    "Score",
                                                    activeLead()?.leadScore ??
                                                        "-",
                                                ],
                                            ]}
                                        >
                                            {([label, value]) => (
                                                <div>
                                                    <dt class="text-xs uppercase tracking-[0.12em] text-ink/45">
                                                        {label}
                                                    </dt>
                                                    <dd class="mt-1 break-words text-ink">
                                                        {value}
                                                    </dd>
                                                </div>
                                            )}
                                        </For>
                                    </dl>
                                    <div class="mt-5 grid grid-cols-2 gap-2">
                                        <button
                                            type="button"
                                            class="inline-flex items-center justify-center gap-2 rounded-lg bg-moss px-3 py-2 text-sm font-medium text-white"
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
                                            <Save size={15} /> Convert
                                        </button>
                                        <button
                                            type="button"
                                            class="inline-flex items-center justify-center gap-2 rounded-lg border border-black/10 px-3 py-2 text-sm font-medium"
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
                                            <Archive size={15} /> Archive
                                        </button>
                                    </div>
                                </aside>
                            </div>
                        </div>
                    </Match>

                    <Match when={view() === "settings"}>
                        <Show when={business()}>
                            {(current) => (
                                <div class="grid gap-5 lg:grid-cols-[1fr_380px]">
                                    <form
                                        class="rounded-lg border border-black/10 bg-white p-5 shadow-soft"
                                        onSubmit={(event) => {
                                            event.preventDefault();
                                            saveBusiness(
                                                event.currentTarget,
                                                current(),
                                            );
                                        }}
                                    >
                                        <h1 class="text-base font-semibold">
                                            Business Profile
                                        </h1>
                                        <div class="mt-5 grid gap-4 md:grid-cols-2">
                                            <label class="text-sm">
                                                <span class="font-medium">
                                                    Business name
                                                </span>
                                                <input
                                                    name="name"
                                                    value={current().name}
                                                    class="mt-1 w-full rounded-lg border border-black/10 px-3 py-2"
                                                />
                                            </label>
                                            <label class="text-sm">
                                                <span class="font-medium">
                                                    TextRep number
                                                </span>
                                                <input
                                                    name="phoneNumber"
                                                    value={
                                                        current().phoneNumber
                                                    }
                                                    class="mt-1 w-full rounded-lg border border-black/10 px-3 py-2"
                                                />
                                            </label>
                                            <label class="text-sm">
                                                <span class="font-medium">
                                                    Owner email
                                                </span>
                                                <input
                                                    name="ownerEmail"
                                                    value={current().ownerEmail}
                                                    class="mt-1 w-full rounded-lg border border-black/10 px-3 py-2"
                                                />
                                            </label>
                                            <label class="text-sm">
                                                <span class="font-medium">
                                                    Agent name
                                                </span>
                                                <input
                                                    name="agentName"
                                                    value={current().agentName}
                                                    class="mt-1 w-full rounded-lg border border-black/10 px-3 py-2"
                                                />
                                            </label>
                                            <label class="text-sm">
                                                <span class="font-medium">
                                                    Human handoff name
                                                </span>
                                                <input
                                                    name="humanName"
                                                    value={
                                                        current().humanName ||
                                                        ""
                                                    }
                                                    class="mt-1 w-full rounded-lg border border-black/10 px-3 py-2"
                                                />
                                            </label>
                                            <label class="text-sm">
                                                <span class="font-medium">
                                                    Hot lead threshold
                                                </span>
                                                <input
                                                    name="leadScoreThreshold"
                                                    type="number"
                                                    min="0"
                                                    max="100"
                                                    value={
                                                        current()
                                                            .leadScoreThreshold
                                                    }
                                                    class="mt-1 w-full rounded-lg border border-black/10 px-3 py-2"
                                                />
                                            </label>
                                            <label class="text-sm md:col-span-2">
                                                <span class="font-medium">
                                                    Slack webhook URL
                                                </span>
                                                <input
                                                    name="slackWebhookUrl"
                                                    value={
                                                        current()
                                                            .slackWebhookUrl ||
                                                        ""
                                                    }
                                                    class="mt-1 w-full rounded-lg border border-black/10 px-3 py-2"
                                                />
                                            </label>
                                            <label class="text-sm md:col-span-2">
                                                <span class="font-medium">
                                                    Calendly URL
                                                </span>
                                                <input
                                                    name="calendlyUrl"
                                                    value={
                                                        current().calendlyUrl ||
                                                        ""
                                                    }
                                                    class="mt-1 w-full rounded-lg border border-black/10 px-3 py-2"
                                                />
                                            </label>
                                            <label class="text-sm md:col-span-2">
                                                <span class="font-medium">
                                                    Business description
                                                </span>
                                                <textarea
                                                    name="description"
                                                    rows="5"
                                                    class="mt-1 w-full rounded-lg border border-black/10 px-3 py-2"
                                                >
                                                    {current().description}
                                                </textarea>
                                            </label>
                                        </div>
                                        <button
                                            type="submit"
                                            class="mt-5 inline-flex items-center gap-2 rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white"
                                        >
                                            <Save size={16} />{" "}
                                            {saving() ? "Saving" : "Save"}
                                        </button>
                                    </form>

                                    <aside class="rounded-lg border border-black/10 bg-white p-5 shadow-soft">
                                        <h2 class="text-base font-semibold">
                                            Product Docs
                                        </h2>
                                        <button
                                            type="button"
                                            class="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-black/25 px-4 py-8 text-sm font-medium hover:bg-mist"
                                            onClick={async () => {
                                                try {
                                                    await addDemoDoc(current().id);
                                                    refetch();
                                                } catch (e) {
                                                    setError(
                                                        e instanceof Error
                                                            ? e.message
                                                            : "Failed to add doc",
                                                    );
                                                }
                                            }}
                                        >
                                            <Upload size={18} /> Add demo doc
                                        </button>
                                        <div class="mt-4 space-y-2">
                                            <For
                                                each={(
                                                    dashboard()?.docs || []
                                                ).filter(
                                                    (doc) =>
                                                        doc.businessId ===
                                                        current().id,
                                                )}
                                            >
                                                {(doc) => (
                                                    <div class="flex items-center gap-3 rounded-lg bg-mist p-3 text-sm">
                                                        <FileText size={16} />
                                                        <div class="min-w-0">
                                                            <div class="truncate font-medium">
                                                                {doc.filename}
                                                            </div>
                                                            <div class="text-xs text-ink/55">
                                                                {doc.status}
                                                            </div>
                                                        </div>
                                                    </div>
                                                )}
                                            </For>
                                        </div>
                                    </aside>
                                </div>
                            )}
                        </Show>
                    </Match>

                    <Match when={view() === "debug"}>
                        <div class="grid gap-5 lg:grid-cols-[360px_1fr]">
                            <aside class="rounded-lg border border-black/10 bg-white p-5 shadow-soft">
                                <div class="flex items-center justify-between">
                                    <h1 class="text-base font-semibold">
                                        Debug Status
                                    </h1>
                                    <button
                                        type="button"
                                        title="Clear logs"
                                        class="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-black/10 hover:bg-mist"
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
                                        <div class="mt-4 space-y-4 text-sm">
                                            <Show when={diag().likelyIssue}>
                                                <div class="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950">
                                                    {diag().likelyIssue}
                                                </div>
                                            </Show>

                                            <div class="grid grid-cols-2 gap-2">
                                                <For
                                                    each={[
                                                        [
                                                            "Spectrum",
                                                            diag().spectrum
                                                                .listening
                                                                ? "Listening"
                                                                : diag()
                                                                        .spectrum
                                                                        .connecting
                                                                  ? "Connecting"
                                                                  : diag()
                                                                          .spectrum
                                                                          .connected
                                                                    ? "Connected"
                                                                    : "Off",
                                                        ],
                                                        [
                                                            "Project ID",
                                                            boolLabel(
                                                                diag().photon
                                                                    .hasProjectId,
                                                            ),
                                                        ],
                                                        [
                                                            "Secret",
                                                            boolLabel(
                                                                diag().photon
                                                                    .hasProjectSecret,
                                                            ),
                                                        ],
                                                        [
                                                            "Dry run",
                                                            boolLabel(
                                                                diag().photon
                                                                    .dryRun,
                                                            ),
                                                        ],
                                                        ["Store", diag().store],
                                                        [
                                                            "Butterbase",
                                                            boolLabel(
                                                                diag()
                                                                    .butterbase
                                                                    .configured,
                                                            ),
                                                        ],
                                                    ]}
                                                >
                                                    {([label, value]) => (
                                                        <div class="rounded-lg bg-mist p-3">
                                                            <div class="text-xs uppercase tracking-[0.12em] text-ink/45">
                                                                {label}
                                                            </div>
                                                            <div class="mt-1 font-medium">
                                                                {value}
                                                            </div>
                                                        </div>
                                                    )}
                                                </For>
                                            </div>

                                            <div>
                                                <div class="text-xs font-semibold uppercase tracking-[0.12em] text-ink/45">
                                                    Business Numbers
                                                </div>
                                                <div class="mt-2 space-y-2">
                                                    <For
                                                        each={diag().businesses}
                                                    >
                                                        {(item) => (
                                                            <div class="rounded-lg bg-mist p-3">
                                                                <div class="font-medium">
                                                                    {item.name}
                                                                </div>
                                                                <div class="text-ink/60">
                                                                    {item.phoneNumber ||
                                                                        "Not set"}
                                                                </div>
                                                            </div>
                                                        )}
                                                    </For>
                                                </div>
                                            </div>

                                            <div class="space-y-1 text-xs text-ink/55">
                                                <div>
                                                    Local webhook:{" "}
                                                    {
                                                        diag().server
                                                            .localInboundUrl
                                                    }
                                                </div>
                                                <div>
                                                    Last Spectrum event:{" "}
                                                    {diag().spectrum
                                                        .lastEventAt || "-"}
                                                </div>
                                                <div>
                                                    Project:{" "}
                                                    {diag().spectrum.project
                                                        ?.name ||
                                                        diag().spectrum.project
                                                            ?.slug ||
                                                        "-"}
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </Show>
                            </aside>

                            <section class="rounded-lg border border-black/10 bg-white p-5 shadow-soft">
                                <div class="flex items-center justify-between">
                                    <h2 class="text-base font-semibold">
                                        Recent Events
                                    </h2>
                                    <span class="text-xs text-ink/55">
                                        {events().length} retained
                                    </span>
                                </div>

                                <div class="mt-4 space-y-3">
                                    <Show
                                        when={events().length > 0}
                                        fallback={
                                            <div class="rounded-lg bg-mist p-4 text-sm text-ink/60">
                                                No debug events yet. Send a text
                                                to the agent number while the
                                                API server is running.
                                            </div>
                                        }
                                    >
                                        <For each={events()}>
                                            {(event) => (
                                                <div class="rounded-lg border border-black/10 p-3">
                                                    <div class="flex flex-wrap items-center gap-2 text-sm">
                                                        <span
                                                            class={`rounded px-2 py-0.5 text-xs font-semibold uppercase ${
                                                                event.level ===
                                                                "error"
                                                                    ? "bg-red-100 text-red-700"
                                                                    : event.level ===
                                                                        "warn"
                                                                      ? "bg-amber-100 text-amber-800"
                                                                      : "bg-moss/10 text-moss"
                                                            }`}
                                                        >
                                                            {event.level}
                                                        </span>
                                                        <span class="rounded bg-mist px-2 py-0.5 text-xs font-medium">
                                                            {event.area}
                                                        </span>
                                                        <span class="font-medium">
                                                            {event.message}
                                                        </span>
                                                        <span class="ml-auto text-xs text-ink/45">
                                                            {new Date(
                                                                event.timestamp,
                                                            ).toLocaleTimeString()}
                                                        </span>
                                                    </div>
                                                    <Show
                                                        when={detailText(
                                                            event.details,
                                                        )}
                                                    >
                                                        {(details) => (
                                                            <pre class="mt-3 max-h-44 overflow-auto rounded bg-mist p-3 text-xs text-ink/70">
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
                    </Match>
                </Switch>
            </main>
        </div>
    );
}
