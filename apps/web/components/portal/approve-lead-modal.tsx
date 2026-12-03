"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, Copy, RefreshCw, Send } from "lucide-react";
import { ApiError, fetchOrganizationOptions } from "@/lib/api/client";
import { approveLead } from "@/lib/api/workflow";
import type { Lead } from "@/lib/types/deliverable";
import { generateTempPassword } from "@/lib/utils/temp-password";
import { ModalFrame } from "@/components/portal/modal";
import { Button } from "@/components/portal/button";
import { Input } from "@/components/portal/form-field";
import { Dropdown } from "@/components/ui/dropdown";

const NEW_FIRM = "__new__";

function CopyRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border-2 border-pine/20 bg-white px-4 py-2.5">
      <div className="min-w-0">
        <div className="text-xs uppercase tracking-wide text-ink/40">{label}</div>
        <div className={`break-all text-sm font-semibold text-ink ${mono ? "font-mono" : ""}`}>
          {value}
        </div>
      </div>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          navigator.clipboard?.writeText(value);
          setCopied(true);
        }}
      >
        {copied ? <Check size={14} /> : <Copy size={14} />} Copy
      </Button>
    </div>
  );
}

/**
 * Verifies a lead into a client login: pick their firm (or create it from the
 * lead), confirm name/email, and the account is created with a temporary
 * password that's shown once to share with them.
 */
export function ApproveLeadModal({
  lead,
  onClose,
  onDone,
}: {
  lead: Lead;
  onClose: () => void;
  onDone: () => void;
}) {
  const [name, setName] = useState(lead.name);
  const [email, setEmail] = useState(lead.email);
  const [orgId, setOrgId] = useState(NEW_FIRM);
  const [password, setPassword] = useState(generateTempPassword);
  const [error, setError] = useState("");

  const { data: orgs = [] } = useQuery({
    queryKey: ["organization-options"],
    queryFn: fetchOrganizationOptions,
  });
  // Pre-select an existing firm with the same name, so a second person from
  // a known firm joins it instead of creating a duplicate.
  useEffect(() => {
    const same = orgs.find((o) => o.name.trim().toLowerCase() === lead.firm.trim().toLowerCase());
    if (same) setOrgId(same.id);
  }, [orgs, lead.firm]);

  const approve = useMutation({
    mutationFn: () =>
      approveLead(lead.id, {
        name: name.trim(),
        email: email.trim(),
        password,
        organizationId: orgId === NEW_FIRM ? undefined : orgId,
      }),
    onSuccess: onDone,
    onError: (e: unknown) =>
      setError(e instanceof ApiError ? e.message : "Could not create the account."),
  });

  if (approve.data)
    return (
      <ModalFrame onClose={onClose} size="md">
        <h3 className="portal-section-title text-pine">Access approved</h3>
        <p className="mt-1 text-sm text-ink/60">
          {approve.data.user.email} can now sign in to the client portal as a member of{" "}
          <strong className="text-ink">{approve.data.organization.name}</strong>. Share these
          credentials with them — the password isn&rsquo;t shown again.
        </p>
        <div className="mt-5 space-y-2">
          <CopyRow label="Sign-in page" value={`${window.location.origin}/portal/login`} />
          <CopyRow label="Email" value={approve.data.user.email} />
          <CopyRow label="Temporary password" value={password} mono />
        </div>
        <p className="mt-3 flex items-start gap-2 text-xs text-ink/50">
          <Send size={13} className="mt-0.5 shrink-0" />A welcome email telling them their account
          is ready was sent to {approve.data.user.email}. It doesn&rsquo;t contain the password.
        </p>
        <div className="mt-5 flex justify-end">
          <Button onClick={onClose}>Done</Button>
        </div>
      </ModalFrame>
    );

  const valid = name.trim().length >= 2 && /\S+@\S+\.\S+/.test(email) && password.length >= 8;

  return (
    <ModalFrame onClose={onClose} size="md">
      <h3 className="portal-section-title text-pine">Approve &amp; create login</h3>
      <p className="mt-1 text-sm text-ink/60">
        Creates a client account for this person. Only approve after you&rsquo;ve verified them.
      </p>

      <div className="mt-5 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="portal-field-label">Full name</span>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="block">
            <span className="portal-field-label">Email (their sign-in)</span>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
        </div>
        <label className="block">
          <span className="portal-field-label">Organization</span>
          <Dropdown
            value={orgId}
            onChange={setOrgId}
            options={[
              { value: NEW_FIRM, label: `New firm: ${lead.firm}` },
              ...orgs.map((o) => ({ value: o.id, label: o.name })),
            ]}
          />
          <span className="mt-1 block text-xs text-ink/50">
            Pick an existing firm to add them as another seat on its cases.
          </span>
        </label>
        <label className="block">
          <span className="portal-field-label">Temporary password</span>
          <div className="flex gap-2">
            <Input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="font-mono"
            />
            <Button
              type="button"
              variant="secondary"
              className="h-10 shrink-0"
              onClick={() => setPassword(generateTempPassword())}
              title="Generate a new password"
            >
              <RefreshCw size={14} />
            </Button>
          </div>
        </label>
      </div>

      {error && <p className="mt-4 text-sm text-red-700">{error}</p>}

      <div className="mt-6 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button disabled={!valid || approve.isPending} onClick={() => approve.mutate()}>
          {approve.isPending ? "Creating…" : "Approve & create login"}
        </Button>
      </div>
    </ModalFrame>
  );
}
