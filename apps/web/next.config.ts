import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { withSentryConfig } from "@sentry/nextjs";

// The portal and the marketing site share this one Next app. On hosts where the
// API isn't reachable yet (e.g. the Vercel marketing deploy), leave
// NEXT_PUBLIC_PORTAL_ENABLED unset and every /portal/* request is redirected to
// the homepage instead of rendering a portal that can't talk to its backend.
// Set NEXT_PUBLIC_PORTAL_ENABLED=true (and redeploy) once the API is hosted.
const portalEnabled = process.env.NEXT_PUBLIC_PORTAL_ENABLED === "true";

const nextConfig: NextConfig = {
  output: "standalone",
  // apps/web is its own pnpm install (CLAUDE.md); pin Turbopack's root here so
  // it doesn't pick the repo-root lockfile and watch the API's files too.
  turbopack: { root: __dirname },
  experimental: {
    clientTraceMetadata: ["sentry-trace", "baggage"],
  },
  async redirects() {
    if (portalEnabled) return [];
    return [
      {
        source: "/portal/:path*",
        destination: "/",
        permanent: false,
      },
    ];
  },
};

// `next dev` keeps its cache in .next-dev, apart from `next build`'s .next: a
// build run while the dev server is up (e.g. `pnpm run quality`) otherwise
// overwrites the dev server's manifests and every page 500s with ENOENT.
export default (phase: string) =>
  withSentryConfig(
    { ...nextConfig, distDir: phase === PHASE_DEVELOPMENT_SERVER ? ".next-dev" : ".next" },
    {
      org: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
      silent: true,
      // No auth token configured yet — this only disables sourcemap upload, not
      // error reporting, which works the moment NEXT_PUBLIC_SENTRY_DSN is set.
      sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
    },
  );
