"use client";

import { useQuery } from "@tanstack/react-query";
import { Mail } from "lucide-react";
import { fetchCaseEmails } from "@/lib/api/workflow";

/** Every email sent on the case (SOP: logged on the case; bodies not stored). */
export function CaseEmailLog({ caseId }: { caseId: string }) {
  const { data = [] } = useQuery({
    queryKey: ["case-emails", caseId],
    queryFn: () => fetchCaseEmails(caseId),
  });
  return (
    <div className="portal-card portal-card-pad">
      <h3 className="portal-section-title mb-3 text-pine">Emails</h3>
      {data.length === 0 ? (
        <p className="text-sm text-ink/50">No emails sent on this case yet.</p>
      ) : (
        <ul className="divide-y divide-mint">
          {data.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
              <Mail size={14} />
              <span className="font-semibold text-ink">{e.subject}</span>
              <span className="text-xs text-ink/50">to {e.to}</span>
              <span className="ml-auto text-xs text-ink/50">
                {new Date(e.createdAt).toLocaleString()} ·{" "}
                <span className={e.status === "SENT" ? "text-emerald" : "text-gold"}>
                  {e.status === "SENT" ? "sent" : "logged (email not configured)"}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
