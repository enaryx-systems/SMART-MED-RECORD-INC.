"use client";

import { useAuth } from "@clerk/nextjs";
import { useQuery } from "@tanstack/react-query";
import { ApiError, fetchMe } from "@/lib/api/client";

// Clerk owns identity/session; role and organizationId still live in our own
// Prisma User table, so every portal page that needs them fetches /auth/me
// once (cached) rather than decoding a locally-stored session blob.
export function useCurrentUser() {
  const { isLoaded, isSignedIn } = useAuth();
  const query = useQuery({
    queryKey: ["me"],
    queryFn: fetchMe,
    enabled: isLoaded && !!isSignedIn,
    retry: 1,
    staleTime: 5 * 60 * 1000,
  });

  return {
    user: query.data ?? null,
    isLoading: !isLoaded || (!!isSignedIn && query.isLoading),
    isSignedIn: !!isSignedIn,
    /** Signed in to Clerk, but the API has no active portal account for them. */
    noAccount:
      !!isSignedIn &&
      query.error instanceof ApiError &&
      [401, 403, 404].includes(query.error.status),
    /** Signed in, but the API couldn't be reached (asleep, down, or blocked). */
    unreachable: !!isSignedIn && query.isError && !(query.error instanceof ApiError),
    retry: () => void query.refetch(),
  };
}
