import { createSignal, Show } from "solid-js";
import { BarChart3, Mail, Lock, Loader, Shield } from "lucide-solid";
import { login, signup, verifyEmail } from "../lib/api";

interface LoginProps {
  onLogin: (token: string) => void;
}

export default function Login(props: LoginProps) {
  const [mode, setMode] = createSignal<"login" | "signup">("login");
  const [email, setEmail] = createSignal("");
  const [password, setPassword] = createSignal("");
  const [code, setCode] = createSignal("");
  const [error, setError] = createSignal<string | null>(null);
  const [loading, setLoading] = createSignal(false);
  const [needsVerification, setNeedsVerification] = createSignal(false);

  async function handleSubmit(event: Event) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (mode() === "signup") {
        await signup(email(), password());
        // Signup sends verification email — show code input
        setNeedsVerification(true);
      } else {
        const token = await login(email(), password());
        localStorage.setItem("textrep_token", token);
        props.onLogin(token);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerify(event: Event) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      await verifyEmail(email(), code());
      // Email verified — now log in
      const token = await login(email(), password());
      localStorage.setItem("textrep_token", token);
      props.onLogin(token);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Verification failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div class="flex min-h-screen bg-mist">
      {/* Left panel - branding */}
      <div class="hidden flex-1 flex-col justify-center bg-ink px-16 lg:flex">
        <div class="flex items-center gap-3">
          <div class="flex h-12 w-12 items-center justify-center rounded-xl bg-moss">
            <BarChart3 size={24} class="text-white" />
          </div>
          <span class="text-2xl font-bold text-white">TextRep</span>
        </div>
        <p class="mt-6 max-w-md text-lg leading-relaxed text-white/60">
          AI sales agent for iMessage and SMS. Qualify leads, book meetings, and
          close deals — automatically.
        </p>
      </div>

      {/* Right panel - form */}
      <div class="flex flex-1 items-center justify-center px-6">
        <div class="w-full max-w-sm">
          {/* Mobile logo */}
          <div class="mb-8 flex items-center justify-center gap-2 lg:hidden">
            <div class="flex h-10 w-10 items-center justify-center rounded-lg bg-moss">
              <BarChart3 size={20} class="text-white" />
            </div>
            <span class="text-xl font-bold text-ink">TextRep</span>
          </div>

          <Show when={!needsVerification()}>
            {/* ====== SIGNUP / LOGIN FORM ====== */}
            <h1 class="text-2xl font-bold text-ink">
              {mode() === "login" ? "Welcome back" : "Create account"}
            </h1>
            <p class="mt-1 text-sm text-ink/50">
              {mode() === "login"
                ? "Sign in to your dashboard"
                : "Set up your TextRep account"}
            </p>

            <form class="mt-8 space-y-4" onSubmit={handleSubmit}>
              <label class="block text-sm">
                <span class="font-medium text-ink/70">Email</span>
                <div class="mt-1 flex items-center rounded-lg border border-black/10 bg-white px-3 focus-within:border-ink/30 transition-colors">
                  <Mail size={16} class="text-ink/30" />
                  <input
                    type="email"
                    required
                    value={email()}
                    onInput={(e) => setEmail(e.currentTarget.value)}
                    class="w-full px-2 py-2.5 text-sm focus:outline-none"
                    placeholder="you@company.com"
                  />
                </div>
              </label>

              <label class="block text-sm">
                <span class="font-medium text-ink/70">Password</span>
                <div class="mt-1 flex items-center rounded-lg border border-black/10 bg-white px-3 focus-within:border-ink/30 transition-colors">
                  <Lock size={16} class="text-ink/30" />
                  <input
                    type="password"
                    required
                    value={password()}
                    onInput={(e) => setPassword(e.currentTarget.value)}
                    class="w-full px-2 py-2.5 text-sm focus:outline-none"
                    placeholder="Enter your password"
                  />
                </div>
              </label>

              <Show when={error()}>
                <div class="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {error()}
                </div>
              </Show>

              <button
                type="submit"
                disabled={loading()}
                class="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-ink px-4 py-3 text-sm font-medium text-white hover:bg-ink/90 disabled:opacity-50 transition-colors"
              >
                {loading() ? <Loader size={16} class="animate-spin" /> : null}
                {mode() === "login" ? "Sign in" : "Create account"}
              </button>
            </form>

            <p class="mt-6 text-center text-sm text-ink/50">
              {mode() === "login" ? (
                <>
                  Don't have an account?{" "}
                  <button
                    type="button"
                    class="font-medium text-moss hover:text-moss/80 transition-colors"
                    onClick={() => { setMode("signup"); setError(null); }}
                  >
                    Sign up
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{" "}
                  <button
                    type="button"
                    class="font-medium text-moss hover:text-moss/80 transition-colors"
                    onClick={() => { setMode("login"); setError(null); }}
                  >
                    Sign in
                  </button>
                </>
              )}
            </p>
          </Show>

          <Show when={needsVerification()}>
            {/* ====== VERIFICATION CODE FORM ====== */}
            <h1 class="text-2xl font-bold text-ink">Check your email</h1>
            <p class="mt-1 text-sm text-ink/50">
              We sent a 6-digit verification code to{" "}
              <span class="font-medium text-ink">{email()}</span>
            </p>

            <form class="mt-8 space-y-4" onSubmit={handleVerify}>
              <label class="block text-sm">
                <span class="font-medium text-ink/70">Verification code</span>
                <div class="mt-1 flex items-center rounded-lg border border-black/10 bg-white px-3 focus-within:border-ink/30 transition-colors">
                  <Shield size={16} class="text-ink/30" />
                  <input
                    type="text"
                    required
                    maxlength={6}
                    pattern="[0-9]{6}"
                    inputMode="numeric"
                    value={code()}
                    onInput={(e) => setCode(e.currentTarget.value.replace(/[^0-9]/g, "").slice(0, 6))}
                    class="w-full px-2 py-2.5 text-sm tracking-[0.3em] text-center font-mono text-lg focus:outline-none"
                    placeholder="000000"
                  />
                </div>
              </label>

              <Show when={error()}>
                <div class="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {error()}
                </div>
              </Show>

              <button
                type="submit"
                disabled={loading() || code().length !== 6}
                class="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-ink px-4 py-3 text-sm font-medium text-white hover:bg-ink/90 disabled:opacity-50 transition-colors"
              >
                {loading() ? <Loader size={16} class="animate-spin" /> : null}
                Verify & Sign in
              </button>

              <button
                type="button"
                class="w-full text-center text-sm text-ink/50 hover:text-ink/70 transition-colors"
                onClick={() => { setNeedsVerification(false); setError(null); setCode(""); }}
              >
                Back to sign in
              </button>
            </form>
          </Show>
        </div>
      </div>
    </div>
  );
}
