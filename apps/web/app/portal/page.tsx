"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { ROLE_HOME } from "@/lib/auth/role-routes";
import { PortalWaking } from "@/components/portal/portal-waking";

export default function PortalIndexPage() {
  const router = useRouter();
  const { user, isLoading, isSignedIn } = useCurrentUser();

  useEffect(() => {
    if (isLoading) return;
    if (!isSignedIn || !user) {
      router.replace("/portal/login");
      return;
    }
    router.replace(ROLE_HOME[user.role]);
  }, [isLoading, isSignedIn, user, router]);

  return <PortalWaking />;
}
