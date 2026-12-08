"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BottomSheet } from "./BottomSheet";
import { Button } from "./Button";

const MINUTE = 60_000;

const DEFAULT_EVENTS = [
  "pointerdown",
  "pointermove",
  "keydown",
  "wheel",
  "touchstart",
  "scroll",
] as const;

export type SessionTimeoutProps = {
  /** Only watch for idleness while this is true (i.e. someone is signed in). */
  enabled: boolean;
  /** Signs the user out. Called once when the idle limit is reached, or from "Log out now". */
  onLogout: () => void | Promise<unknown>;
  /** Idle time before signing out. Default: 45 minutes. */
  timeoutMs?: number;
  /** How long before sign-out to show the "still there?" prompt. 0 hides it. Default: 60 seconds. */
  warningMs?: number;
  /**
   * localStorage key holding the last activity time. Shared by every tab, so using
   * the app in one tab keeps the others signed in, and it outlives closing the browser.
   */
  storageKey?: string;
  /** DOM events that count as activity. */
  events?: readonly string[];
  /** Called when the warning prompt opens. */
  onWarn?: () => void;
  title?: string;
  /** Prompt body; receives the seconds left. */
  message?: (secondsLeft: number) => string;
  stayLabel?: string;
  logoutLabel?: string;
};

function readStored(key: string): number | null {
  try {
    const n = Number(window.localStorage.getItem(key));
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function writeStored(key: string, value: number | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, String(value));
  } catch {
    /* storage unavailable (private mode): timer still works per tab */
  }
}

/**
 * Signs the user out after a period without interaction.
 *
 * Time is measured from a stored timestamp rather than a running timer, so a
 * phone that slept, a background tab, or a browser reopened hours later is
 * still signed out on return.
 */
export function SessionTimeout({
  enabled,
  onLogout,
  timeoutMs = 45 * MINUTE,
  warningMs = MINUTE,
  storageKey = "dht-last-activity",
  events = DEFAULT_EVENTS,
  onWarn,
  title = "Still there?",
  message = (s) =>
    `For your security, you'll be logged out in ${s} second${s === 1 ? "" : "s"} because you haven't used the app for a while.`,
  stayLabel = "Stay logged in",
  logoutLabel = "Log out now",
}: SessionTimeoutProps) {
  const lastRef = useRef(0);
  const firingRef = useRef(false);
  const warningRef = useRef(false);
  const wasEnabledRef = useRef(enabled);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  // Keep the latest callbacks without restarting listeners.
  const onLogoutRef = useRef(onLogout);
  const onWarnRef = useRef(onWarn);
  onLogoutRef.current = onLogout;
  onWarnRef.current = onWarn;

  const closeWarning = useCallback(() => {
    warningRef.current = false;
    setSecondsLeft(null);
  }, []);

  const expire = useCallback(async () => {
    if (firingRef.current) return;
    firingRef.current = true;
    closeWarning();
    writeStored(storageKey, null);
    try {
      await onLogoutRef.current();
    } finally {
      firingRef.current = false;
    }
  }, [closeWarning, storageKey]);

  const markActive = useCallback(() => {
    const now = Date.now();
    lastRef.current = now;
    writeStored(storageKey, now);
    closeWarning();
  }, [closeWarning, storageKey]);

  /** Signs out if the limit has passed; opens or updates the prompt when close. */
  const check = useCallback(() => {
    if (firingRef.current) return true;
    const idle = Date.now() - lastRef.current;
    if (idle >= timeoutMs) {
      void expire();
      return true;
    }
    const left = timeoutMs - idle;
    if (warningMs > 0 && left <= warningMs) {
      if (!warningRef.current) {
        warningRef.current = true;
        onWarnRef.current?.();
      }
      setSecondsLeft(Math.ceil(left / 1000));
    } else if (warningRef.current) {
      closeWarning();
    }
    return false;
  }, [closeWarning, expire, timeoutMs, warningMs]);

  // Clear the timestamp on sign-out (manual or idle) so the next sign-in starts fresh.
  useEffect(() => {
    if (wasEnabledRef.current && !enabled) {
      writeStored(storageKey, null);
      closeWarning();
    }
    wasEnabledRef.current = enabled;
  }, [enabled, storageKey, closeWarning]);

  useEffect(() => {
    if (!enabled) return;

    const stored = readStored(storageKey);
    if (stored === null) markActive();
    else lastRef.current = stored;
    // Returning after the limit (e.g. browser reopened next day): sign out now.
    if (check()) return;

    let lastWrite = 0;
    const onActivity = () => {
      // Passive movement doesn't dismiss the prompt; the user must answer it.
      if (warningRef.current) return;
      // The first event after a long absence must not count as fresh activity.
      if (check()) return;
      const now = Date.now();
      if (now - lastWrite < 1000) return; // throttle storage writes
      lastWrite = now;
      markActive();
    };

    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };

    // Another tab was used: adopt its timestamp.
    const onStorage = (e: StorageEvent) => {
      if (e.key !== storageKey || !e.newValue) return;
      const n = Number(e.newValue);
      if (Number.isFinite(n) && n > lastRef.current) {
        lastRef.current = n;
        if (warningRef.current) closeWarning();
      }
    };

    const opts: AddEventListenerOptions = { passive: true, capture: true };
    events.forEach((ev) => document.addEventListener(ev, onActivity, opts));
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener("storage", onStorage);
    const tick = window.setInterval(check, 1000);

    return () => {
      events.forEach((ev) => document.removeEventListener(ev, onActivity, opts));
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("storage", onStorage);
      window.clearInterval(tick);
    };
  }, [enabled, events, storageKey, check, markActive, closeWarning]);

  if (!enabled || secondsLeft === null) return null;

  return (
    <BottomSheet open onClose={markActive} title={title}>
      <p className="text-sm leading-relaxed text-deep/70" aria-live="polite">
        {message(secondsLeft)}
      </p>
      <div className="mt-5 grid gap-2 sm:grid-cols-2">
        <Button variant="tertiary" className="text-danger" onClick={() => expire()}>
          {logoutLabel}
        </Button>
        <Button variant="dark" onClick={markActive}>
          {stayLabel}
        </Button>
      </div>
    </BottomSheet>
  );
}
