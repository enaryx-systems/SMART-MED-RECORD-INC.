"use client";

import { Suspense, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Poppins } from "next/font/google";
import { ClerkProvider, useClerk } from "@clerk/nextjs";
import { PortalSidebar } from "@/components/portal/sidebar";
import { PortalHeader } from "@/components/portal/header";
import { MmrSplitPanel, MmrSplitProvider } from "@/components/portal/mmr-split";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { isAllowed, ROLE_HOME } from "@/lib/auth/role-routes";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-portal-heading",
});

// Clerk's default copy names the app after the Clerk application itself
// ("Sign in to ENARYX") — overridden here so it reads "Portal" regardless of
// what the Clerk dashboard project is named.
const CLERK_LOCALIZATION = {
  signIn: {
    start: {
      title: "Sign in to Portal",
      subtitle: "Welcome back! Please sign in to continue",
    },
  },
};

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <ClerkProvider localization={CLERK_LOCALIZATION}>
      <PortalLayoutInner>{children}</PortalLayoutInner>
    </ClerkProvider>
  );
}

function PortalLayoutInner({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { signOut } = useClerk();
  const { user, isLoading, isSignedIn } = useCurrentUser();

  useEffect(() => {
    if (pathname === "/portal/login" || pathname === "/portal") return;
    if (isLoading) return;
    if (!isSignedIn || !user) {
      router.replace("/portal/login");
      return;
    }
    if (!isAllowed(user.role, pathname)) {
      router.replace(ROLE_HOME[user.role]);
    }
  }, [pathname, isLoading, isSignedIn, user, router]);

  if (pathname === "/portal/login" || pathname === "/portal") {
    return <div className={`portal-shell ${poppins.variable}`}>{children}</div>;
  }

  if (isLoading || !user || !isAllowed(user.role, pathname)) {
    return (
      <div
        className={`portal-shell flex min-h-screen items-center justify-center bg-[linear-gradient(145deg,#f1e5c6_0%,#d9ede1_45%,#b9dac7_100%)] text-ink/50 ${poppins.variable}`}
      >
        Loading…
      </div>
    );
  }

  function onLogout() {
    signOut(() => router.replace("/portal/login"));
  }

  return (
    <div
      className={`portal-shell flex h-screen flex-col overflow-hidden bg-[linear-gradient(145deg,#f1e5c6_0%,#d9ede1_45%,#b9dac7_100%)] ${poppins.variable}`}
    >
      <PortalHeader user={user} onLogout={onLogout} />
      <MmrSplitProvider>
        <div className="flex flex-1 overflow-hidden">
          <Suspense fallback={null}>
            <PortalSidebar role={user.role} />
          </Suspense>
          <main className="no-scrollbar min-w-0 flex-1 overflow-y-auto px-4 py-6 lg:px-6 lg:py-8">
            {children}
          </main>
          {/* Merged records docked beside the page (split screen). */}
          <MmrSplitPanel />
        </div>
      </MmrSplitProvider>
    </div>
  );
}
