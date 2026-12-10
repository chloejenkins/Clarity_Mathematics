import type { ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@workspace/replit-auth-web";
import { Logo } from "@/components/logo";

/**
 * Shared pieces of the public (signed-out) pages: the landing page and the
 * About page. Laid out like iOS Settings: a frosted top bar, inset grouped
 * lists of rows on the grey grouped background, and a quiet footer.
 */

/**
 * Opens sign-in for visitors. Someone who is already signed in (for
 * example, after signing in from the About page) goes straight to their
 * portal instead.
 */
export function usePortalEntry() {
  const { isAuthenticated, login } = useAuth();
  const [, navigate] = useLocation();
  return () => (isAuthenticated ? navigate("/") : login());
}

export function PublicHeader({ showAbout = true }: { showAbout?: boolean }) {
  const enterPortal = usePortalEntry();
  return (
    <header className="sticky top-0 z-10 border-b border-border bg-background/80 backdrop-blur-xl backdrop-saturate-150 pt-[env(safe-area-inset-top)]">
      <div className="max-w-5xl mx-auto px-5 md:px-8 h-14 flex items-center justify-between">
        <Link href="/" aria-label="Clarity Mathematics home" className="rounded-md">
          <Logo className="text-foreground" style={{ fontSize: "1.0625rem" }} />
        </Link>
        <nav className="flex items-center gap-1 -mr-3">
          {showAbout && (
            <Link
              href="/about"
              className="hidden sm:inline-flex items-center text-[15px] font-medium text-foreground/80 px-3 h-11 rounded-full hover:bg-accent transition-colors"
            >
              About
            </Link>
          )}
          <button
            onClick={enterPortal}
            type="button"
            className="text-[15px] font-medium text-brand px-3 h-11 rounded-full hover:bg-accent transition-colors"
          >
            Sign in
          </button>
        </nav>
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="border-t border-border pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      <div className="max-w-5xl mx-auto px-5 md:px-8 pt-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-[13px] text-muted-foreground">
        <p>© {new Date().getFullYear()} Clarity Mathematics</p>
        <div className="flex items-center gap-5">
          <Link href="/about" className="py-2 hover:text-foreground transition-colors">
            About
          </Link>
          <Link href="/privacy" className="py-2 hover:text-foreground transition-colors">
            Privacy
          </Link>
          <Link href="/terms" className="py-2 hover:text-foreground transition-colors">
            Terms
          </Link>
        </div>
      </div>
    </footer>
  );
}

/** An iOS-style inset grouped section: optional header and footnote, white rounded group. */
export function Group({
  title,
  badge,
  footnote,
  children,
}: {
  title?: string;
  /** Shown beside the title, such as a "Draft" label. */
  badge?: ReactNode;
  footnote?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section>
      {title && (
        <h2 className="eyebrow px-4 mb-2 flex items-center gap-2">
          {title}
          {badge}
        </h2>
      )}
      <div data-card className="rounded-xl bg-card overflow-hidden divide-y divide-border">
        {children}
      </div>
      {footnote && <p className="px-4 mt-2 text-[13px] leading-snug text-muted-foreground">{footnote}</p>}
    </section>
  );
}

export function Row({ children, center = false }: { children: ReactNode; center?: boolean }) {
  return (
    <div className={`flex gap-3.5 px-4 py-3 min-h-11 ${center ? "items-center" : "items-start"}`}>
      {children}
    </div>
  );
}

/** The small rounded icon square that leads a row, like iOS Settings. */
export function RowIcon({ tint, children }: { tint: string; children: ReactNode }) {
  return (
    <span
      className={`mt-0.5 h-8 w-8 shrink-0 rounded-[8px] flex items-center justify-center text-white ${tint}`}
      aria-hidden
    >
      {children}
    </span>
  );
}
