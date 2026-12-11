import type { ReactNode } from "react";
import { motion } from "framer-motion";
import {
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  House,
  Library,
  FileText,
  Lightbulb,
  Mail,
  MessageSquare,
  Repeat,
  School,
  Smile,
  TrendingUp,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Group,
  PublicFooter,
  PublicHeader,
  Row,
  RowIcon,
  usePortalEntry,
} from "@/components/public-site";

// ---------------------------------------------------------------------------
// About Chloé, in her own words (lightly edited).
// ---------------------------------------------------------------------------

const CONTACT_EMAIL = "chloejenkins@claritymathematics.com";

const tutor = {
  name: "Chloé Jenkins",
  role: "Founder and tutor",
  /** Path of a photo in `public/`, or null to show initials. */
  photo: "/chloe.jpg" as string | null,
  initials: "CJ",
  intro: "Hi! I'm Chloé Jenkins. I'm a junior at Kent Place School in Summit, and I live in Montclair.",
  bio: [
    "I've loved teaching and helping other people understand math since middle school. Since then I've taught more students and more material each year, and learned how to teach students with different learning needs.",
    "I tutor students entering 3rd through 9th grade in basic math, pre-algebra, geometry and Algebra I, and I'm happy to teach other grades if the coursework is provided. I've tutored through Kent Place School, the Montclair Public School System and Lacordaire Academy, a Catholic school.",
    "Lessons are in person at the Montclair Public Library or at my home in Montclair.",
    "I tutor because I want fewer students to \u201chate math\u201d simply because it can be confusing. I want to show them how to not just understand and do math, but to love it as I have learned to.",
    "I'm currently in AP Calculus BC. I have a passion for math, physics and computer science, and I'd like to pursue a career in math.",
  ],
};

const subjects: [string, string][] = [
  ["Basic math", "Addition, subtraction, multiplication and division"],
  ["Pre-algebra", "Getting ready for algebra"],
  ["Geometry", "Shapes, angles, area and volume"],
  ["Algebra I", "Equations, functions and graphs"],
];

const experience: { place: string; detail: string }[] = [
  {
    place: "Kent Place School",
    detail: "Volunteering in kindergarten classrooms teaching reading, and tutoring elementary students after school.",
  },
  {
    place: "Montclair Public School System",
    detail: "Tutoring students in Montclair's public schools.",
  },
  {
    place: "Lacordaire Academy",
    detail: "Tutoring at Lacordaire Academy, a Catholic school.",
  },
];

// Where lessons happen. No street address on the public site: the exact
// location goes to families after they book.
const places = [
  {
    icon: Library,
    tint: "bg-[#FF9500]",
    title: "Montclair Public Library",
    body: "A quiet, public spot to work through problems together.",
  },
  {
    icon: House,
    tint: "bg-[#34C759]",
    title: "My home in Montclair",
    body: "A calm space set up for tutoring.",
  },
];

const approach = [
  {
    icon: Repeat,
    tint: "bg-[#0A84FF]",
    title: "Explain it back",
    body: "I teach each concept slowly, then ask students to explain it, and the steps of the problem they're practicing, back to me in their own words.",
  },
  {
    icon: Lightbulb,
    tint: "bg-[#0062D1]",
    title: "The math behind the math",
    body: "Students learn not just what they're doing, but why it works.",
  },
  {
    icon: Smile,
    tint: "bg-[#003E8A]",
    title: "Clarity, and even joy",
    body: "My goal is to help students find clarity, and even joy, in classes that are often confusing.",
  },
];

// What the Clarity portal does.
const portal = [
  {
    icon: CalendarDays,
    tint: "bg-[#FF9500]",
    title: "Book lessons",
    body: "See open times and book in a tap. Reminders arrive by email.",
  },
  {
    icon: MessageSquare,
    tint: "bg-[#34C759]",
    title: "Message between lessons",
    body: "Send a quick question or a photo of the problem you're stuck on.",
  },
  {
    icon: ClipboardCheck,
    tint: "bg-[#0A84FF]",
    title: "Homework in one place",
    body: "Assignments, submitted work and feedback, all together.",
  },
  {
    icon: TrendingUp,
    tint: "bg-[#5856D6]",
    title: "Progress you can see",
    body: "Lesson notes and progress over time, for students and parents.",
  },
  {
    icon: Users,
    tint: "bg-[#FF2D55]",
    title: "Parents stay in the loop",
    body: "Linked parent accounts get reports and can share feedback.",
  },
];

const steps = [
  {
    icon: CalendarDays,
    tint: "bg-[#0A84FF]",
    title: "Book a free first lesson",
    body: "Create an account, pick an open time, and we'll meet to see where things stand.",
  },
  {
    icon: FileText,
    tint: "bg-[#0062D1]",
    title: "Make a plan",
    body: "Together we set goals around school, upcoming tests, or the topics that feel hardest.",
  },
  {
    icon: TrendingUp,
    tint: "bg-[#003E8A]",
    title: "Meet regularly",
    body: "Private one-on-one lessons, with messages, homework and progress in your portal.",
  },
];

const pricing: [string, string][] = [
  ["First lesson", "Free"],
  ["Cancel 24h ahead", "Full refund"],
  ["Cancel within 24h", "50% refund"],
  ["Missed lesson", "Charged at 50%"],
];

export default function AboutPage() {
  const enterPortal = usePortalEntry();

  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <PublicHeader showAbout={false} />

      <main className="flex-1">
        <motion.section
          className="max-w-3xl mx-auto px-6 pt-14 pb-10 md:pt-20 md:pb-14 text-center"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.25, 0.1, 0.25, 1] }}
        >
          <p className="text-[17px] font-semibold text-brand">About Clarity</p>
          <h1 className="mt-2 text-[2.25rem] leading-[1.1] sm:text-[3rem] font-bold tracking-[-0.015em] text-balance">
            Math tutoring that makes it make sense.
          </h1>
          <p className="mt-5 mx-auto max-w-xl text-[19px] leading-relaxed text-muted-foreground text-balance">
            Clarity Mathematics is private, one&#8209;on&#8209;one tutoring in Montclair for students entering
            3rd through 9th grade, plus a portal where students and parents keep everything in one place.
          </p>
        </motion.section>

        <div className="max-w-3xl mx-auto px-5 pb-20 space-y-10">
          {/* Meet your tutor */}
          <section aria-labelledby="meet-tutor">
            <h2 id="meet-tutor" className="eyebrow px-4 mb-2 flex items-center gap-2">
              Meet your tutor
            </h2>
            <div data-card className="rounded-xl bg-card p-5 sm:p-6">
              <div className="flex items-center gap-4">
                <Portrait />
                <div className="min-w-0">
                  <p className="text-[22px] font-semibold leading-tight">{tutor.name}</p>
                  <p className="mt-0.5 text-[15px] text-muted-foreground">{tutor.role}</p>
                </div>
              </div>
              <div className="mt-5 space-y-3 text-[17px] leading-relaxed text-foreground/85">
                <p>{tutor.intro}</p>
                {tutor.bio.map((p) => (
                  <p key={p.slice(0, 24)}>{p}</p>
                ))}
              </div>
            </div>
          </section>

          <div className="grid gap-10 md:grid-cols-2 md:gap-6 items-start">
            <Group
              title="Subjects and levels"
              footnote="For students entering 3rd through 9th grade. I'm also happy to teach other grades if the coursework is provided."
            >
              {subjects.map(([subject, detail]) => (
                <Row key={subject}>
                  <div className="min-w-0">
                    <p className="text-[17px]">{subject}</p>
                    <p className="mt-0.5 text-[15px] leading-snug text-muted-foreground">{detail}</p>
                  </div>
                </Row>
              ))}
            </Group>

            <Group title="My approach">
              {approach.map((a) => (
                <IconRow key={a.title} {...a} />
              ))}
            </Group>
          </div>

          <Group title="Tutoring experience">
            {experience.map((e) => (
              <IconRow
                key={e.place}
                icon={School}
                tint="bg-[#5856D6]"
                title={e.place}
                body={e.detail}
              />
            ))}
          </Group>

          <Group title="Where we meet" footnote="All lessons are in person in Montclair. I'll share the exact location after you book.">
            {places.map((p) => (
              <IconRow key={p.title} {...p} />
            ))}
          </Group>

          <Group title="How it works">
            {steps.map((s) => (
              <IconRow key={s.title} {...s} />
            ))}
          </Group>

          <Group
            title="What's in your portal"
            footnote="Works on phone, tablet and computer. Nothing to install."
          >
            {portal.map((p) => (
              <IconRow key={p.title} {...p} />
            ))}
          </Group>

          <div className="grid gap-10 md:grid-cols-2 md:gap-6 items-start">
            <Group title="Simple, fair pricing">
              {pricing.map(([term, value]) => (
                <Row key={term} center>
                  <span className="text-[17px]">{term}</span>
                  <span className="ml-auto text-[17px] text-muted-foreground">{value}</span>
                </Row>
              ))}
            </Group>

            <Group title="Paying is easy">
              <Row center>
                <span className="h-8 w-8 shrink-0 rounded-[8px] bg-[#008CFF] flex items-center justify-center" aria-hidden>
                  <svg viewBox="0 0 24 24" className="h-4 w-4 fill-white" xmlns="http://www.w3.org/2000/svg">
                    <path d="M19.014 2.002c.394 1.18.569 2.398.569 3.95C19.583 11.2 14.72 18.3 10.8 22H3.985L1 3.23l6.02-.567 1.567 12.634c1.46-2.48 3.26-6.386 3.26-9.048 0-1.458-.25-2.449-.622-3.277l7.79-.97z" />
                  </svg>
                </span>
                <div className="min-w-0">
                  <p className="text-[17px]">Venmo</p>
                  <p className="text-[15px] text-muted-foreground truncate">@Chloe-Jenkins-46</p>
                </div>
              </Row>
              <Row center>
                <span className="h-8 w-8 shrink-0 rounded-[8px] bg-[#6D1ED4] flex items-center justify-center" aria-hidden>
                  <svg viewBox="0 0 24 24" className="h-4 w-4 fill-white" xmlns="http://www.w3.org/2000/svg">
                    <path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.25 16.5H9.362l5.513-8.25H8.75v-1.5h8.138L11.375 15H17.25v1.5z" />
                  </svg>
                </span>
                <div className="min-w-0">
                  <p className="text-[17px]">Zelle</p>
                  <p className="text-[15px] text-muted-foreground truncate">{CONTACT_EMAIL}</p>
                  <p className="text-[15px] text-muted-foreground">(862) 357-1374</p>
                </div>
              </Row>
              <Row center>
                <span className="h-8 w-8 shrink-0 rounded-[8px] bg-[#00B259] flex items-center justify-center text-white text-[15px] font-bold" aria-hidden>
                  G
                </span>
                <div className="min-w-0">
                  <p className="text-[17px]">Greenlight</p>
                  <p className="text-[15px] text-muted-foreground truncate">Pay link in your portal</p>
                </div>
              </Row>
            </Group>
          </div>

          {/* Closing call to action */}
          <section className="text-center pt-4">
            <h2 className="text-[28px] leading-tight font-bold tracking-[-0.01em] text-balance">
              Ready to get started?
            </h2>
            <p className="mt-2 text-[17px] text-muted-foreground">Your first lesson is free.</p>
            <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
              <Button onClick={enterPortal} className="h-12 px-8 rounded-full text-[17px] w-full sm:w-auto">
                Enter my portal
              </Button>
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="inline-flex items-center justify-center gap-2 h-12 px-6 rounded-full text-[17px] font-medium text-brand hover:bg-accent transition-colors"
              >
                <Mail className="h-[18px] w-[18px]" aria-hidden />
                Email a question
                <ChevronRight className="h-4 w-4 -ml-1 opacity-60" aria-hidden />
              </a>
            </div>
          </section>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}

function IconRow({
  icon: Icon,
  tint,
  title,
  body,
}: {
  icon: React.ComponentType<{ className?: string }>;
  tint: string;
  title: string;
  body: ReactNode;
}) {
  return (
    <Row>
      <RowIcon tint={tint}>
        <Icon className="h-[18px] w-[18px]" />
      </RowIcon>
      <div className="min-w-0">
        <p className="text-[17px] font-semibold">{title}</p>
        <p className="mt-0.5 text-[15px] leading-snug text-muted-foreground">{body}</p>
      </div>
    </Row>
  );
}

function Portrait() {
  if (tutor.photo) {
    return (
      <img
        src={tutor.photo}
        alt={tutor.name}
        className="h-28 w-28 sm:h-32 sm:w-32 shrink-0 rounded-[22%] object-cover bg-muted"
      />
    );
  }
  return (
    <span
      className="h-20 w-20 shrink-0 rounded-full flex items-center justify-center text-white text-[28px] font-semibold bg-gradient-to-b from-[#2A8CFF] to-[#0062D1]"
      aria-hidden
    >
      {tutor.initials}
    </span>
  );
}
