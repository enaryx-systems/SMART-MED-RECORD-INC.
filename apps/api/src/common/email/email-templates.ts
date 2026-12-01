// Default email templates (Build Spec §11, SOP templates A–E). Admins can
// override subject/body per key (EmailTemplate table). Merge fields are
// written [Like This]. Per §14 the defaults carry the case reference only —
// no patient names or clinical content — and link to the portal instead of
// attaching files.

export interface EmailTemplateDef {
  key: string;
  label: string;
  subject: string;
  body: string;
}

export const MERGE_FIELDS = [
  "Client Name",
  "Firm Name",
  "Case Reference",
  "Portal Link",
  "Estimate Summary",
  "Staff Name",
  "Services",
  "EDD",
  "Invoice Number",
  "Amount Due",
  "Delivery Date",
  "Deliverable Names",
  "Missing Records Count",
  "Reason",
] as const;

export const DEFAULT_EMAIL_TEMPLATES: EmailTemplateDef[] = [
  {
    key: "RECORDS_RECEIVED",
    label: "A. Medical records received",
    subject: "Medical Records Received – [Case Reference]",
    body: `Dear [Client Name],

We confirm that the medical records submitted through the portal have been received successfully. Our team will review the submission and proceed with the next required step. If any additional information or records are required, we will contact you.

Thank you.`,
  },
  {
    key: "APPROVAL_REQUEST",
    label: "B. Approval required to proceed",
    subject: "Approval Required to Proceed – [Case Reference]",
    body: `Dear [Client Name],

We have completed the initial intake of the submitted records. Please confirm your approval for us to proceed with the medical records review as discussed.

[Estimate Summary]

Approve in the portal: [Portal Link]

Once approval is received, the case will be assigned for processing.

Thank you.`,
  },
  {
    key: "ASSIGNMENT",
    label: "C. Case assignment acknowledgement (staff)",
    subject: "Case Assignment Acknowledgement – [Case Reference]",
    body: `Dear [Staff Name],

The above case has been assigned to you for processing ([Services]). Please acknowledge receipt and advise immediately if there are any missing records, clarification requirements or other issues that may affect completion.

Expected delivery date: [EDD]

Acknowledge in the portal: [Portal Link]`,
  },
  {
    key: "DELIVERY",
    label: "D. Completed medical records review (Delivery Mail)",
    subject: "Completed Medical Records Review – [Case Reference]",
    body: `Dear [Client Name],

Please find the completed [Deliverable Names] for case [Case Reference] in the portal. The case has undergone the required review and final quality check prior to delivery.

Missing medical records: [Missing Records Count] item(s) are listed on the case's Missing Records tab. Please retrieve us the missing medical records, upon which we will revise the medical chronology.

Merged Medical Records: For ease of reference, we have merged all the medical records together in the order of receipt and have captured the PDF page number as reference in the chronology. Kindly refer to the page numbers of the merged medical records at the left lower corner when referring to details in the chronology.

Hyperlinked Medical Records: Place the hand symbol on the page reference and click the page number to refer the corresponding source document. Use Adobe Reader/Adobe Acrobat to navigate the page view. Keyboard shortcuts for going back and forward: Alt+ Left Arrow or Alt+ Right Arrow, respectively.

Open deliverables in the portal: [Portal Link]

We will be happy to make any modifications if needed. Please feel free to reach us if you need any further assistance with the files and kindly acknowledge the receipt of the files. Thanks!`,
  },
  {
    key: "FOLLOW_UP",
    label: "E. One-week follow-up",
    subject: "Follow-Up – [Case Reference]",
    body: `Dear [Client Name],

We are following up regarding the medical records review delivered on [Delivery Date]. We would appreciate your feedback and confirmation that the deliverable was received and meets your requirements.

Please also let us know if you require any clarification regarding the invoice/payment for this case. ([Invoice Number], [Amount Due])

Leave feedback in the portal: [Portal Link]

Thank you.`,
  },
  {
    key: "ON_HOLD",
    label: "Case on hold",
    subject: "Case On Hold – [Case Reference]",
    body: `Dear [Client Name],

Case [Case Reference] has been placed on hold.

Reason: [Reason]

Details and next steps are in the portal: [Portal Link]`,
  },
  {
    key: "MISSING_RECORDS",
    label: "Missing records request",
    subject: "Missing Medical Records – [Case Reference]",
    body: `Dear [Client Name],

While reviewing case [Case Reference] we identified [Missing Records Count] missing record item(s). The list, with what is needed from each provider, is on the case's Missing Records tab, where you can upload each item directly.

[Portal Link]

Thank you.`,
  },
  {
    key: "REVISION_RECEIVED",
    label: "Revision received",
    subject: "Revision Request Received – [Case Reference]",
    body: `Dear [Client Name],

We have received your revision request for [Deliverable Names] on case [Case Reference]. We will notify you when the revised version is ready.

[Portal Link]`,
  },
  {
    key: "REVISION_COMPLETED",
    label: "Revision completed",
    subject: "Revision Completed – [Case Reference]",
    body: `Dear [Client Name],

The revised [Deliverable Names] for case [Case Reference] is now available in the portal.

[Portal Link]

Thank you.`,
  },
  {
    key: "PAYMENT_REMINDER",
    label: "Payment reminder",
    subject: "Payment Reminder – [Invoice Number]",
    body: `Dear [Client Name],

This is a friendly reminder that invoice [Invoice Number] for case [Case Reference] ([Amount Due]) is past due.

You can view the invoice in the portal: [Portal Link]

Thank you.`,
  },
  {
    key: "LEAD_RECEIVED",
    label: "New website lead (internal)",
    subject: "New demo request – [Firm Name]",
    body: `A new demo request was submitted through the website by [Client Name] at [Firm Name].

Review it in the portal: [Portal Link]`,
  },
];

export const TEMPLATE_BY_KEY = Object.fromEntries(
  DEFAULT_EMAIL_TEMPLATES.map((t) => [t.key, t]),
) as Record<string, EmailTemplateDef>;

export type MergeValues = Partial<Record<(typeof MERGE_FIELDS)[number], string>>;

/** Replaces [Field] tokens; unknown tokens are left as written. */
export function renderTemplate(text: string, values: MergeValues): string {
  return text.replace(/\[([A-Za-z ]+)\]/g, (match, field: string) => {
    const value = values[field as keyof MergeValues];
    return value === undefined ? match : value;
  });
}
