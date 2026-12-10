import type { ReactNode } from "react";
import { Link } from "wouter";
import { motion } from "framer-motion";
import { BookOpen, ChevronRight, LogIn } from "lucide-react";
import { LogoTile } from "@/components/logo";
import { PublicFooter, PublicHeader, usePortalEntry } from "@/components/public-site";

/**
 * The front door for signed-out visitors: two clear choices. New families
 * go to the About page; students, parents and the tutor sign in to their
 * portal. Everything else (how lessons work, pricing, paying) lives on
 * the About page.
 */
export default function LandingPage() {
  const enterPortal = usePortalEntry();

  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <PublicHeader showAbout={false} />

      <main className="flex-1 flex items-center">
        <motion.section
          className="w-full max-w-3xl mx-auto px-5 pt-14 pb-16 md:pt-20 md:pb-24 text-center"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.25, 0.1, 0.25, 1] }}
        >
          <div className="flex justify-center">
            <LogoTile size="4.5rem" />
          </div>
          <p className="mt-6 text-[17px] font-semibold text-brand">Clarity Mathematics</p>
          <h1 className="mt-2 text-[2.5rem] leading-[1.08] sm:text-[3.25rem] md:text-[3.75rem] font-bold tracking-[-0.015em] text-balance">
            Private one&#8209;on&#8209;one math tutoring.
          </h1>
          <p className="mt-5 mx-auto max-w-xl text-[19px] leading-relaxed text-muted-foreground text-balance">
            New here? Find out how lessons work. Already a student or parent? Head to your portal.
          </p>

          <div className="mt-10 grid gap-3 sm:grid-cols-2 text-left">
            <Choice
              as="link"
              href="/about"
              icon={<BookOpen className="h-[22px] w-[22px]" />}
              tint="bg-[#0A84FF]"
              title="Learn about Clarity"
              body="Meet your tutor, see how lessons work, and find pricing."
            />
            <Choice
              as="button"
              onClick={enterPortal}
              icon={<LogIn className="h-[22px] w-[22px]" />}
              tint="bg-[#0062D1]"
              title="Enter my portal"
              body="Lessons, messages, homework and progress."
            />
          </div>
          <p className="mt-5 text-[15px] text-muted-foreground">Your first lesson is free.</p>
        </motion.section>
      </main>

      <PublicFooter />
    </div>
  );
}

type ChoiceProps = {
  icon: ReactNode;
  tint: string;
  title: string;
  body: string;
} & ({ as: "link"; href: string } | { as: "button"; onClick: () => void });

/** A large tappable choice, styled like a single-row inset group. */
function Choice(props: ChoiceProps) {
  const content = (
    <>
      <span
        className={`h-11 w-11 shrink-0 rounded-[11px] flex items-center justify-center text-white ${props.tint}`}
        aria-hidden
      >
        {props.icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] font-semibold text-foreground">{props.title}</span>
        <span className="mt-0.5 block text-[15px] leading-snug text-muted-foreground">{props.body}</span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground/60" aria-hidden />
    </>
  );
  const className =
    "flex items-center gap-4 rounded-xl bg-card px-4 py-4 min-h-[5.5rem] transition-colors hover:bg-accent/60 active:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  if (props.as === "link") {
    return (
      <Link href={props.href} data-card className={className}>
        {content}
      </Link>
    );
  }
  return (
    <button type="button" onClick={props.onClick} data-card className={`${className} w-full text-left`}>
      {content}
    </button>
  );
}
