import { useUser } from "@clerk/clerk-react";
import { useGetCurrentAuthUser, getGetCurrentAuthUserQueryKey } from "@workspace/api-client-react";

/**
 * Whether the signed-in tutor is the business owner (the first tutor
 * account). The owner sees every tutor's lessons and payments, sets the
 * lesson price and confirms payments. Shares its cached request with the
 * sign-in check in App.tsx.
 */
export function useIsOwner(): boolean {
  const { isSignedIn, user } = useUser();
  const { data } = useGetCurrentAuthUser({
    query: {
      queryKey: [...getGetCurrentAuthUserQueryKey(), user?.id ?? ""],
      enabled: Boolean(isSignedIn),
      staleTime: Infinity,
      retry: 1,
    },
  });
  return Boolean(data?.user?.isOwner);
}
