import { useEffect } from "react";
import { Switch, Route, Router as WouterRouter, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuth as useClerkAuth, useSession, useUser } from "@clerk/clerk-react";
import { setAuthTokenGetter, customFetch, useGetCurrentAuthUser, getGetCurrentAuthUserQueryKey } from "@workspace/api-client-react";
import { useAuth } from "@workspace/replit-auth-web";
import NotFound from "@/pages/not-found";
import { AppLayout } from "@/components/layout";
import LandingPage from "@/pages/landing";
import AboutPage from "@/pages/about";
import SchedulePage from "@/pages/sessions";
import ChatPage from "@/pages/chat";
import AssignmentsPage from "@/pages/assignments";
import ProgressPage from "@/pages/progress";
import VideosPage from "@/pages/videos";
import PaymentsPage from "@/pages/payments";
import ParentReportsPage from "@/pages/parent-reports";
import ParentFeedbackViewPage from "@/pages/parent-feedback-view";
import OnboardingPage from "@/pages/onboarding";
import PrivacyPage from "@/pages/privacy";
import TermsPage from "@/pages/terms";
import TeamPage from "@/pages/team";
import TutorProfilePage from "@/pages/tutor-profile";

const queryClient = new QueryClient();

function ClerkTokenProvider() {
  const { session } = useSession();

  useEffect(() => {
    if (session) {
      setAuthTokenGetter(() => session.getToken());
    } else {
      setAuthTokenGetter(null);
    }
  }, [session]);

  return null;
}

// Keeps our DB copy of the user's name/avatar in sync with Clerk, so profile
// picture changes propagate to other users (chat, lists, etc.).
function ProfileSync() {
  const { isSignedIn, user } = useUser();
  const imageUrl = user?.imageUrl;
  const firstName = user?.firstName;
  const lastName = user?.lastName;
  const username = user?.username;

  useEffect(() => {
    if (!isSignedIn) return;
    customFetch("/api/auth/sync-profile", { method: "POST" }).catch(() => {
      /* not fatal, will retry on next profile change */
    });
  }, [isSignedIn, imageUrl, firstName, lastName, username]);

  return null;
}

type AuthRole = "tutor" | "student" | "parent" | "pending";

function ProtectedRoute({ component: Component, roles }: {
  component: React.ComponentType;
  /** Roles allowed on this page; anyone else is sent to the home page. */
  roles?: string[];
}) {
  const { isLoaded, isSignedIn } = useClerkAuth();
  const { user } = useAuth();
  const { user: clerkUser } = useUser();
  const [, navigate] = useLocation();

  // The role shown in Clerk can be out of date (an account last used with
  // another copy of the site still says "tutor" there). The server's copy
  // decides, and it also creates the user's row on first sign-in and fixes
  // Clerk. When the two differ, reload the Clerk user so every page agrees.
  const serverUser = useGetCurrentAuthUser({
    query: {
      // Per Clerk user, so signing in as someone else in the same tab refetches.
      queryKey: [...getGetCurrentAuthUserQueryKey(), clerkUser?.id ?? ""],
      enabled: Boolean(isLoaded && isSignedIn),
      staleTime: Infinity,
      retry: 1,
    },
  });
  const serverRole = serverUser.data?.user?.role as AuthRole | undefined;
  const role: AuthRole | undefined = serverRole ?? user?.role;
  const waitingForServer = Boolean(isSignedIn && serverUser.isPending && !serverUser.isError);

  useEffect(() => {
    if (serverRole && user && serverRole !== user.role) {
      clerkUser?.reload().catch(() => {});
    }
  }, [serverRole, user?.role, clerkUser]);

  const wrongRole = Boolean(roles && role && role !== "pending" && !roles.includes(role));

  useEffect(() => {
    if (waitingForServer) return;
    if (isLoaded && isSignedIn && role === "pending") {
      navigate("/onboarding");
    } else if (isLoaded && isSignedIn && wrongRole) {
      navigate("/");
    }
  }, [isLoaded, isSignedIn, role, wrongRole, waitingForServer, navigate]);

  if (!isLoaded || waitingForServer) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <div className="h-12 w-12 rounded-full border-4 border-primary border-t-transparent animate-spin" />
          <p className="text-muted-foreground font-medium">Loading...</p>
        </div>
      </div>
    );
  }

  if (!isSignedIn) {
    return <LandingPage />;
  }

  if (role === "pending" || wrongRole) {
    return null;
  }

  return (
    <AppLayout>
      <Component />
    </AppLayout>
  );
}

function Router() {
  return (
    <Switch>
      <Route path="/"><ProtectedRoute component={SchedulePage} /></Route>
      <Route path="/chat"><ProtectedRoute component={ChatPage} /></Route>
      <Route path="/assignments"><ProtectedRoute component={AssignmentsPage} /></Route>
      <Route path="/progress"><ProtectedRoute component={ProgressPage} /></Route>
      <Route path="/videos"><ProtectedRoute component={VideosPage} /></Route>
      <Route path="/payments"><ProtectedRoute component={PaymentsPage} /></Route>
      <Route path="/parent-reports"><ProtectedRoute component={ParentReportsPage} /></Route>
      <Route path="/parent-feedback"><ProtectedRoute component={ParentFeedbackViewPage} roles={["parent"]} /></Route>
      <Route path="/team"><ProtectedRoute component={TeamPage} roles={["tutor"]} /></Route>
      <Route path="/tutor-profile"><ProtectedRoute component={TutorProfilePage} roles={["tutor"]} /></Route>
      <Route path="/onboarding"><OnboardingPage /></Route>
      <Route path="/about"><AboutPage /></Route>
      <Route path="/privacy"><PrivacyPage /></Route>
      <Route path="/terms"><TermsPage /></Route>
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <ClerkTokenProvider />
        <ProfileSync />
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
