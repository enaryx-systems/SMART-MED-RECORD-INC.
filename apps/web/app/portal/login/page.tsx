"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { SignIn, useClerk, useUser } from "@clerk/nextjs";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { ArrowLeft, CheckCircle2, ShieldCheck, UserPlus } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/portal/button";
import { ApiError } from "@/lib/api/client";
import { requestAccess } from "@/lib/api/workflow";

const FIELDS: { name: string; label: string; type?: string; required?: boolean }[] = [
  { name: "name", label: "Full name", required: true },
  { name: "firm", label: "Law firm / organization", required: true },
  { name: "email", label: "Work email", type: "email", required: true },
  { name: "phone", label: "Phone", type: "tel" },
];

/**
 * New users can't create their own login: they request access, the request
 * lands in Admin → Leads as a "Portal registration", and an admin verifies
 * them and issues credentials (or rejects the request).
 */
function RequestAccessForm({ onBack }: { onBack: () => void }) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    for (const k of Object.keys(data)) if (!data[k].trim()) delete data[k];
    setState("sending");
    setError("");
    try {
      await requestAccess(data);
      setState("sent");
    } catch (err) {
      setState("idle");
      setError(
        err instanceof ApiError
          ? Array.isArray(err.message)
            ? String(err.message[0])
            : err.message
          : "We couldn't send your request. Please try again.",
      );
    }
  }

  if (state === "sent")
    return (
      <div className="rounded-2xl border-2 border-pine/15 bg-white px-6 py-8 text-center">
        <CheckCircle2 size={36} className="mx-auto text-emerald" />
        <h2 className="mt-4 text-2xl text-pine">Request received</h2>
        <p className="mt-2 text-sm text-ink/60">
          Our team will verify your details and contact you with your sign-in credentials.
        </p>
        <Button variant="secondary" className="mt-6" onClick={onBack}>
          <ArrowLeft size={14} /> Back to sign in
        </Button>
      </div>
    );

  return (
    <form onSubmit={onSubmit} className="rounded-2xl border-2 border-pine/15 bg-white px-6 py-8">
      <h2 className="text-2xl text-pine">Request portal access</h2>
      <p className="mt-1 text-sm text-ink/60">
        Tell us who you are. We verify every request before issuing a login.
      </p>
      <div className="mt-6 space-y-4">
        {FIELDS.map((f) => (
          <label key={f.name} className="block">
            <span className="portal-field-label">
              {f.label}
              {f.required && <span className="text-red-500"> *</span>}
            </span>
            <input
              name={f.name}
              type={f.type ?? "text"}
              required={f.required}
              maxLength={200}
              className="portal-input"
            />
          </label>
        ))}
        <label className="block">
          <span className="portal-field-label">Message (optional)</span>
          <textarea
            name="message"
            rows={3}
            maxLength={2000}
            placeholder="Your role, how many cases a month, anything we should know"
            className="portal-input"
          />
        </label>
        {/* Honeypot: hidden from people, filled by bots. */}
        <input
          name="website"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="hidden"
        />
      </div>
      {error && <p className="mt-4 text-sm text-red-700">{error}</p>}
      <Button type="submit" className="mt-6 w-full" disabled={state === "sending"}>
        {state === "sending" ? "Sending…" : "Request access"}
      </Button>
      <button
        type="button"
        onClick={onBack}
        className="mt-4 flex w-full items-center justify-center gap-1.5 text-sm font-semibold text-emerald hover:text-pine"
      >
        <ArrowLeft size={14} /> Back to sign in
      </button>
    </form>
  );
}

/**
 * Signed in to Clerk, but there is no active portal account for that email
 * (not created by an admin, deactivated, or a different Clerk login). Without
 * this, /portal and /portal/login would bounce between each other blank.
 */
function NoAccessCard({ onRequest }: { onRequest: () => void }) {
  const { signOut } = useClerk();
  const { user } = useUser();
  const email = user?.primaryEmailAddress?.emailAddress;
  return (
    <div className="rounded-2xl border-2 border-pine/15 bg-white px-6 py-8">
      <h2 className="text-2xl text-pine">No portal access yet</h2>
      <p className="mt-2 text-sm text-ink/60">
        You&rsquo;re signed in{email ? ` as ${email}` : ""}, but this login isn&rsquo;t set up for
        the portal. Sign in with the account our team created for you, or request access.
      </p>
      <div className="mt-6 flex flex-col gap-2">
        <Button onClick={() => signOut({ redirectUrl: "/portal/login" })}>
          Sign out and use another account
        </Button>
        <Button variant="secondary" onClick={onRequest}>
          <UserPlus size={14} /> Request access
        </Button>
      </div>
    </div>
  );
}

export default function PortalLoginPage() {
  const [requesting, setRequesting] = useState(false);
  const router = useRouter();
  const { user, isSignedIn, noAccount, unreachable, retry } = useCurrentUser();
  // Already signed in with a working account → straight into the portal.
  useEffect(() => {
    if (isSignedIn && user) router.replace("/portal");
  }, [isSignedIn, user, router]);
  return (
    <main className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <section className="hidden bg-pine p-12 text-white lg:flex lg:flex-col">
        <Logo portal />
        <div className="my-auto max-w-lg">
          <span className="text-xs font-bold uppercase tracking-[.2em] text-gold">
            Secure client portal
          </span>
          <h1 className="mt-5 text-5xl leading-tight">
            Your cases, records, and insights—together.
          </h1>
          <p className="mt-6 leading-7 text-white/65">
            Track every matter from secure intake through physician-reviewed delivery.
          </p>
          <div className="mt-10 space-y-4">
            {[
              "Encrypted record upload",
              "Live case milestones and messages",
              "Source-cited AI medical intelligence",
              "Role-based access and audit logging",
            ].map((x) => (
              <div className="flex items-center gap-3 text-sm" key={x}>
                <CheckCircle2 size={18} className="text-gold" />
                {x}
              </div>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs text-white/50">
          <ShieldCheck size={16} /> HIPAA-aligned security controls
        </div>
      </section>

      <section className="flex items-center justify-center bg-ivory px-6 py-12">
        <div className="w-full max-w-md">
          <div className="mb-10 flex justify-center">
            <Logo />
          </div>
          {requesting ? (
            <RequestAccessForm onBack={() => setRequesting(false)} />
          ) : unreachable ? (
            <div className="rounded-2xl border-2 border-pine/15 bg-white px-6 py-8">
              <h2 className="text-2xl text-pine">Can&rsquo;t reach the server</h2>
              <p className="mt-2 text-sm text-ink/60">
                You&rsquo;re signed in, but the portal server didn&rsquo;t respond. It may still be
                waking up — wait a few seconds and try again.
              </p>
              <Button className="mt-6 w-full" onClick={retry}>
                Try again
              </Button>
            </div>
          ) : noAccount ? (
            <NoAccessCard onRequest={() => setRequesting(true)} />
          ) : isSignedIn ? (
            // Signed in and still loading the account: never render <SignIn>
            // here — Clerk would bounce a signed-in user straight back to
            // /portal and the two pages would loop.
            <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-pine/15 bg-white px-6 py-10 text-center">
              <span className="h-8 w-8 animate-spin rounded-full border-4 border-mint border-t-emerald" />
              <p className="font-semibold text-pine">Opening your portal…</p>
              <p className="text-sm text-ink/55">
                If nobody has used the portal for a while, the server takes up to a minute to wake
                up.
              </p>
            </div>
          ) : (
            <>
              <SignIn
                routing="hash"
                fallbackRedirectUrl="/portal"
                appearance={{
                  elements: {
                    rootBox: "mx-auto w-full",
                    cardBox: "w-full shadow-none",
                    card: "w-full rounded-2xl border-2 border-pine/15 bg-white px-6 py-8 shadow-none",
                    headerTitle: "text-pine text-2xl",
                    headerSubtitle: "text-ink/60",
                    formButtonPrimary:
                      "bg-pine hover:bg-emerald text-sm normal-case rounded-xl py-3.5",
                    formFieldInput:
                      "rounded-xl border-2 border-pine/25 bg-cream focus:border-emerald",
                    footerActionLink: "text-emerald hover:text-pine",
                    // Self sign-up is off: new users request access below instead.
                    footerAction: "hidden",
                  },
                }}
              />
              <div className="mt-5 flex items-center justify-center gap-2 rounded-xl border border-pine/15 bg-white px-4 py-3 text-sm text-ink/60">
                New to the portal?
                <button
                  type="button"
                  onClick={() => setRequesting(true)}
                  className="flex items-center gap-1 font-semibold text-emerald hover:text-pine"
                >
                  <UserPlus size={14} /> Request access
                </button>
              </div>
            </>
          )}

          {/* Seeded demo logins — local development only, never in a deployed build. */}
          {process.env.NODE_ENV === "development" && (
            <div className="mt-8 space-y-1 rounded-xl border border-mint bg-cream px-4 py-3 text-left text-xs text-ink/50">
              <p className="font-semibold text-ink/60">Demo accounts</p>
              <p>Admin: admin@smartmedrecords.com / AdminPortal123!</p>
              <p>Reviewer: reviewer@smartmedrecords.com / ReviewerPortal123!</p>
              <p>Billing: billing@smartmedrecords.com / BillingPortal123!</p>
              <p>Client (Blake & Associates): client@smartmedrecords.com / ClientPortal123!</p>
              <p>Client (Harborview Legal): attorney@harborviewlegal.com / ClientPortal123!</p>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
