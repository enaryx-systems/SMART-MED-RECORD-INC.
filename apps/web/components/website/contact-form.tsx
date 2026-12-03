"use client";

import { useState } from "react";
import { Dropdown } from "@/components/ui/dropdown";

// Website "Request a demo" form → creates a Lead in the portal (SOP step 1).
// Self-contained on purpose: the marketing site never imports portal code
// (CLAUDE.md), and it must degrade gracefully while the API has no host.

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api";
const FIELD =
  "mt-2 w-full rounded-xl border-2 border-pine/25 bg-ivory p-3.5 font-normal outline-none focus:border-emerald focus:shadow-[0_0_0_3px_rgba(0,133,111,0.09)]";
const PRACTICE_AREAS = [
  "Personal injury",
  "Workers' comp",
  "Med-mal",
  "Nursing home",
  "Mass tort",
  "Other",
];
const VOLUMES = ["1-5", "6-20", "21-50", "50+"];

export function ContactForm() {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");
  const [practiceArea, setPracticeArea] = useState("");
  const [caseVolume, setCaseVolume] = useState("");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    if (data.consent !== "on") {
      setError("Please confirm we may contact you.");
      return;
    }
    delete data.consent;
    for (const k of Object.keys(data)) if (!data[k]) delete data[k];
    setState("sending");
    setError("");
    try {
      const res = await fetch(`${API_URL}/leads`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        const msg = Array.isArray(body?.message) ? body.message[0] : body?.message;
        throw new Error(msg ?? "Request failed");
      }
      setState("sent");
    } catch (err) {
      setState("error");
      setError(
        err instanceof TypeError
          ? "We couldn't reach our servers. Please email us directly and we'll respond the same day."
          : (err as Error).message,
      );
    }
  }

  if (state === "sent") {
    return (
      <div className="relative overflow-hidden rounded-3xl border-2 border-emerald/25 bg-cream/90 p-8 shadow-[0_28px_65px_rgba(0,69,58,0.17)]">
        <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald via-gold to-emerald" />
        <h2 className="font-sans text-2xl font-extrabold text-pine">Thank you</h2>
        <p className="mt-3 text-sm text-slate-600">
          Your request is with our case coordinators. We&rsquo;ll contact you shortly to arrange
          your free sample.
        </p>
      </div>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      className="relative overflow-hidden rounded-3xl border-2 border-emerald/25 bg-cream/90 p-8 shadow-[0_28px_65px_rgba(0,69,58,0.17)] backdrop-blur"
    >
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald via-gold to-emerald" />
      <h2 className="font-sans text-2xl font-extrabold text-pine">Request a free sample</h2>
      <p className="mt-2 text-sm text-slate-500">
        Share your workflow needs and our team will follow up securely.
      </p>
      {/* Honeypot: hidden from people, filled by bots. */}
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        className="hidden"
        aria-hidden="true"
      />
      <div className="mt-7 grid gap-5 sm:grid-cols-2">
        <label className="text-sm font-semibold text-pine">
          Full name*
          <input name="name" required minLength={2} className={FIELD} placeholder="Jane Smith" />
        </label>
        <label className="text-sm font-semibold text-pine">
          Work email*
          <input name="email" type="email" required className={FIELD} placeholder="jane@firm.com" />
        </label>
        <label className="text-sm font-semibold text-pine">
          Firm / organization*
          <input name="firm" required minLength={2} className={FIELD} />
        </label>
        <label className="text-sm font-semibold text-pine">
          Phone
          <input name="phone" className={FIELD} />
        </label>
        <label className="text-sm font-semibold text-pine">
          Practice area
          <Dropdown
            name="practiceArea"
            value={practiceArea}
            onChange={setPracticeArea}
            placeholder="Select…"
            options={PRACTICE_AREAS.map((v) => ({ value: v, label: v }))}
            className="mt-2"
            triggerClassName="!h-auto !rounded-xl !border-2 !border-pine/25 !bg-ivory !p-3.5 !text-base !font-normal"
          />
        </label>
        <label className="text-sm font-semibold text-pine">
          Monthly case volume
          <Dropdown
            name="caseVolume"
            value={caseVolume}
            onChange={setCaseVolume}
            placeholder="Select…"
            options={VOLUMES.map((v) => ({ value: v, label: v }))}
            className="mt-2"
            triggerClassName="!h-auto !rounded-xl !border-2 !border-pine/25 !bg-ivory !p-3.5 !text-base !font-normal"
          />
        </label>
      </div>
      <label className="mt-5 block text-sm font-semibold text-pine">
        How can we help?
        <textarea
          name="message"
          rows={5}
          maxLength={4000}
          className={`${FIELD} resize-none`}
          placeholder="Services, average page volume, and turnaround needs… (please don't include patient details)"
        />
      </label>
      <label className="mt-4 flex items-start gap-2 text-xs text-slate-600">
        <input type="checkbox" name="consent" className="mt-0.5 h-4 w-4 accent-emerald" />I agree to
        be contacted about Smart Med Records services.
      </label>
      {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
      <button
        type="submit"
        disabled={state === "sending"}
        className="mt-5 rounded-xl bg-pine px-6 py-4 font-bold text-white shadow-lg shadow-pine/20 transition-colors hover:bg-emerald disabled:opacity-60"
      >
        {state === "sending" ? "Sending…" : "Request my free sample"}
      </button>
    </form>
  );
}
