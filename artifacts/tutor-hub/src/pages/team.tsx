import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { format, subMonths } from "date-fns";
import {
  useGetTeamOverview,
  getGetTeamOverviewQueryKey,
  useAssignStudentTutor,
  useGetPayReport,
  getGetPayReportQueryKey,
} from "@workspace/api-client-react";
import { Download, Info, ShieldAlert } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useIsOwner } from "@/hooks/use-is-owner";

function hours(h: number): string {
  const rounded = Math.round(h * 100) / 100;
  return `${rounded} hr${rounded === 1 ? "" : "s"}`;
}

/** The owner's view of the whole business. */
export default function TeamPage() {
  const isOwner = useIsOwner();
  const { data, isLoading, error } = useGetTeamOverview({
    query: { queryKey: getGetTeamOverviewQueryKey(), retry: false },
  });

  if (!isOwner && (error || !isLoading)) {
    return (
      <div className="max-w-3xl mx-auto">
        <h1 className="page-title">Team</h1>
        <p className="page-subtitle">Only the owner can see this page.</p>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-10">
      <div>
        <h1 className="page-title">Team</h1>
        <p className="page-subtitle">Every tutor, who they teach, upcoming lessons and what each tutor earned.</p>
      </div>

      {isLoading || !data ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="eyebrow">Tutors</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              {data.tutors.map((t) => (
                <div key={t.id} className="bg-card rounded-xl p-4 space-y-3">
                  <div className="flex items-center gap-3">
                    <Avatar className="h-10 w-10">
                      {t.profileImageUrl && <AvatarImage src={t.profileImageUrl} alt="" />}
                      <AvatarFallback>{t.name.slice(0, 1)}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="font-semibold truncate">
                        {t.name}
                        {t.isOwner && <span className="text-xs font-normal text-muted-foreground"> · Owner</span>}
                      </p>
                      {t.email && <p className="text-xs text-muted-foreground truncate">{t.email}</p>}
                    </div>
                  </div>
                  <dl className="grid grid-cols-3 gap-2 text-center">
                    <div><dt className="text-xs text-muted-foreground">Students</dt><dd className="font-semibold">{t.studentCount}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Upcoming</dt><dd className="font-semibold">{t.upcomingCount}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">This month</dt><dd className="font-semibold">{hours(t.hoursThisMonth)}</dd></div>
                  </dl>
                  {!t.hasProfile && !t.isOwner && (
                    <p className="text-xs text-muted-foreground">No profile yet. Families see a profile before approving a tutor.</p>
                  )}
                </div>
              ))}
            </div>
            <p className="flex items-start gap-2 text-sm text-muted-foreground">
              <Info className="h-4 w-4 mt-0.5 shrink-0" aria-hidden />
              To add a tutor, add their email to TUTOR_EMAILS in Render. They then sign up and choose Tutor.
            </p>
          </section>

          <StudentsSection students={data.students} tutors={data.tutors} />

          <section className="space-y-3">
            <h2 className="eyebrow">Upcoming lessons, all tutors</h2>
            {data.upcoming.length === 0 ? (
              <p className="bg-card rounded-xl p-4 text-sm text-muted-foreground">No upcoming lessons.</p>
            ) : (
              <div className="bg-card rounded-xl divide-y divide-border">
                {data.upcoming.map((l) => (
                  <div key={l.id} className="px-4 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-0.5 text-sm">
                    <span className="font-medium w-44 shrink-0">{format(new Date(l.scheduledAt), "EEE MMM d, h:mm a")}</span>
                    <span className="flex-1 min-w-0">{l.studentName} with {l.tutorName}</span>
                    <span className="text-muted-foreground">
                      {l.durationMinutes} min{l.status === "pending" ? " · requested" : ""}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <PayReportSection />
        </>
      )}
    </div>
  );
}

function StudentsSection({
  students,
  tutors,
}: {
  students: { id: string; name: string; role: string; tutorId: string; tutorName: string; needsApproval: boolean }[];
  tutors: { id: string; name: string }[];
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const assign = useAssignStudentTutor({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetTeamOverviewQueryKey() });
        toast({ title: "Tutor changed", description: "Lessons already booked stay with the tutor who has them." });
      },
      onError: () => toast({ title: "Couldn't change the tutor", variant: "destructive" }),
    },
  });

  return (
    <section className="space-y-3">
      <h2 className="eyebrow">Students</h2>
      {students.length === 0 ? (
        <p className="bg-card rounded-xl p-4 text-sm text-muted-foreground">No students yet.</p>
      ) : (
        <div className="bg-card rounded-xl divide-y divide-border">
          {students.map((s) => (
            <div key={s.id} className="px-4 py-2.5 flex flex-wrap items-center gap-3 text-sm">
              <div className="flex-1 min-w-[10rem]">
                <p className="font-medium">
                  {s.name}
                  {s.role === "parent" && <span className="text-muted-foreground font-normal"> (family account)</span>}
                </p>
                {s.needsApproval && (
                  <p className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden /> Waiting for a parent to approve {s.tutorName}
                  </p>
                )}
              </div>
              <Select
                value={s.tutorId}
                disabled={assign.isPending || tutors.length < 2}
                onValueChange={(tutorId) => assign.mutate({ id: s.id, data: { tutorId } })}
              >
                <SelectTrigger className="w-48 h-9 rounded-lg" aria-label={`Tutor for ${s.name}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {tutors.map((t) => (
                    <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function PayReportSection() {
  const months = useMemo(() => {
    const now = new Date();
    return Array.from({ length: 12 }, (_, i) => subMonths(now, i)).map((d) => ({
      value: format(d, "yyyy-MM"),
      label: format(d, "MMMM yyyy"),
    }));
  }, []);
  const [month, setMonth] = useState(months[0].value);
  const params = { month };
  const { data, isLoading } = useGetPayReport(params, {
    query: { queryKey: getGetPayReportQueryKey(params) },
  });

  function downloadCsv() {
    if (!data) return;
    const rows = [
      ["Date", "Tutor", "Student", "Minutes"],
      ...data.lessons.map((l) => [
        format(new Date(l.scheduledAt), "yyyy-MM-dd HH:mm"),
        l.tutorName,
        l.studentName,
        String(l.durationMinutes),
      ]),
      [],
      ["Tutor", "Lessons", "Hours", "Earned ($)", "Paid ($)", "Unpaid ($)"],
      ...data.tutors.map((t) => [t.tutorName, String(t.lessons), String(t.hours), String(t.earned), String(t.paid), String(t.unpaid)]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `clarity-earnings-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="eyebrow">Earnings</h2>
        <div className="flex items-center gap-2">
          <Select value={month} onValueChange={setMonth}>
            <SelectTrigger className="w-44 h-9 rounded-lg" aria-label="Month">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {months.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" className="h-9 rounded-lg gap-1.5" onClick={downloadCsv} disabled={!data}>
            <Download className="h-4 w-4" aria-hidden /> CSV
          </Button>
        </div>
      </div>
      <div className="bg-card rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-muted-foreground border-b border-border">
              <th className="px-4 py-2 font-medium">Tutor</th>
              <th className="px-4 py-2 font-medium text-right">Lessons taught</th>
              <th className="px-4 py-2 font-medium text-right">Hours</th>
              <th className="px-4 py-2 font-medium text-right">Earned</th>
              <th className="px-4 py-2 font-medium text-right hidden sm:table-cell">Unpaid</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isLoading || !data ? (
              <tr><td colSpan={5} className="px-4 py-3 text-muted-foreground">Loading…</td></tr>
            ) : (
              data.tutors.map((t) => (
                <tr key={t.tutorId}>
                  <td className="px-4 py-2">{t.tutorName}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{t.lessons}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{Math.round(t.hours * 100) / 100}</td>
                  <td className="px-4 py-2 text-right tabular-nums font-semibold">${t.earned}</td>
                  <td className="px-4 py-2 text-right tabular-nums hidden sm:table-cell text-muted-foreground">${t.unpaid}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        Families pay each tutor directly, so all of this goes to the tutor. Earned is what families were charged for
        the month's lessons, including late-cancel and no-show fees. Unpaid is still waiting on a family or on the
        tutor to confirm it.
      </p>
    </section>
  );
}
