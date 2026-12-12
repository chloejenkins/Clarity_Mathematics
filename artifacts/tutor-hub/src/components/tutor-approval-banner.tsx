import { useQueryClient } from "@tanstack/react-query";
import {
  useListMyTutors,
  getListMyTutorsQueryKey,
  useApproveTutor,
  getListAvailabilityQueryKey,
} from "@workspace/api-client-react";
import { useAuth } from "@workspace/replit-auth-web";
import { ShieldCheck, Check } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";

/**
 * Tutors other than the owner are high schoolers too, so a parent approves
 * each child's tutor before lessons. A parent sees the tutor's profile and an
 * Approve button; a student sees that they're waiting on a parent.
 */
export function TutorApprovalBanner() {
  const { user } = useAuth();
  const enabled = user?.role === "student" || user?.role === "parent";
  const isParent = user?.role === "parent";
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: tutors } = useListMyTutors({
    query: { queryKey: getListMyTutorsQueryKey(), enabled, retry: false },
  });

  const approve = useApproveTutor({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListMyTutorsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListAvailabilityQueryKey() });
        toast({ title: "Tutor approved", description: "You can book lessons now." });
      },
      onError: () => toast({ title: "Something went wrong", variant: "destructive" }),
    },
  });

  const waiting = (tutors ?? []).filter((t) => t.needsApproval);
  if (!enabled || waiting.length === 0) return null;

  return (
    <div className="space-y-2 mb-5">
      {waiting.map((t) => (
        <div
          key={t.studentId}
          className="flex flex-wrap items-start gap-3 rounded-xl border border-primary/25 bg-primary/5 px-4 py-3 text-sm"
        >
          <Avatar className="h-10 w-10 shrink-0">
            {t.tutor.profileImageUrl && <AvatarImage src={t.tutor.profileImageUrl} alt="" />}
            <AvatarFallback>{t.tutor.name.slice(0, 1)}</AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-[12rem] space-y-1">
            <p className="flex items-center gap-1.5 font-semibold">
              <ShieldCheck className="h-4 w-4 text-primary shrink-0" aria-hidden />
              {isParent
                ? `Approve ${t.tutor.name} as ${t.studentName.split(" ")[0]}'s tutor?`
                : `Waiting for a parent to approve your tutor, ${t.tutor.name}`}
            </p>
            {(t.tutor.grade || t.tutor.subjects) && (
              <p className="text-muted-foreground">
                {[t.tutor.grade, t.tutor.subjects].filter(Boolean).join(" · ")}
              </p>
            )}
            {t.tutor.bio && <p className="text-muted-foreground">{t.tutor.bio}</p>}
            {!isParent && (
              <p className="text-muted-foreground">
                Ask your parent to sign in to Clarity (and link to your account if they haven't) to approve.
              </p>
            )}
          </div>
          {isParent && (
            <Button
              size="sm"
              className="rounded-lg gap-1 shrink-0"
              disabled={approve.isPending}
              onClick={() => approve.mutate({ studentId: t.studentId })}
            >
              <Check className="h-3.5 w-3.5" /> Approve
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}
