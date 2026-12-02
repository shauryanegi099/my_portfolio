"use client";

/**
 * PAGE TRANSITION: "power cycle".
 *
 * Out: two black panels close from the top and bottom edges like a CRT
 * switching off, the image collapses to a bright horizontal line, the line
 * collapses to a dot. A mono readout shows the request being resolved.
 * In:  the dot opens into a line, the line opens into the new page.
 *
 * Usage:
 *   <TransitionLink href="/about">Enter the story</TransitionLink>
 *   const { navigate } = usePageTransition(); navigate("/about");
 *
 * Same-page hash links (e.g. "/#work" while on "/") smooth-scroll instead.
 * Modified clicks (cmd/ctrl/shift/middle) behave natively (Next's Link only
 * calls onNavigate for SPA navigations).
 */
import Link, { type LinkProps } from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type AnchorHTMLAttributes,
  type ReactNode,
} from "react";
import { gsap } from "@/lib/gsap";
import { getLenis, scrollToTarget } from "./SmoothScroll";

type Ctx = { navigate: (href: string) => void; isTransitioning: () => boolean };

const TransitionContext = createContext<Ctx>({
  navigate: () => {},
  isTransitioning: () => false,
});

export function usePageTransition() {
  return useContext(TransitionContext);
}

/** "/about?play=1#x" → path "/about", hash "#x" (the query rides along in the push, not in comparisons) */
function splitHref(href: string) {
  const [beforeHash, hash] = href.split("#");
  const [path] = beforeHash.split("?");
  return { path: path || "/", hash: hash ? `#${hash}` : "" };
}

export function TransitionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();

  const rootRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLDivElement>(null);
  const metaRef = useRef<HTMLDivElement>(null);
  const pathRef = useRef<HTMLSpanElement>(null);
  const statusRef = useRef<HTMLSpanElement>(null);

  const pending = useRef<{ path: string; hash: string; started: number } | null>(null);
  const busy = useRef(false);
  const tl = useRef<gsap.core.Timeline | null>(null);

  // Park the overlay in its "open" state on mount.
  useEffect(() => {
    gsap.set(rootRef.current, { autoAlpha: 0 });
    gsap.set(topRef.current, { yPercent: -101 });
    gsap.set(bottomRef.current, { yPercent: 101 });
    gsap.set(lineRef.current, { scaleX: 0, autoAlpha: 0 });
    gsap.set(metaRef.current, { autoAlpha: 0 });
  }, []);

  const playIn = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    tl.current?.kill();
    const t = gsap.timeline({
      defaults: { ease: "glide" },
      onComplete: () => {
        gsap.set(root, { autoAlpha: 0 });
        busy.current = false;
        getLenis()?.start();
        document.documentElement.classList.remove("is-transitioning");
      },
    });
    t.set(lineRef.current, { autoAlpha: 1, scaleX: 0.004 })
      .to(statusRef.current, { duration: 0.2, scrambleText: { text: "200", chars: "0123456789", speed: 0.6 } }, 0)
      .to(lineRef.current, { scaleX: 1, duration: 0.42, ease: "swift" }, 0.05)
      .to(metaRef.current, { autoAlpha: 0, duration: 0.3 }, 0.25)
      .to(topRef.current, { yPercent: -101, duration: 1.05 }, 0.42)
      .to(bottomRef.current, { yPercent: 101, duration: 1.05 }, 0.42)
      .to(lineRef.current, { autoAlpha: 0, duration: 0.35, ease: "power2.out" }, 0.5);
    tl.current = t;
  }, []);

  const navigate = useCallback(
    (href: string) => {
      const { path, hash } = splitHref(href);

      // Same page: just scroll.
      if (path === pathname) {
        if (hash) scrollToTarget(hash, { offset: -16 });
        else scrollToTarget(0);
        return;
      }
      if (busy.current) return;

      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduce) {
        router.push(href);
        return;
      }

      busy.current = true;
      pending.current = { path, hash, started: performance.now() };
      getLenis()?.stop();
      document.documentElement.classList.add("is-transitioning");
      router.prefetch(path);

      if (pathRef.current) pathRef.current.textContent = path;
      if (statusRef.current) statusRef.current.textContent = "···";

      tl.current?.kill();
      const t = gsap.timeline({
        defaults: { ease: "snap" },
        onComplete: () => router.push(href),
      });
      t.set(rootRef.current, { autoAlpha: 1 })
        .fromTo(topRef.current, { yPercent: -101 }, { yPercent: 0, duration: 0.62 }, 0)
        .fromTo(bottomRef.current, { yPercent: 101 }, { yPercent: 0, duration: 0.62 }, 0)
        .fromTo(
          lineRef.current,
          { scaleX: 0, autoAlpha: 0 },
          { scaleX: 1, autoAlpha: 1, duration: 0.36, ease: "swift" },
          0.4,
        )
        .fromTo(metaRef.current, { autoAlpha: 0, y: 6 }, { autoAlpha: 1, y: 0, duration: 0.4, ease: "glide" }, 0.48)
        .to(lineRef.current, { scaleX: 0.004, duration: 0.34, ease: "swift" }, 0.8);
      tl.current = t;
    },
    [pathname, router],
  );

  // When the route actually changes, open the new page.
  useEffect(() => {
    const p = pending.current;
    if (!p) return;
    if (pathname !== p.path) return;
    pending.current = null;
    // Give the new page two frames to mount and measure before opening.
    let r2 = 0;
    const r1 = requestAnimationFrame(() => {
      r2 = requestAnimationFrame(() => {
        if (p.hash) scrollToTarget(p.hash, { immediate: true });
        playIn();
      });
    });
    return () => {
      cancelAnimationFrame(r1);
      cancelAnimationFrame(r2);
    };
  }, [pathname, playIn]);

  // Safety net: never leave the overlay closed if navigation stalls.
  useEffect(() => {
    const id = window.setInterval(() => {
      const p = pending.current;
      if (p && performance.now() - p.started > 8000) {
        pending.current = null;
        playIn();
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [playIn]);

  const value = useMemo<Ctx>(() => ({ navigate, isTransitioning: () => busy.current }), [navigate]);

  return (
    <TransitionContext.Provider value={value}>
      {children}
      <div
        ref={rootRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[90]"
        style={{ visibility: "hidden" }}
      >
        <div ref={topRef} className="absolute inset-x-0 top-0 h-[50.5vh] bg-void" />
        <div ref={bottomRef} className="absolute inset-x-0 bottom-0 h-[50.5vh] bg-void" />
        <div
          ref={lineRef}
          className="absolute left-0 top-1/2 h-[2px] w-full -translate-y-1/2 origin-center bg-paper"
          style={{ boxShadow: "0 0 18px 2px rgba(182,171,255,0.55), 0 0 2px rgba(236,235,230,0.9)" }}
        />
        <div
          ref={metaRef}
          className="mono-label absolute left-1/2 top-1/2 mt-6 -translate-x-1/2 whitespace-nowrap text-fog"
        >
          <span className="text-dim">GET</span>{" "}
          <span ref={pathRef} className="text-paper">
            /
          </span>{" "}
          <span className="text-dim">→</span>{" "}
          <span ref={statusRef} className="text-signal">
            ···
          </span>
        </div>
      </div>
    </TransitionContext.Provider>
  );
}

type TransitionLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> &
  Omit<LinkProps, "href" | "onNavigate"> & {
    href: string;
    children: ReactNode;
  };

/**
 * Drop-in replacement for next/link that plays the power-cycle transition
 * for internal route changes and smooth-scrolls same-page hashes.
 */
export const TransitionLink = forwardRef<HTMLAnchorElement, TransitionLinkProps>(
  function TransitionLink({ href, children, onClick, ...rest }, ref) {
    const { navigate } = usePageTransition();
    const pathname = usePathname();
    return (
      <Link
        ref={ref}
        href={href}
        {...rest}
        onClick={(e) => {
          onClick?.(e);
          // Same-page hash: handle here (Link would not call onNavigate reliably).
          const { path, hash } = splitHref(href);
          if (!e.defaultPrevented && path === pathname && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) {
            e.preventDefault();
            if (hash) scrollToTarget(hash, { offset: -16 });
            else scrollToTarget(0);
          }
        }}
        onNavigate={(e) => {
          e.preventDefault();
          navigate(href);
        }}
      >
        {children}
      </Link>
    );
  },
);
