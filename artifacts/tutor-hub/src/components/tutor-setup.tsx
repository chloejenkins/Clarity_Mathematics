import { useGetMyTutorProfile, useListPayMethods } from "@workspace/api-client-react";
import { Link } from "wouter";
import { ArrowRight, CheckCircle2, Circle, Sparkles } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { useIsOwner } from "@/hooks/use-is-owner";

/**
 * Getting-started steps for a new tutor (not the owner). Families can't pick a tutor at sign-up
 * until they have a profile and pay details, so this stays on the Schedule page until all three
 * steps are done.
 */
export function TutorSetupCard({ hasTimes }: { hasTimes: boolean }) {
  const isOwner = useIsOwner();
  const { data: profile, isLoading: loadingProfile } = useGetMyTutorProfile();
  const { data: methods, isLoading: loadingMethods } = useListPayMethods();
  if (isOwner || loadingProfile || loadingMethods) return null;

  const hasProfile = Boolean(profile?.grade || profile?.subjects || profile?.bio);
  const mine = methods?.[0];
  const hasPay = Boolean(mine?.venmo || mine?.zelle || mine?.greenlight);
  if (hasProfile && hasPay && hasTimes) return null;

  const steps = [
    { done: hasProfile, title: "Fill in your tutor profile", hint: "Your grade, subjects and a short hello. Families read it before choosing you.", href: "/tutor-profile" },
    { done: hasPay, title: "Add how families pay you", hint: "Your Venmo, Zelle or Greenlight. Payments go straight to you.", href: "/payments" },
    { done: hasTimes, title: "Post your open times", hint: "Use “Add Available Times” at the top of this page.", href: null },
  ];

  return (
    <Card className="border border-primary/20 rounded-xl">
      <CardContent className="p-5 space-y-4">
        <div>
          <h2 className="font-semibold flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" /> Finish setting up
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            New families can choose you once your profile and pay details are in.
          </p>
        </div>
        <ul className="space-y-2">
          {steps.map((s) => {
            const body = (
              <>
                {s.done
                  ? <CheckCircle2 className="h-5 w-5 text-primary shrink-0" aria-label="Done" />
                  : <Circle className="h-5 w-5 text-muted-foreground shrink-0" aria-label="To do" />}
                <span className="flex-1 min-w-0">
                  <span className={`block text-sm font-medium ${s.done ? "text-muted-foreground line-through" : ""}`}>{s.title}</span>
                  {!s.done && <span className="block text-xs text-muted-foreground">{s.hint}</span>}
                </span>
                {!s.done && s.href && <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0" />}
              </>
            );
            return (
              <li key={s.title}>
                {!s.done && s.href ? (
                  <Link href={s.href} className="flex items-center gap-3 rounded-lg px-2 py-2 -mx-2 hover:bg-muted">{body}</Link>
                ) : (
                  <div className="flex items-center gap-3 px-2 py-2 -mx-2">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
