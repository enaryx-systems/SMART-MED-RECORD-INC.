"use client";

import { useCallback, useEffect, useState } from "react";

const MAX_KEYS = 300;

/**
 * Remembers (per browser) which notifications the user has clicked open, so
 * the bell's badge counts only unopened ones and opened rows show as
 * "Opened". Keys should change when a notification means something new
 * (e.g. a case going from "due soon" to "overdue").
 */
export function useOpenedNotifications(storageKey: string) {
  const [opened, setOpened] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) setOpened(new Set(JSON.parse(raw) as string[]));
    } catch {
      /* corrupt or unavailable storage — start empty */
    }
  }, [storageKey]);

  const markOpened = useCallback(
    (key: string) => {
      setOpened((prev) => {
        if (prev.has(key)) return prev;
        const next = new Set(prev);
        next.add(key);
        const list = [...next].slice(-MAX_KEYS);
        try {
          window.localStorage.setItem(storageKey, JSON.stringify(list));
        } catch {
          /* storage full or blocked — keep it in memory only */
        }
        return new Set(list);
      });
    },
    [storageKey],
  );

  const isOpened = useCallback((key: string) => opened.has(key), [opened]);

  return { isOpened, markOpened };
}

/** Popover box: anchored under the bell on larger screens, full-width sheet under the header on phones. */
export const NOTIFICATION_POPOVER_CLASS =
  "portal-popover z-popover overflow-hidden max-sm:fixed max-sm:inset-x-3 max-sm:top-[4.5rem] sm:absolute sm:right-0 sm:top-[calc(100%+10px)] sm:w-96";

/** Scrolling list inside the popover. */
export const NOTIFICATION_LIST_CLASS = "no-scrollbar max-h-[65vh] overflow-y-auto sm:max-h-96";

/** One notification row; opened rows are dimmed. */
export function notificationRowClass(opened: boolean) {
  return `flex items-start gap-2.5 rounded-xl px-3 py-2.5 transition-colors duration-fast hover:bg-mint/30 ${
    opened ? "opacity-60" : "bg-mint/20"
  }`;
}
