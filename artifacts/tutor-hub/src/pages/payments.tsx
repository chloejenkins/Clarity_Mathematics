import { Gift, Clock, RefreshCcw, Copy, CheckCircle, Wallet, Check, Loader2, Pencil, Receipt } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useAuth } from "@workspace/replit-auth-web";
import {
  useMarkPaymentSent,
  useMarkPaymentReceived,
  useMarkPaymentRefunded,
  useGetPaymentSettings,
  useUpdatePaymentSettings,
  useListPayMethods,
  useUpdateMyPayMethods,
  getListPaymentsQueryKey,
  getGetPaymentSettingsQueryKey,
  getListPayMethodsQueryKey,
  type TutorPayMethods,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { usePayments, type Payment } from "@/components/payment-banner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { useIsOwner } from "@/hooks/use-is-owner";
import { format } from "date-fns";

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button onClick={handleCopy} className="ml-2 text-muted-foreground hover:text-foreground transition-colors" title="Copy">
      {copied ? <CheckCircle className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

/** Open a clean, printable receipt in a new window (user can Save as PDF). */
function openReceipt(p: Payment) {
  const w = window.open("", "_blank", "width=460,height=680");
  if (!w) return;
  const paidAt = p.receivedAt ?? p.createdAt;
  const date = paidAt ? format(new Date(paidAt), "MMMM d, yyyy") : "-";
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Receipt, Clarity Mathematics</title>
    <style>
      body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1d1d1f;padding:40px;max-width:400px;margin:0 auto;}
      h1{color:#0071e3;font-size:22px;font-weight:700;margin:0;}
      h2{font-size:15px;margin:28px 0 12px;}
      .row{display:flex;justify-content:space-between;gap:16px;padding:9px 0;border-bottom:1px solid #e2e8f0;font-size:14px;}
      .row .label{color:#64748b;}
      .row span:last-child{text-align:right;font-weight:600;}
      .total{display:flex;justify-content:space-between;font-size:22px;font-weight:800;margin-top:18px;}
      .paid{display:inline-block;margin-top:14px;background:#dcfce7;color:#166534;padding:4px 12px;border-radius:999px;font-size:12px;font-weight:700;letter-spacing:.5px;}
      .foot{margin-top:36px;color:#94a3b8;font-size:11px;text-align:center;}
    </style></head><body>
    <h1>Clarity Mathematics</h1>
    <h2>Payment Receipt</h2>
    <div class="row"><span class="label">Description</span><span>${escapeHtml(p.description || "Tutoring session")}</span></div>
    ${p.studentName ? `<div class="row"><span class="label">Student</span><span>${escapeHtml(p.studentName)}</span></div>` : ""}
    <div class="row"><span class="label">Date paid</span><span>${date}</span></div>
    <div class="total"><span>Total</span><span>$${p.amount}.00</span></div>
    <span class="paid">PAID</span>
    <div class="foot">Thank you, Clarity Mathematics</div>
    </body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 350);
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    due: "bg-warning-soft text-warning",
    sent: "bg-info-soft text-info",
    received: "bg-success-soft text-success",
    void: "bg-muted text-muted-foreground",
    refund_due: "bg-purple-100 text-purple-800 dark:bg-purple-950/40 dark:text-purple-300",
    refunded: "bg-success-soft text-success",
  };
  const labels: Record<string, string> = {
    due: "Unpaid",
    sent: "Awaiting confirmation",
    received: "Paid",
    void: "Cancelled",
    refund_due: "Refund due",
    refunded: "Refunded",
  };
  return <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${map[status] ?? ""}`}>{labels[status] ?? status}</span>;
}

function ChargeRow({ p, isTutor, canConfirm, showStudent }: { p: Payment; isTutor: boolean; canConfirm: boolean; showStudent: boolean }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const markSent = useMarkPaymentSent({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListPaymentsQueryKey() });
        toast({ title: "Marked as paid", description: "Your tutor will confirm receipt." });
      },
    },
  });
  const markReceived = useMarkPaymentReceived({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListPaymentsQueryKey() });
        toast({ title: "Payment confirmed" });
      },
    },
  });
  const markRefunded = useMarkPaymentRefunded({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListPaymentsQueryKey() });
        toast({ title: "Refund marked as sent" });
      },
    },
  });

  return (
    <div data-card="" className="flex items-center gap-3 px-4 py-3 min-h-14">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold truncate">
          {showStudent ? `${p.studentName} · ` : ""}
          {p.description || "Tutoring session"}
        </p>
        <p className="text-xs text-muted-foreground">
          {p.sessionDate ? format(new Date(p.sessionDate), "EEE, MMM d") : format(new Date(p.createdAt), "MMM d")}
        </p>
      </div>
      <div className="text-right shrink-0">
        <p className="text-sm font-bold">
          {p.status === "refund_due"
            ? <span className="text-purple-700 dark:text-purple-300">refund ${p.refundDue}</span>
            : p.status === "void" ? <span className="text-muted-foreground line-through">${p.amount}</span> : `$${p.amount}`}
        </p>
        <StatusBadge status={p.status} />
      </div>
      {!isTutor && p.status === "due" && (
        <Button size="sm" className="rounded-lg shrink-0" disabled={markSent.isPending} onClick={() => markSent.mutate({ id: p.id })}>
          {markSent.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Mark as paid"}
        </Button>
      )}
      {canConfirm && p.status === "sent" && (
        <Button size="sm" className="rounded-lg shrink-0 gap-1" disabled={markReceived.isPending} onClick={() => markReceived.mutate({ id: p.id })}>
          {markReceived.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Check className="h-4 w-4" /> Confirm</>}
        </Button>
      )}
      {canConfirm && p.status === "refund_due" && (
        <Button size="sm" variant="outline" className="rounded-lg shrink-0" disabled={markRefunded.isPending} onClick={() => markRefunded.mutate({ id: p.id })}>
          {markRefunded.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Mark refunded"}
        </Button>
      )}
      {p.status === "received" && (
        <Button size="sm" variant="ghost" className="rounded-lg shrink-0 gap-1 text-muted-foreground hover:text-foreground" onClick={() => openReceipt(p)} title="Receipt">
          <Receipt className="h-4 w-4" /><span className="hidden sm:inline">Receipt</span>
        </Button>
      )}
    </div>
  );
}

function RateEditor() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");

  const { data } = useGetPaymentSettings();

  const save = useUpdatePaymentSettings({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetPaymentSettingsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListPaymentsQueryKey() });
        setEditing(false);
        toast({ title: "Hourly rate updated" });
      },
    },
  });

  const rate = data?.hourlyRate ?? 40;
  // One price for every tutor; only the owner changes it.
  const isOwner = useIsOwner();

  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">Lesson price:</span>
      {editing ? (
        <>
          <div className="flex items-center">
            <span className="text-muted-foreground mr-1">$</span>
            <Input
              type="number"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="h-8 w-20 rounded-lg"
              placeholder={String(rate)}
            />
            <span className="text-muted-foreground ml-1">/hr</span>
          </div>
          <Button size="sm" className="h-8 rounded-lg" disabled={save.isPending} onClick={() => save.mutate({ data: { hourlyRate: Math.max(0, Math.round(value.trim() === "" || Number.isNaN(Number(value)) ? rate : Number(value))) } })}>
            Save
          </Button>
          <Button size="sm" variant="ghost" className="h-8 rounded-lg" onClick={() => setEditing(false)}>Cancel</Button>
        </>
      ) : (
        <>
          <span className="font-bold">${rate}/hr</span>
          {isOwner && (
            <button onClick={() => { setValue(String(rate)); setEditing(true); }} className="text-muted-foreground hover:text-foreground" title="Edit rate">
              <Pencil className="h-3.5 w-3.5" />
            </button>
          )}
        </>
      )}
    </div>
  );
}

const VENMO_ICON = (
  <svg viewBox="0 0 24 24" className="h-5 w-5 fill-[#008CFF]" xmlns="http://www.w3.org/2000/svg" aria-hidden>
    <path d="M19.014 2.002c.394 1.18.569 2.398.569 3.95C19.583 11.2 14.72 18.3 10.8 22H3.985L1 3.23l6.02-.567 1.567 12.634c1.46-2.48 3.26-6.386 3.26-9.048 0-1.458-.25-2.449-.622-3.277l7.79-.97z"/>
  </svg>
);
const ZELLE_ICON = (
  <svg viewBox="0 0 24 24" className="h-5 w-5 fill-[#6D1ED4]" xmlns="http://www.w3.org/2000/svg" aria-hidden>
    <path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.25 16.5H9.362l5.513-8.25H8.75v-1.5h8.138L11.375 15H17.25v1.5z"/>
  </svg>
);

function MethodRow({ icon, tint, name, detail, action }: {
  icon: ReactNode; tint: string; name: string; detail: ReactNode; action?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3 min-h-14">
      <div className="flex items-center gap-3 min-w-0">
        <div className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${tint}`}>{icon}</div>
        <div className="min-w-0">
          <p className="font-semibold text-foreground">{name}</p>
          <div className="text-xs text-muted-foreground mt-0.5 flex items-center min-w-0">{detail}</div>
        </div>
      </div>
      {action}
    </div>
  );
}

const PAY_LINK = "inline-flex items-center gap-2 text-white text-sm font-semibold px-4 h-9 rounded-lg transition-colors shrink-0";

/** One tutor's Venmo / Zelle / Greenlight, as a family sees it. */
function TutorMethods({ m, showPay }: { m: TutorPayMethods; showPay: boolean }) {
  const none = !m.venmo && !m.zelle && !m.greenlight;
  if (none) {
    return (
      <div className="bg-card rounded-xl p-5 text-sm text-muted-foreground">
        {m.tutorName} hasn't added payment details yet. Ask them in the Chat tab how to pay.
      </div>
    );
  }
  return (
    <div className="rounded-xl bg-card overflow-hidden divide-y divide-border">
      {m.venmo && (
        <MethodRow
          icon={VENMO_ICON}
          tint="bg-[#008CFF]/10"
          name="Venmo"
          detail={<span className="truncate">@{m.venmo}</span>}
          action={showPay && (
            <a href={`https://venmo.com/u/${encodeURIComponent(m.venmo)}`} target="_blank" rel="noreferrer" className={`${PAY_LINK} bg-[#008CFF] hover:bg-[#0079e0]`}>
              <Wallet className="h-4 w-4" /> Pay
            </a>
          )}
        />
      )}
      {m.zelle && (
        <MethodRow
          icon={ZELLE_ICON}
          tint="bg-[#6D1ED4]/10"
          name="Zelle"
          detail={<><span className="truncate">{m.zelle}</span><CopyButton text={m.zelle} /></>}
        />
      )}
      {m.greenlight && (
        <MethodRow
          icon={<span className="text-[17px] font-bold text-[#00B259]" aria-hidden>G</span>}
          tint="bg-[#00B259]/10"
          name="Greenlight"
          detail="Pay from the Greenlight app."
          action={showPay && (
            <a href={m.greenlight} target="_blank" rel="noreferrer" className={`${PAY_LINK} bg-[#00B259] hover:bg-[#009e4f]`}>
              <Wallet className="h-4 w-4" /> Pay
            </a>
          )}
        />
      )}
    </div>
  );
}

function FamilyPayMethods() {
  const { data } = useListPayMethods();
  const list = data ?? [];
  if (list.length === 0) return null;
  return (
    <div className="space-y-3">
      <p className="eyebrow">How to pay</p>
      {list.map((m) => (
        <div key={m.tutorId} className="space-y-2">
          <p className="text-sm text-muted-foreground">
            {list.length > 1
              ? <>Lessons with <span className="font-semibold text-foreground">{m.tutorName}</span> are paid to them:</>
              : <>Payments go straight to your tutor, <span className="font-semibold text-foreground">{m.tutorName.replace(/\.$/, "")}</span>.</>}
          </p>
          <TutorMethods m={m} showPay />
        </div>
      ))}
    </div>
  );
}

/** A tutor's own payment details: what their families see, and a form to change it. */
function MyPayMethods() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data } = useListPayMethods();
  const mine = data?.[0];
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ venmo: "", zelle: "", greenlight: "" });

  const save = useUpdateMyPayMethods({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListPayMethodsQueryKey() });
        setEditing(false);
        toast({ title: "Payment details saved" });
      },
      onError: (err: unknown) => {
        const msg = (err as { data?: { error?: string } })?.data?.error;
        toast({ title: "Couldn't save", description: msg ?? "Check the details and try again.", variant: "destructive" });
      },
    },
  });

  function startEditing() {
    setForm({ venmo: mine?.venmo ?? "", zelle: mine?.zelle ?? "", greenlight: mine?.greenlight ?? "" });
    setEditing(true);
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="eyebrow">Your payment details</p>
        {!editing && mine && (
          <Button size="sm" variant="ghost" className="h-8 rounded-lg gap-1.5" onClick={startEditing}>
            <Pencil className="h-3.5 w-3.5" /> Edit
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Your families pay you directly and see these on their Payments page. Only your own families see them.
      </p>
      {editing ? (
        <form
          className="bg-card rounded-xl p-4 space-y-3"
          onSubmit={(e) => { e.preventDefault(); save.mutate({ data: form }); }}
        >
          <label className="block space-y-1">
            <span className="text-xs text-muted-foreground">Venmo username</span>
            <Input value={form.venmo} onChange={(e) => setForm({ ...form, venmo: e.target.value })} placeholder="e.g. Sam-Rivera-12" className="rounded-lg" />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-muted-foreground">Zelle email or phone</span>
            <Input value={form.zelle} onChange={(e) => setForm({ ...form, zelle: e.target.value })} placeholder="e.g. sam@example.com" className="rounded-lg" />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-muted-foreground">Greenlight pay link</span>
            <Input value={form.greenlight} onChange={(e) => setForm({ ...form, greenlight: e.target.value })} placeholder="https://gl.me/u/..." className="rounded-lg" />
          </label>
          <p className="text-xs text-muted-foreground">Leave any you don't use blank.</p>
          <div className="flex gap-2">
            <Button type="submit" size="sm" className="rounded-lg" disabled={save.isPending}>
              {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
            </Button>
            <Button type="button" size="sm" variant="ghost" className="rounded-lg" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </form>
      ) : mine ? (
        mine.venmo || mine.zelle || mine.greenlight ? (
          <TutorMethods m={mine} showPay={false} />
        ) : (
          <div className="bg-card border border-dashed border-border rounded-xl p-5 text-sm text-muted-foreground">
            Add your Venmo, Zelle or Greenlight so families know how to pay you.{" "}
            <button className="font-semibold text-primary" onClick={startEditing}>Add details</button>
          </div>
        )
      ) : null}
    </div>
  );
}

export default function PaymentsPage() {
  const { user } = useAuth();
  const isTutor = user?.role === "tutor";
  const { data: payments } = usePayments();

  const list = payments ?? [];
  const outstanding = isTutor
    ? list.filter((p) => p.status === "sent")
    : list.filter((p) => p.status === "due");
  const outstandingTotal = outstanding.reduce((s, p) => s + p.amount, 0);

  const sum = (pred: (p: Payment) => boolean) => list.filter(pred).reduce((s, p) => s + p.amount, 0);
  const receivedTotal = sum((p) => p.status === "received");
  const owedTotal = isTutor
    ? sum((p) => p.status === "due" || p.status === "sent")
    : sum((p) => p.status === "due");

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="page-title">Payments</h1>
          <p className="page-subtitle">
            {isTutor ? "Families pay you directly. Confirm each payment when it arrives." : "Pay your tutor after each session and mark it here."}
          </p>
        </div>
        {isTutor && <RateEditor />}
      </div>

      {list.length > 0 && (
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-card rounded-xl p-4">
            <p className="text-xs text-muted-foreground">{isTutor ? "Received" : "Paid"}</p>
            <p className="text-2xl font-extrabold text-success">${receivedTotal}</p>
          </div>
          <div className="bg-card rounded-xl p-4">
            <p className="text-xs text-muted-foreground">Outstanding</p>
            <p className="text-2xl font-extrabold text-warning">${owedTotal}</p>
          </div>
        </div>
      )}

      {/* Charges */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <p className="eyebrow">
            {isTutor ? "Payment history" : "Your charges"}
          </p>
          {outstanding.length > 0 && (
            <p className="text-xs font-semibold text-warning">
              {isTutor ? `$${outstandingTotal} awaiting confirmation` : `$${outstandingTotal} due`}
            </p>
          )}
        </div>

        {list.length === 0 ? (
          <div className="bg-card border border-dashed border-border rounded-2xl p-8 text-center">
            <Wallet className="h-10 w-10 mx-auto mb-3 text-muted-foreground opacity-30" />
            <p className="text-sm text-muted-foreground">
              {isTutor ? "No charges yet. They appear automatically after each session." : "No charges yet. Your first session is free!"}
            </p>
          </div>
        ) : (
          <div className="rounded-xl bg-card overflow-hidden divide-y divide-border">
            {list.map((p) => <ChargeRow key={p.id} p={p} isTutor={isTutor} canConfirm={isTutor} showStudent={isTutor || user?.role === "parent"} />)}
          </div>
        )}
        {!isTutor && outstanding.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Pay your tutor using a method below, then tap <span className="font-medium">"Mark as paid"</span>.
          </p>
        )}
      </div>

      {isTutor ? <MyPayMethods /> : <FamilyPayMethods />}

      {/* Policy */}
      <div className="space-y-3">
        <p className="eyebrow">Pricing &amp; Policy</p>
        <div className="grid sm:grid-cols-3 gap-3">
          <div className="bg-card rounded-xl p-4 flex items-start gap-3">
            <div className="bg-success-soft p-1.5 rounded-lg shrink-0 mt-0.5">
              <Gift className="h-3.5 w-3.5 text-success" />
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground leading-snug">First session free</p>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">No payment needed to get started.</p>
            </div>
          </div>
          <div className="bg-card rounded-xl p-4 flex items-start gap-3">
            <div className="bg-warning-soft p-1.5 rounded-lg shrink-0 mt-0.5">
              <Clock className="h-3.5 w-3.5 text-warning" />
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground leading-snug">50% refund</p>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">If cancelled within 24 hours of session, or missed.</p>
            </div>
          </div>
          <div className="bg-card rounded-xl p-4 flex items-start gap-3">
            <div className="bg-info-soft p-1.5 rounded-lg shrink-0 mt-0.5">
              <RefreshCcw className="h-3.5 w-3.5 text-info" />
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground leading-snug">100% refund</p>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">If cancelled more than 24 hours in advance.</p>
            </div>
          </div>
        </div>
      </div>

      {!isTutor && (
        <p className="text-xs text-muted-foreground text-center pb-4">
          Questions about a payment? Message your tutor directly in the Chat tab.
        </p>
      )}
    </div>
  );
}
