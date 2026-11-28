"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion, useAnimationControls, useReducedMotion } from "framer-motion";
import { Hand } from "lucide-react";
import { cn } from "@/lib/cn";

/** How the row dresses each card. "none" = the card brings its own background. */
type Tone = "light" | "dark" | "none";

const TONES: Record<Tone, string> = {
  light: "rounded-[24px] bg-white p-5 shadow-[0_18px_36px_-22px_rgba(44,66,50,0.5)] ring-1 ring-deep/5",
  dark: "rounded-[22px] border border-white/12 bg-[#34503c] p-5 shadow-[0_18px_36px_-20px_rgba(0,0,0,0.5)]",
  none: "",
};

/** Card width: "half" ≈ two cards on screen (products), "wide" ≈ one card (orders, packages…). */
const SIZES = { half: "w-[41%]", wide: "w-[84%]" } as const;

/**
 * Cards side by side in a row you swipe left/right. Phones only by default
 * (pages show their own grid from md up); `all` shows it everywhere.
 * The next card always peeks in from the edge, and the row "nudges" when it
 * scrolls into view so people can see there's more. Native scrolling, so
 * momentum and snapping feel like the phone.
 */
export function SwipeRow({
  items,
  label = "Cards",
  size = "wide",
  tone = "none",
  all = false,
  className,
}: {
  items: ReactNode[];
  label?: string;
  size?: keyof typeof SIZES;
  tone?: Tone;
  /** Show on every screen size (default: phones only). */
  all?: boolean;
  className?: string;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const track = useAnimationControls();
  const reduce = useReducedMotion();
  const [touched, setTouched] = useState(false);
  const [edges, setEdges] = useState({ start: true, end: false });
  const [progress, setProgress] = useState({ size: 1, at: 0 });
  const touchedRef = useRef(false);
  const n = items.length;

  // Fades, progress bar and "seen more" state follow the real scroll position.
  function measure() {
    const el = scroller.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setEdges({ start: el.scrollLeft <= 4, end: el.scrollLeft >= max - 4 });
    setProgress({ size: max > 0 ? el.clientWidth / el.scrollWidth : 1, at: max > 0 ? el.scrollLeft / max : 0 });
    if (el.scrollLeft > 24 && !touchedRef.current) {
      touchedRef.current = true;
      setTouched(true);
    }
  }

  useEffect(() => {
    measure();
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [n]);

  // The nudge: when the row first comes into view, slide the cards a little
  // to the left and back (a visual hint only; the scroll position never moves).
  // Repeats once more a few seconds later if they still haven't swiped.
  useEffect(() => {
    const el = scroller.current;
    if (!el || reduce || n < 2) return;
    const timers: number[] = [];
    const nudge = () => {
      if (touchedRef.current || el.scrollWidth <= el.clientWidth + 4) return;
      void track.start({ x: [0, -64, 0], transition: { duration: 1.1, ease: [0.45, 0, 0.2, 1], times: [0, 0.45, 1] } });
    };
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        io.disconnect();
        timers.push(window.setTimeout(nudge, 450), window.setTimeout(nudge, 5000));
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [reduce, n, track]);

  if (!n) return null;
  const dark = tone === "dark";

  // Gentle fade on whichever side still has cards. It never fully hides the
  // peeking card: seeing part of the next one is what says "swipe for more".
  const fadeL = edges.start ? "black 0" : "rgba(0,0,0,0.35) 0, black 24px";
  const fadeR = edges.end ? "black 100%" : "black calc(100% - 44px), rgba(0,0,0,0.35) 100%";
  const mask = `linear-gradient(to right, ${fadeL}, ${fadeR})`;

  return (
    <div className={cn(!all && "md:hidden", className)}>
      <div
        ref={scroller}
        role="region"
        aria-roledescription="carousel"
        aria-label={label}
        tabIndex={0}
        onScroll={measure}
        onPointerDown={() => {
          touchedRef.current = true;
          track.stop();
          void track.start({ x: 0, transition: { duration: 0.2 } });
        }}
        className="-mx-4 snap-x snap-mandatory overflow-x-auto overscroll-x-contain scroll-px-4 px-4 pb-3 pt-1 outline-none no-scrollbar"
        style={{ maskImage: mask, WebkitMaskImage: mask }}
      >
        <motion.div animate={track} className="flex gap-3">
          {items.map((node, i) => (
            <motion.div
              key={i}
              className={cn("shrink-0 snap-start", SIZES[size])}
              initial={reduce ? false : { opacity: 0, x: 28, scale: 0.96 }}
              whileInView={{ opacity: 1, x: 0, scale: 1 }}
              viewport={{ once: true, amount: "some" }}
              transition={{ type: "spring", stiffness: 260, damping: 26, delay: Math.min(i, 3) * 0.06 }}
            >
              {tone === "none" ? node : <div className={cn("h-full", TONES[tone])}>{node}</div>}
            </motion.div>
          ))}
        </motion.div>
      </div>

      {n > (size === "half" ? 2 : 1) ? (
        <div className="mt-1 flex items-center justify-between gap-3">
          <p className={cn("flex items-center gap-1.5 text-[11px] italic", dark ? "text-white/55" : "text-deep/45")}>
            <motion.span
              aria-hidden
              animate={touched || reduce ? { x: 0 } : { x: [0, -5, 5, 0] }}
              transition={{ duration: 1.6, repeat: touched ? 0 : Infinity }}
              className="inline-flex"
            >
              <Hand size={11} />
            </motion.span>
            {edges.end ? "You've seen them all" : "Swipe left to see more"}
          </p>
          {/* Scroll progress: the thumb is as wide as the visible share of the row. */}
          <div className={cn("relative h-1 w-16 overflow-hidden rounded-full", dark ? "bg-white/15" : "bg-deep/10")} aria-hidden>
            <span
              className={cn("absolute inset-y-0 left-0 rounded-full transition-[width] duration-200", dark ? "bg-honey" : "bg-deep")}
              style={{
                width: `${Math.max(progress.size * 100, 12)}%`,
                transform: `translateX(${progress.at * ((1 / Math.max(progress.size, 0.12)) - 1) * 100}%)`,
              }}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
