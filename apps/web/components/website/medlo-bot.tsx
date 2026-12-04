"use client";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { Send, X } from "lucide-react";
import { medloAnswer, type MedloReply } from "./medlo-brain";
import styles from "./medlo-bot.module.css";

/**
 * Medlo ("medical" + "hello") — the marketing site's floating helper.
 *
 * Deliberately not AI: answers come from the deterministic intent matcher in
 * ./medlo-brain.ts (the product has no AI features — see CLAUDE.md).
 * Website-only; never import this from the portal.
 */

type Activity = "idle" | "walk" | "read" | "jump" | "review" | "wave";

const ACTIVITIES: { name: Activity; caption: string }[] = [
  { name: "wave", caption: "Hi! I'm Medlo" },
  { name: "walk", caption: "Making my rounds…" },
  { name: "read", caption: "Reading records…" },
  { name: "review", caption: "Chronology verified!" },
  { name: "jump", caption: "New case uploaded!" },
  { name: "idle", caption: "Need help? Tap me" },
];
const ACTIVITY_MS = 4400;

/* -------------------------------------------------------------------------- */
/* The bot artwork                                                            */
/* -------------------------------------------------------------------------- */

const VISOR = "#1A1D2B";
const EYE = "#5B7CFA";
const CROSS = "#7C86E8";

function MedloFigure({ props = true }: { props?: boolean }) {
  return (
    <svg viewBox="0 0 120 140" className={styles.svg} aria-hidden="true">
      <ellipse className={styles.shadow} cx="60" cy="133" rx="30" ry="4.5" fill="#00453A" />

      <g className={styles.body}>
        {/* legs sit behind the body */}
        <g stroke={VISOR} strokeWidth="2.6" strokeLinecap="round" fill="none">
          <path className={`${styles.leg} ${styles.legLeft}`} d="M50 100 L48 117 L43 118" />
          <path className={`${styles.leg} ${styles.legRight}`} d="M70 100 L72 117 L77 118" />
        </g>

        {/* antenna */}
        <g className={styles.antenna}>
          <path
            d="M70 30 C70 14 80 6 92 11"
            stroke="#E2E1E7"
            strokeWidth="9"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M70 30 C70 14 80 6 92 11"
            stroke="#fff"
            strokeWidth="6.5"
            strokeLinecap="round"
            fill="none"
          />
        </g>

        {/* round body/head */}
        <circle cx="60" cy="66" r="40" fill="#fff" stroke="#E2E1E7" strokeWidth="1.5" />

        {/* visor + happy dot eyes */}
        <ellipse cx="58" cy="55" rx="30" ry="19" fill={VISOR} />
        <g className={styles.eyes} fill={EYE}>
          <circle cx="41" cy="57" r="2.4" />
          <circle cx="45.5" cy="52.5" r="2.4" />
          <circle cx="50" cy="57" r="2.4" />
          <circle cx="64" cy="57" r="2.4" />
          <circle cx="68.5" cy="52.5" r="2.4" />
          <circle cx="73" cy="57" r="2.4" />
        </g>

        {/* medical cross + name badge */}
        <rect x="38.5" y="78" width="7" height="18" rx="1" fill={CROSS} />
        <rect x="33" y="83.5" width="18" height="7" rx="1" fill={CROSS} />
        <rect
          x="62"
          y="79"
          width="21"
          height="12"
          rx="2"
          fill="#F3F3F5"
          stroke="#A3A3AD"
          strokeWidth="1"
        />
        <path d="M65.5 86 q2 -4 4 0 t4 0 t4 0 t3 -1" stroke="#33333d" strokeWidth="1" fill="none" />

        {/* left arm holding the stethoscope */}
        <g stroke={VISOR} strokeWidth="2.4" strokeLinecap="round" fill="none">
          <path d="M22 68 C14 80 14 92 20 99" />
          <path d="M24 102 C40 114 66 115 84 99" />
          <path d="M84 99 L79 111" />
          <path d="M84 99 L90 110" />
        </g>
        <circle cx="21" cy="104" r="5" fill="#fff" stroke={VISOR} strokeWidth="2.4" />
        <circle cx="79" cy="113" r="2" fill={VISOR} />
        <circle cx="90.5" cy="112" r="2" fill={VISOR} />

        {/* right arm (waves) */}
        <g className={styles.arm}>
          <path
            d="M99 60 C108 68 109 80 103 89"
            stroke={VISOR}
            strokeWidth="2.4"
            strokeLinecap="round"
            fill="none"
          />
          <circle cx="102.5" cy="91" r="2.6" fill={VISOR} />
        </g>

        {props && (
          <>
            {/* a medical record it reads */}
            <g className={styles.record}>
              <rect
                x="80"
                y="82"
                width="26"
                height="32"
                rx="2"
                fill="#FFFAF1"
                stroke="#00453A"
                strokeWidth="1.4"
              />
              <rect x="80" y="82" width="26" height="6" rx="2" fill="#00856F" />
              <g stroke="#7a8f88" strokeWidth="1.3" strokeLinecap="round">
                <path d="M84 93 H101" />
                <path d="M84 98 H98" />
                <path d="M84 103 H101" />
                <path d="M84 108 H94" />
              </g>
            </g>
            {/* approval tick it stamps */}
            <g className={styles.check}>
              <circle cx="100" cy="28" r="10" fill="#00856F" />
              <path
                d="M95 28 L99 32 L106 24"
                stroke="#fff"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </g>
          </>
        )}
      </g>
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* Scripted answers                                                           */
/* -------------------------------------------------------------------------- */

type Message = { from: "bot" | "user" } & MedloReply;

const QUICK_REPLIES = [
  "Services",
  "Turnaround time",
  "Pricing",
  "Security",
  "Free sample",
  "Talk to a person",
];

const GREETING: Message[] = [
  { from: "bot", text: "HI THIS IS Medlo 👋" },
  {
    from: "bot",
    text: 'My name comes from "medical" + "hello." I can help you explore our services, turnaround, pricing and security — or get you a free sample.',
  },
];

/* -------------------------------------------------------------------------- */
/* Widget                                                                     */
/* -------------------------------------------------------------------------- */

export function MedloBot() {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [messages, setMessages] = useState<Message[]>(GREETING);
  const [draft, setDraft] = useState("");
  const [typing, setTyping] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const replyTimer = useRef<number | undefined>(undefined);

  // Closing (X, Esc, tapping Medlo, or following a link) wipes the chat, so the
  // next open starts fresh with the greeting. A reply still "typing" is cancelled.
  useEffect(() => {
    if (open) return;
    window.clearTimeout(replyTimer.current);
    setMessages(GREETING);
    setDraft("");
    setTyping(false);
  }, [open]);

  // Cycle through activities while the chat is closed.
  useEffect(() => {
    if (open) return;
    const id = window.setInterval(() => setStep((s) => (s + 1) % ACTIVITIES.length), ACTIVITY_MS);
    return () => window.clearInterval(id);
  }, [open]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, typing]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const activity = open ? ACTIVITIES[0] : ACTIVITIES[step];

  function ask(text: string) {
    const clean = text.trim();
    if (!clean || typing) return;
    setMessages((m) => [...m, { from: "user", text: clean }]);
    setDraft("");
    setTyping(true);
    replyTimer.current = window.setTimeout(() => {
      const reply = medloAnswer(clean);
      setMessages((m) => [...m, { from: "bot", ...reply }]);
      setTyping(false);
    }, 650);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    ask(draft);
  }

  return (
    <>
      {open && (
        <section
          role="dialog"
          aria-label="Chat with Medlo"
          className={`${styles.panel} fixed bottom-[150px] right-4 z-modal flex h-[min(540px,calc(100vh-180px))] w-[min(380px,calc(100vw-32px))] flex-col overflow-hidden rounded-2xl border border-mint bg-white shadow-modal sm:right-6`}
        >
          <header className="flex items-center gap-3 bg-pine px-4 py-3 text-white">
            <div className="h-11 w-10 shrink-0 rounded-full bg-mint/90 p-0.5">
              <MedloFigure props={false} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-[Georgia,serif] text-lg leading-tight">Medlo</p>
              <p className="flex items-center gap-1.5 text-xs text-mint">
                <span className="h-2 w-2 rounded-full bg-[#6ee7b7]" /> Smart Med Records guide
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close chat"
              className="rounded-full p-1.5 text-mint transition hover:bg-white/10 hover:text-white"
            >
              <X size={18} />
            </button>
          </header>

          <div
            ref={listRef}
            className="flex-1 space-y-3 overflow-y-auto bg-ivory px-4 py-4"
            aria-live="polite"
          >
            {messages.map((m, i) => (
              <div
                key={i}
                className={`flex ${m.from === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={
                    m.from === "user"
                      ? "max-w-[80%] rounded-2xl rounded-br-md bg-emerald px-3.5 py-2 text-sm text-white"
                      : "max-w-[85%] rounded-2xl rounded-bl-md border border-mint bg-white px-3.5 py-2 text-sm text-ink shadow-card"
                  }
                >
                  <p className={i === 0 ? "font-semibold text-pine" : undefined}>{m.text}</p>
                  {m.link && (
                    <Link
                      href={m.link.href}
                      onClick={() => setOpen(false)}
                      className="mt-2 inline-block rounded-full bg-pine px-3 py-1 text-xs font-semibold text-white transition hover:bg-emerald"
                    >
                      {m.link.label} →
                    </Link>
                  )}
                  {/* Follow-ups only on the latest answer, so old chips don't pile up. */}
                  {m.suggestions && i === messages.length - 1 && !typing && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {m.suggestions.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => ask(s)}
                          className="rounded-full border border-emerald/40 bg-mint/40 px-2.5 py-0.5 text-xs text-pine transition hover:bg-mint"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {typing && (
              <div className="flex justify-start">
                <div
                  className={`${styles.typing} rounded-2xl rounded-bl-md border border-mint bg-white px-3.5 py-2.5 text-emerald`}
                >
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            )}
          </div>

          {/* Topic chips roll continuously (two copies → seamless loop); hover/focus pauses. */}
          <div className={`${styles.marquee} border-t border-mint bg-white pt-3`}>
            <div className={styles.marqueeTrack}>
              {[0, 1].map((copy) =>
                QUICK_REPLIES.map((q) => (
                  <button
                    key={`${copy}-${q}`}
                    type="button"
                    onClick={() => ask(q)}
                    tabIndex={copy ? -1 : 0}
                    aria-hidden={copy ? true : undefined}
                    className="mr-2 shrink-0 rounded-full border border-emerald/40 bg-white px-3 py-1 text-xs font-medium text-pine transition hover:bg-mint"
                  >
                    {q}
                  </button>
                )),
              )}
            </div>
          </div>

          <form onSubmit={onSubmit} className="flex items-center gap-2 bg-white p-3">
            <input
              ref={inputRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Ask Medlo a question…"
              aria-label="Message Medlo"
              className="h-10 flex-1 rounded-full border border-mint bg-ivory px-4 text-sm outline-none transition focus:border-emerald"
            />
            <button
              type="submit"
              disabled={!draft.trim() || typing}
              aria-label="Send"
              className="grid h-10 w-10 place-items-center rounded-full bg-pine text-white transition hover:bg-emerald disabled:opacity-40"
            >
              <Send size={16} />
            </button>
          </form>
        </section>
      )}

      <div className="fixed bottom-3 right-3 z-fixed sm:bottom-4 sm:right-5">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label={open ? "Close chat with Medlo" : "Chat with Medlo"}
          aria-expanded={open}
          className="group block cursor-pointer rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald"
        >
          <div className={styles.stage} data-activity={activity.name} data-open={open}>
            {!open && (
              <span
                key={activity.name}
                className={`${styles.caption} rounded-full border border-mint bg-white px-3 py-1 text-xs font-semibold text-pine shadow-card`}
              >
                {activity.caption}
              </span>
            )}
            <MedloFigure />
          </div>
        </button>
      </div>
    </>
  );
}
