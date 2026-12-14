import { useState } from "react";
import { useAuth } from "@workspace/replit-auth-web";
import {
  useListSessions,
  useUpdateSession,
  useDeleteSession,
  useListAvailability,
  useListParentLinks,
  getListParentLinksQueryKey,
  createAvailabilitySlots,
  bookAvailabilitySlot,
  deleteAvailabilitySlot,
  getListAvailabilityQueryKey,
  getListSessionsQueryKey,
  getListPaymentsQueryKey,
  type AvailabilitySlot as Slot,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { format, isToday, isTomorrow, parseISO } from "date-fns";
import { googleCalendarUrl } from "@/lib/calendar";
import {
  CalendarDays,
  CalendarPlus,
  Clock,
  Plus,
  Trash2,
  CheckCircle2,
  XCircle,
  CalendarCheck,
  Users,
  Loader2,
  FileText,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { EmptyState } from "@/components/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { PastSessionsCheck, needsCheck } from "@/components/past-sessions-check";
import { TutorSetupCard } from "@/components/tutor-setup";

function formatDay(date: Date) {
  if (isToday(date)) return "Today";
  if (isTomorrow(date)) return "Tomorrow";
  // Callers show the date next to this, so only name the day.
  return format(date, "EEEE");
}

function StatusPill({ status }: { status: string }) {
  const styles: Record<string, string> = {
    pending:   "bg-warning-soft text-warning border-warning-border",
    approved:  "bg-success-soft text-success border-success-border",
    cancelled: "bg-destructive/10 text-destructive border-destructive/30",
    completed: "bg-info-soft text-info border-info-border",
  };
  return (
    <span className={`px-2.5 py-0.5 text-xs font-semibold rounded-full border ${styles[status] ?? "bg-muted text-muted-foreground"}`}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

// ─── Tutor: Add Availability Slots ───────────────────────────────────────────
function AddSlotsDialog({ onAdded }: { onAdded: () => void }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [times, setTimes] = useState<string[]>([""]);
  const [duration, setDuration] = useState("60");
  const [topic, setTopic] = useState("");
  const [repeatWeeks, setRepeatWeeks] = useState("1");
  const [loading, setLoading] = useState(false);

  const addTimeField = () => setTimes(t => [...t, ""]);
  const removeTimeField = (i: number) => setTimes(t => t.filter((_, idx) => idx !== i));
  const updateTime = (i: number, val: string) => setTimes(t => t.map((v, idx) => idx === i ? val : v));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validTimes = times.filter(t => t.trim());
    if (!date || validTimes.length === 0) {
      toast({ title: "Pick a date and at least one time", variant: "destructive" });
      return;
    }
    // A time earlier today is almost always AM picked instead of PM. Such a
    // slot would save but never show, since only upcoming times are listed.
    const past = validTimes.filter(t => new Date(`${date}T${t}`).getTime() <= Date.now());
    if (past.length > 0) {
      const when = new Date(`${date}T${past[0]}`).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      toast({
        title: `${when} has already passed`,
        description: "Pick a time later than now. Did you mean PM?",
        variant: "destructive",
      });
      return;
    }
    setLoading(true);
    const weeks = Number(repeatWeeks) || 1;
    const slots = validTimes.flatMap(t => {
      const base = new Date(`${date}T${t}`);
      return Array.from({ length: weeks }, (_, w) => {
        const d = new Date(base);
        d.setDate(d.getDate() + w * 7);
        return {
          startsAt: d.toISOString(),
          durationMinutes: Number(duration),
          topic: topic.trim() || undefined,
        };
      });
    });
    try {
      await createAvailabilitySlots(slots);
      toast({ title: `${slots.length} slot${slots.length > 1 ? "s" : ""} added!` });
      setOpen(false);
      setDate(""); setTimes([""]); setTopic(""); setRepeatWeeks("1");
      onAdded();
    } catch {
      toast({ title: "Failed to add slots", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="lg" className="gap-2 rounded-xl">
          <Plus className="h-5 w-5" /> Add Available Times
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle>Add Availability</DialogTitle>
          <DialogDescription>Students will be able to book these times directly.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-5 mt-2">
          <div className="space-y-1.5">
            <Label>Date</Label>
            <Input
              type="date"
              value={date}
              onChange={e => setDate(e.target.value)}
              min={format(new Date(), "yyyy-MM-dd")}
              className="rounded-xl"
              required
            />
          </div>

          <div className="space-y-2">
            <Label>Time slots on this date</Label>
            {times.map((t, i) => (
              <div key={i} className="flex gap-2">
                <Input
                  type="time"
                  value={t}
                  onChange={e => updateTime(i, e.target.value)}
                  className="rounded-xl flex-1"
                  required
                />
                {times.length > 1 && (
                  <Button type="button" variant="ghost" size="icon" onClick={() => removeTimeField(i)} className="shrink-0 text-muted-foreground hover:text-destructive">
                    <XCircle className="h-4 w-4" />
                  </Button>
                )}
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" onClick={addTimeField} className="rounded-xl gap-1 text-xs">
              <Plus className="h-3.5 w-3.5" /> Add another time
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Duration</Label>
              <Select value={duration} onValueChange={setDuration}>
                <SelectTrigger className="rounded-xl"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="30">30 min</SelectItem>
                  <SelectItem value="45">45 min</SelectItem>
                  <SelectItem value="60">1 hour</SelectItem>
                  <SelectItem value="90">1.5 hours</SelectItem>
                  <SelectItem value="120">2 hours</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Topic <span className="text-muted-foreground font-normal text-xs">(optional)</span></Label>
              <Input
                placeholder="e.g. Algebra"
                value={topic}
                onChange={e => setTopic(e.target.value)}
                className="rounded-xl"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Repeat weekly</Label>
            <Select value={repeatWeeks} onValueChange={setRepeatWeeks}>
              <SelectTrigger className="rounded-xl"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="1">Just this date</SelectItem>
                <SelectItem value="2">Weekly · 2 weeks</SelectItem>
                <SelectItem value="4">Weekly · 4 weeks</SelectItem>
                <SelectItem value="6">Weekly · 6 weeks</SelectItem>
                <SelectItem value="8">Weekly · 8 weeks</SelectItem>
                <SelectItem value="12">Weekly · 12 weeks</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Repeats the same time(s) each week, perfect for a standing weekly session.</p>
          </div>

          <Button type="submit" className="w-full rounded-xl" disabled={loading}>
            {loading ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Saving…</> : "Save Availability"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Student: Book a Slot ─────────────────────────────────────────────────────
/** Opens Google Calendar with the lesson filled in. */
function AddToCalendar({ title, session }: { title: string; session: { scheduledAt: string; durationMinutes: number; topic?: string | null } }) {
  const topic = session.topic ? ` (${session.topic})` : "";
  return (
    <Button asChild size="sm" variant="ghost" className="w-full rounded-xl text-primary">
      <a
        href={googleCalendarUrl({ title: `${title}${topic}`, scheduledAt: session.scheduledAt, durationMinutes: session.durationMinutes })}
        target="_blank"
        rel="noopener noreferrer"
      >
        <CalendarPlus className="h-4 w-4 mr-1.5" /> Add to Google Calendar
      </a>
    </Button>
  );
}

function BookSlotDialog({ slot, onBooked, children = [] }: { slot: Slot; onBooked: () => void; children?: { id: string; name: string }[] }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [topic, setTopic] = useState(slot.topic ?? "");
  const [childId, setChildId] = useState(children.length === 1 ? children[0].id : "");
  const [loading, setLoading] = useState(false);
  const date = new Date(slot.startsAt);
  const needsChild = children.length > 1 && !childId;

  const handleBook = async () => {
    setLoading(true);
    try {
      await bookAvailabilitySlot(slot.id, { topic: topic.trim() || undefined, studentId: childId || undefined });
      toast({ title: "Session booked! It's confirmed." });
      setOpen(false);
      onBooked();
    } catch (e) {
      if ((e as { status?: number }).status === 409) {
        toast({ title: "This slot was just booked by someone else", variant: "destructive" });
        return;
      }
      const err = e as { status?: number; data?: { error?: string } };
      if (err.status === 403 && err.data?.error) {
        toast({ title: "Can't book this time", description: err.data.error, variant: "destructive" });
        return;
      }
      toast({ title: "Failed to book session", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="rounded-xl w-full">Book This Time</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm rounded-2xl">
        <DialogHeader>
          <DialogTitle>Confirm Your Booking</DialogTitle>
          <DialogDescription>This session is auto-confirmed once you book.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 mt-2">
          <div className="bg-muted rounded-xl p-4 space-y-1.5 text-sm">
            <div className="flex items-center gap-2 font-semibold text-base text-foreground">
              <CalendarDays className="h-4 w-4 text-primary" />
              {formatDay(date)}, {format(date, "MMMM d")}
            </div>
            <div className="flex items-center gap-2 text-muted-foreground">
              <Clock className="h-4 w-4" /> {format(date, "h:mm a")} · {slot.durationMinutes} min
            </div>
            {slot.topic && <p className="text-muted-foreground">Topic: {slot.topic}</p>}
          </div>

          {children.length > 1 && (
            <div className="space-y-1.5">
              <Label>Who is this session for?</Label>
              <Select value={childId} onValueChange={setChildId}>
                <SelectTrigger className="rounded-xl"><SelectValue placeholder="Choose a child" /></SelectTrigger>
                <SelectContent>
                  {children.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1.5">
            <Label>What do you want to work on? <span className="text-muted-foreground font-normal text-xs">(optional)</span></Label>
            <Input
              placeholder="e.g. Homework problem #5, quadratic equations…"
              value={topic}
              onChange={e => setTopic(e.target.value)}
              className="rounded-xl"
            />
          </div>

          <Button className="w-full rounded-xl" onClick={handleBook} disabled={loading || needsChild}>
            {loading ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Booking…</> : <><CheckCircle2 className="h-4 w-4 mr-2" />Confirm Booking</>}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
function RescheduleDialog({ session, openSlots }: {
  session: { id: number; scheduledAt: string; tutorId?: string | null };
  // Families can only move a session into one of the tutor's open slots; the
  // tutor (no openSlots) can pick any time.
  openSlots?: Slot[];
}) {
  const [open, setOpen] = useState(false);
  const [dt, setDt] = useState("");
  const [slotId, setSlotId] = useState("");
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const toLocalInput = (iso: string) => {
    const d = new Date(iso);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };

  const choices = openSlots?.filter((s) => !session.tutorId || !s.tutorId || s.tutorId === session.tutorId);

  const reschedule = useUpdateSession({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListSessionsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListAvailabilityQueryKey() });
        toast({ title: "Session rescheduled" });
        setOpen(false);
      },
      onError: (e) => {
        const msg = (e as { data?: { error?: string } })?.data?.error;
        toast({ title: msg ?? "Couldn't reschedule", variant: "destructive" });
      },
    },
  });

  const newTime = choices
    ? choices.find((s) => String(s.id) === slotId)?.startsAt
    : dt ? new Date(dt).toISOString() : undefined;

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setDt(toLocalInput(session.scheduledAt)); setSlotId(""); } }}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="flex-1 rounded-xl">Reschedule</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm rounded-2xl">
        <DialogHeader>
          <DialogTitle>Reschedule session</DialogTitle>
          <DialogDescription>{choices ? "Pick one of your tutor's open times." : "Pick a new date and time."}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {choices ? (
            choices.length === 0 ? (
              <p className="text-sm text-muted-foreground">There are no open times right now. Check back soon, or message your tutor.</p>
            ) : (
              <>
                <Label>New time</Label>
                <Select value={slotId} onValueChange={setSlotId}>
                  <SelectTrigger className="rounded-xl"><SelectValue placeholder="Choose an open time" /></SelectTrigger>
                  <SelectContent>
                    {choices.map((s) => {
                      const d = new Date(s.startsAt);
                      return (
                        <SelectItem key={s.id} value={String(s.id)}>
                          {format(d, "EEE, MMM d")} · {format(d, "h:mm a")} · {s.durationMinutes} min
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </>
            )
          ) : (
            <>
              <Label>New date &amp; time</Label>
              <Input type="datetime-local" value={dt} onChange={(e) => setDt(e.target.value)} className="rounded-xl" />
            </>
          )}
          <Button className="w-full rounded-xl" disabled={!newTime || reschedule.isPending} onClick={() => newTime && reschedule.mutate({ id: session.id, data: { scheduledAt: newTime } })}>
            {reschedule.isPending ? "Saving…" : "Confirm new time"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function LessonNotes({ session, canEdit }: { session: { id: number; notes: string | null }; canEdit: boolean }) {
  const [editing, setEditing] = useState(false);
  const [notes, setNotes] = useState(session.notes ?? "");
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const save = useUpdateSession({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListSessionsQueryKey() });
        toast({ title: "Lesson notes saved" });
        setEditing(false);
      },
      onError: () => toast({ title: "Couldn't save notes", variant: "destructive" }),
    },
  });

  if (!canEdit && !session.notes) return null;

  return (
    <div className="mt-2 pt-2 border-t border-border/50">
      {editing ? (
        <div className="space-y-2">
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="What we covered, homework set, how it went…"
            className="rounded-lg text-sm min-h-[70px]"
          />
          <div className="flex gap-2">
            <Button size="sm" className="rounded-lg" disabled={save.isPending} onClick={() => save.mutate({ id: session.id, data: { notes } })}>
              {save.isPending ? "Saving…" : "Save notes"}
            </Button>
            <Button size="sm" variant="ghost" className="rounded-lg" onClick={() => { setNotes(session.notes ?? ""); setEditing(false); }}>
              Cancel
            </Button>
          </div>
        </div>
      ) : session.notes ? (
        <div>
          <p className="eyebrow mb-1 flex items-center gap-1">
            <FileText className="h-3 w-3" /> Lesson notes
          </p>
          <p className="text-sm text-muted-foreground whitespace-pre-wrap">{session.notes}</p>
          {canEdit && (
            <button onClick={() => { setNotes(session.notes ?? ""); setEditing(true); }} className="text-xs text-primary font-medium mt-1">
              Edit
            </button>
          )}
        </div>
      ) : canEdit ? (
        <button onClick={() => setEditing(true)} className="text-xs text-primary font-medium flex items-center gap-1">
          <FileText className="h-3 w-3" /> Add lesson notes
        </button>
      ) : null}
    </div>
  );
}

export default function SchedulePage() {
  const { user } = useAuth();
  const isTutor = user?.role === "tutor";
  const isParent = user?.role === "parent";
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const updateMutation = useUpdateSession();
  const deleteMutation = useDeleteSession();

  // Availability slots
  const { data: slots = [], refetch: refetchSlots } = useListAvailability({
    query: { queryKey: getListAvailabilityQueryKey(), refetchInterval: 10000 },
  });

  // A parent books for one of their linked children.
  const { data: links = [] } = useListParentLinks({
    query: { queryKey: getListParentLinksQueryKey(), enabled: isParent },
  });
  const children = links
    .filter((l) => l.linked && l.studentId)
    .map((l) => ({ id: l.studentId as string, name: l.studentName ?? "Your child" }));

  // Confirmed sessions (from bookings)
  const { data: sessions = [], isLoading: sessionsLoading } = useListSessions(
    isTutor ? undefined : { studentId: user?.id }
  );

  const deleteSlot = async (id: number) => {
    if (!confirm("Remove this time slot?")) return;
    try {
      await deleteAvailabilitySlot(id);
      refetchSlots();
      toast({ title: "Slot removed" });
    } catch {
      toast({ title: "Failed to remove slot", variant: "destructive" });
    }
  };

  const handleSessionStatus = (id: number, status: "completed" | "cancelled", noShow = false) => {
    updateMutation.mutate({ id, data: noShow ? { status, noShow } : { status } }, {
      onSuccess: (res) => {
        queryClient.invalidateQueries({ queryKey: getListSessionsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListPaymentsQueryKey() });
        const cancellation = res.cancellation;
        if (status === "cancelled" && cancellation) {
          const { policy, feeOwed, refundOwed } = cancellation;
          let desc =
            policy === "no_show"
              ? feeOwed
                ? `Marked as a no-show, a 50% fee ($${feeOwed}) applies.`
                : "Marked as a no-show, 50% fee applies."
              : policy === "tutor_cancel"
                ? "Full refund, the student owes nothing."
                : policy === "full_refund"
                  ? "Cancelled more than 24h ahead, no charge."
                  : feeOwed
                    ? `Within 24h, a 50% fee ($${feeOwed}) applies.`
                    : "Within 24h, 50% fee applies.";
          if (refundOwed) desc += ` Refund $${refundOwed} to the student.`;
          toast({ title: policy === "no_show" ? "No-show recorded" : "Session cancelled", description: desc });
        } else {
          toast({ title: `Session marked as ${status}` });
        }
      },
    });
  };

  const unbooked = slots.filter(s => s.isBooked === "false");
  const booked   = slots.filter(s => s.isBooked === "true");

  // Booked sessions whose time is over wait for the tutor to say whether they happened.
  const toCheck = isTutor
    ? [...sessions].filter((s) => needsCheck(s))
        .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime())
    : [];

  const upcomingSessions = [...sessions]
    .filter(s => (s.status === "approved" || s.status === "pending") && !toCheck.includes(s))
    .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());

  const pastSessions = [...sessions].filter(s => s.status === "completed" || s.status === "cancelled")
    .sort((a, b) => new Date(b.scheduledAt).getTime() - new Date(a.scheduledAt).getTime());

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="page-title">Schedule</h1>
          <p className="page-subtitle">
            {isTutor
              ? "Post your available times, students book directly, no back and forth."
              : "Pick from available times below. Bookings are instantly confirmed."}
          </p>
        </div>
        {isTutor && <AddSlotsDialog onAdded={refetchSlots} />}
      </div>

      {isTutor ? (
        /* ── TUTOR VIEW ── */
        <div className="space-y-8">
          <TutorSetupCard hasTimes={slots.length > 0 || sessions.length > 0} />
          <PastSessionsCheck sessions={toCheck} onMark={handleSessionStatus} busy={updateMutation.isPending} />

          {/* Unbooked slots */}
          <section>
            <h2 className="eyebrow mb-4 flex items-center gap-2">
              <CalendarCheck className="h-4 w-4" /> Open Slots ({unbooked.length})
            </h2>
            {unbooked.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed rounded-2xl text-muted-foreground">
                <CalendarDays className="h-10 w-10 mx-auto mb-3 opacity-20" />
                <p className="font-medium">No open slots.</p>
                <p className="text-sm mt-1">Add your available times so students can book.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {unbooked.map(slot => {
                  const d = new Date(slot.startsAt);
                  return (
                    <Card key={slot.id} className="rounded-xl group">
                      <CardContent className="p-4 flex items-center justify-between gap-3">
                        <div className="space-y-0.5 min-w-0">
                          <p className="font-semibold text-sm">{formatDay(d)}, {format(d, "MMM d")}</p>
                          <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                            <Clock className="h-3 w-3" /> {format(d, "h:mm a")} · {slot.durationMinutes} min
                          </p>
                          {slot.topic && <p className="text-xs text-muted-foreground truncate">{slot.topic}</p>}
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground [@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-destructive shrink-0 transition-opacity"
                          onClick={() => deleteSlot(slot.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </section>

          {/* Booked sessions */}
          <section>
            <h2 className="eyebrow mb-4 flex items-center gap-2">
              <Users className="h-4 w-4" /> Booked Sessions ({upcomingSessions.length})
            </h2>
            {sessionsLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[1, 2].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}
              </div>
            ) : upcomingSessions.length === 0 ? (
              <EmptyState icon={CalendarCheck} title="No sessions booked yet" compact />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {upcomingSessions.map(session => {
                  const d = new Date(session.scheduledAt);
                  return (
                    <Card key={session.id} className="rounded-xl overflow-hidden relative">
                      <CardHeader className="pb-2 pt-4 px-5">
                        <div className="flex justify-between items-center">
                          <StatusPill status={session.status} />
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground hover:text-destructive"
                            onClick={() => {
                              if (confirm("Delete this session?")) {
                                deleteMutation.mutate({ id: session.id }, {
                                  onSuccess: () => queryClient.invalidateQueries({ queryKey: getListSessionsQueryKey() })
                                });
                              }
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                        <CardTitle className="text-lg font-bold mt-1">{formatDay(d)}, {format(d, "MMM d")}</CardTitle>
                        <p className="text-sm text-muted-foreground flex items-center gap-1.5 mt-0.5">
                          <Clock className="h-3.5 w-3.5 text-primary" /> {format(d, "h:mm a")} · {session.durationMinutes} min
                        </p>
                      </CardHeader>
                      <CardContent className="px-5 pb-4 space-y-3">
                        <div className="bg-muted rounded-xl p-3 text-sm">
                          <p className="font-semibold">{session.studentName}</p>
                          {session.topic && <p className="text-muted-foreground text-xs mt-0.5">{session.topic}</p>}
                        </div>
                        {session.status === "approved" && (
                          <div className="space-y-2">
                            <div className="flex gap-2">
                              <Button size="sm" variant="outline" className="flex-1 rounded-xl" onClick={() => handleSessionStatus(session.id, "completed")}>
                                Mark Completed
                              </Button>
                              <Button size="sm" variant="outline" className="flex-1 rounded-xl text-destructive border-destructive/30 hover:bg-destructive/5" onClick={() => handleSessionStatus(session.id, "cancelled")}>
                                Cancel
                              </Button>
                            </div>
                            <div className="flex">
                              <RescheduleDialog session={{ id: session.id, scheduledAt: session.scheduledAt }} />
                            </div>
                            <AddToCalendar title={`Math lesson with ${session.studentName}`} session={session} />
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </section>

          {/* Past sessions */}
          {pastSessions.length > 0 && (
            <section>
              <h2 className="eyebrow mb-4">Past Sessions</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {pastSessions.slice(0, 6).map(session => {
                  const d = new Date(session.scheduledAt);
                  return (
                    <Card key={session.id} className="rounded-xl">
                      <CardContent className="p-4">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="font-semibold text-sm">{session.studentName} · {format(d, "MMM d, h:mm a")}</p>
                            <p className="text-xs text-muted-foreground">{session.durationMinutes} min {session.topic ? `· ${session.topic}` : ""}</p>
                          </div>
                          <StatusPill status={session.status} />
                        </div>
                        {session.status === "completed" && (
                          <LessonNotes session={{ id: session.id, notes: session.notes ?? null }} canEdit />
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      ) : (
        /* ── STUDENT VIEW ── */
        <div className="space-y-8">
          {/* Available slots to book */}
          <section>
            <h2 className="eyebrow mb-4 flex items-center gap-2">
              <CalendarCheck className="h-4 w-4" /> Available Times
            </h2>
            {unbooked.length === 0 ? (
              <div className="text-center py-16 border-2 border-dashed rounded-2xl text-muted-foreground">
                <CalendarDays className="h-12 w-12 mx-auto mb-3 opacity-20" />
                <p className="font-medium">No times available right now.</p>
                <p className="text-sm mt-1">Check back soon, your tutor will add new slots.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {unbooked.map(slot => {
                  const d = new Date(slot.startsAt);
                  return (
                    <Card key={slot.id} className="rounded-xl overflow-hidden">
                      <div className="bg-primary/5 border-b border-border/50 px-5 pt-4 pb-3">
                        <p className="font-bold text-base">{formatDay(d)}</p>
                        <p className="text-sm font-semibold text-primary">{format(d, "MMMM d, yyyy")}</p>
                      </div>
                      <CardContent className="px-5 py-4 space-y-3">
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <Clock className="h-4 w-4 text-primary shrink-0" />
                          <span className="font-medium text-foreground">{format(d, "h:mm a")}</span>
                          <span>· {slot.durationMinutes} min</span>
                        </div>
                        {slot.topic && (
                          <p className="text-xs bg-primary/5 text-primary font-medium px-2.5 py-1 rounded-lg w-fit">
                            {slot.topic}
                          </p>
                        )}
                        <BookSlotDialog slot={slot} children={children} onBooked={() => {
                          refetchSlots();
                          queryClient.invalidateQueries({ queryKey: getListSessionsQueryKey() });
                        }} />
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </section>

          {/* Student's booked sessions */}
          <section>
            <h2 className="eyebrow mb-4 flex items-center gap-2">
              <CalendarDays className="h-4 w-4" /> My Sessions
            </h2>
            {sessionsLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[1, 2].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}
              </div>
            ) : upcomingSessions.length === 0 ? (
              <EmptyState icon={CalendarCheck} title="No sessions booked yet" description="Pick a time above to book your first session." compact />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {upcomingSessions.map(session => {
                  const d = new Date(session.scheduledAt);
                  return (
                    <Card key={session.id} className="rounded-xl overflow-hidden relative">
                      <CardContent className="px-5 py-4 space-y-2">
                        <div className="flex items-center justify-between">
                          <StatusPill status={session.status} />
                          <span className="text-xs text-muted-foreground">{format(d, "MMM d")}</span>
                        </div>
                        <p className="font-bold text-base">{formatDay(d)}</p>
                        {isParent && <p className="text-sm font-medium">{session.studentName}</p>}
                        <p className="text-sm text-muted-foreground flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5 text-primary" />
                          {format(d, "h:mm a")} · {session.durationMinutes} min
                        </p>
                        {session.topic && <p className="text-xs text-muted-foreground">{session.topic}</p>}
                        {session.status === "approved" && (
                          <div className="space-y-2 mt-2">
                            <div className="flex">
                              <RescheduleDialog session={{ id: session.id, scheduledAt: session.scheduledAt }} openSlots={unbooked} />
                            </div>
                            {d.getTime() > Date.now() && (
                              <AddToCalendar title={isParent ? `Math lesson: ${session.studentName}` : "Math lesson, Clarity Mathematics"} session={session} />
                            )}
                            {d.getTime() > Date.now() && (
                              <Button size="sm" variant="outline" className="w-full rounded-xl text-destructive border-destructive/30 hover:bg-destructive/5" onClick={() => handleSessionStatus(session.id, "cancelled")}>
                                Cancel Session
                              </Button>
                            )}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </section>

          {/* Past */}
          {pastSessions.length > 0 && (
            <section>
              <h2 className="eyebrow mb-4">Past Sessions</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {pastSessions.slice(0, 4).map(session => {
                  const d = new Date(session.scheduledAt);
                  return (
                    <Card key={session.id} className="rounded-xl">
                      <CardContent className="p-4">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="font-semibold text-sm">{format(d, "EEE, MMM d")} · {format(d, "h:mm a")}</p>
                            <p className="text-xs text-muted-foreground">{session.durationMinutes} min {session.topic ? `· ${session.topic}` : ""}</p>
                          </div>
                          <StatusPill status={session.status} />
                        </div>
                        <LessonNotes session={{ id: session.id, notes: session.notes ?? null }} canEdit={false} />
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
