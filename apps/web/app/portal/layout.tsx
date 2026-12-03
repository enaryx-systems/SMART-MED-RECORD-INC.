"use client";

import { Suspense, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Onest } from "next/font/google";
import { ClerkProvider, useClerk } from "@clerk/nextjs";
import { PortalSidebar } from "@/components/portal/sidebar";
import { PortalHeader } from "@/components/portal/header";
import { MmrSplitPanel, MmrSplitProvider } from "@/components/portal/mmr-split";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { isAllowed, ROLE_HOME } from "@/lib/auth/role-routes";

const onest = Onest({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-portal",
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

/** Menus rendered into document.body sit outside .portal-shell — give body the font too. */
function useBodyFont() {
  useEffect(() => {
    document.body.classList.add(onest.variable, "portal-body");
    return () => document.body.classList.remove(onest.variable, "portal-body");
  }, []);
}

function PortalLayoutInner({ children }: { children: React.ReactNode }) {
  useBodyFont();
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
    return <div className={`portal-shell ${onest.variable}`}>{children}</div>;
  }

  if (isLoading || !user || !isAllowed(user.role, pathname)) {
    return (
      <div
        className={`portal-shell flex min-h-screen items-center justify-center bg-[linear-gradient(180deg,#E4EFEB_0%,#EEF4F1_45%,#F6F8F7_100%)] text-ink/50 ${onest.variable}`}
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
      className={`portal-shell flex h-screen flex-col overflow-hidden bg-[linear-gradient(180deg,#E4EFEB_0%,#EEF4F1_45%,#F6F8F7_100%)] ${onest.variable}`}
    >
      <PortalHeader user={user} onLogout={onLogout} />
      <MmrSplitProvider>
        <div className="flex flex-1 overflow-hidden">
          <Suspense fallback={null}>
            <PortalSidebar role={user.role} />
          </Suspense>
          <main className="no-scrollbar min-w-0 flex-1 overflow-y-auto px-3 py-4 sm:px-5 sm:py-6 lg:px-8 lg:py-7">
            {children}
          </main>
          {/* Merged records docked beside the page (split screen). */}
          <MmrSplitPanel />
        </div>
      </MmrSplitProvider>
    </div>
  );
}
