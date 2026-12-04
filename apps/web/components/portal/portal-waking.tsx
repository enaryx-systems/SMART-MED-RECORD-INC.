/** Shown while the session and account load — the free API can take up to a
 * minute to wake after being idle, so say so instead of a blank page. */
export function PortalWaking() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-ivory px-6 text-center">
      <span className="h-8 w-8 animate-spin rounded-full border-4 border-mint border-t-emerald" />
      <p className="text-base font-semibold text-pine">Opening your portal…</p>
      <p className="max-w-sm text-sm text-ink/55">
        If nobody has used the portal for a while, the server takes up to a minute to wake up.
      </p>
    </main>
  );
}
