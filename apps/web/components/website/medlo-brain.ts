/**
 * Medlo's "brain": a small, deterministic intent matcher — no AI, no network.
 *
 * How it understands a question:
 *  1. normalize → tokenize → drop filler words → light stemming → map synonyms
 *     and common misspellings to one canonical word ("costs", "fee", "pricng",
 *     "expensive" → "price").
 *  2. unknown words are snapped to the closest known word when the typo is
 *     small (1 edit, or 2 for words of 6+ letters; swapped letters count as one
 *     edit): "serives" → "service", "chronolgy" → "chronology".
 *  3. each intent is "trained" at load time from its example questions and
 *     keywords; words that are rare across intents (high IDF) count for more.
 *  4. the best-scoring intent answers — unless the question is mostly about
 *     things Medlo doesn't know, in which case it says sorry and points to
 *     the contact page.
 *
 * To teach Medlo something new, add an intent (or more `examples`/`keywords`)
 * below. Keep answers to facts the product really offers.
 */

import { services } from "@/lib/data/services";

const portalEnabled = process.env.NEXT_PUBLIC_PORTAL_ENABLED === "true";

export type MedloReply = {
  text: string;
  link?: { href: string; label: string };
  /** Follow-up questions shown as tappable chips under the answer. */
  suggestions?: string[];
};

type Intent = {
  id: string;
  /** Sample questions — the "training data". */
  examples: string[];
  /** Words that strongly signal this intent (weighted higher than examples). */
  keywords?: string[];
  /**
   * Score multiplier. Small talk < 1 so "hi, what does it cost?" answers the
   * price; topic intents (price, speed, security…) > 1 so they beat a bare
   * service name ("how much is a chronology?").
   */
  weight?: number;
  reply: MedloReply;
};

const CONTACT = { href: "/contact", label: "Contact us" };
const SERVICES_LINK = { href: "/#services", label: "See services" };

const describe = (name: string) => services.find(([n]) => n === name)?.[1] ?? "";

/* -------------------------------------------------------------------------- */
/* Knowledge base                                                             */
/* -------------------------------------------------------------------------- */

const INTENTS: Intent[] = [
  // ---- Small talk ---------------------------------------------------------
  {
    id: "greeting",
    weight: 0.5,
    keywords: ["hi"],
    examples: [
      "hi",
      "hello",
      "hey there",
      "hii",
      "helo",
      "good morning",
      "good afternoon",
      "good evening",
      "yo",
      "namaste",
      "greetings",
    ],
    reply: {
      text: "Hello! I'm Medlo. Ask me anything about Smart Med Records — services, turnaround, pricing, security or a free sample.",
      suggestions: ["What services do you offer?", "How fast is delivery?"],
    },
  },
  {
    id: "howareyou",
    weight: 0.6,
    keywords: ["fine", "doing", "going"],
    examples: [
      "how are you",
      "how are you doing",
      "how is it going",
      "whats up",
      "how do you do",
      "are you fine",
    ],
    reply: {
      text: "I'm great, thanks for asking — just finished reading a stack of records! How can I help you today?",
      suggestions: ["What services do you offer?", "How does it work?"],
    },
  },
  {
    id: "identity",
    weight: 0.8,
    keywords: ["medlo", "bot", "name"],
    examples: [
      "who are you",
      "who r u",
      "what is your name",
      "what does medlo mean",
      "why are you called medlo",
      "are you a bot",
      "are you a robot",
      "are you human",
      "are you real",
      "are you ai",
      "what can you do",
      "how can you help me",
      "what can i ask you",
    ],
    reply: {
      text: 'I\'m Medlo — "medical" + "hello." I\'m a friendly guide to the Smart Med Records website, not a person. I can explain our services, turnaround, pricing and security, and connect you with our team.',
      suggestions: ["What services do you offer?", "Talk to a person"],
    },
  },
  {
    id: "thanks",
    weight: 0.6,
    keywords: ["thanks"],
    examples: [
      "thanks",
      "thank you",
      "thank you so much",
      "thanks a lot",
      "great",
      "awesome",
      "perfect",
      "cool",
      "nice",
      "ok got it",
      "okay",
      "helpful",
      "that helps",
    ],
    reply: { text: "You're welcome! I'll be right here in the corner if you need anything else." },
  },
  {
    id: "bye",
    weight: 0.6,
    keywords: ["bye"],
    examples: ["bye", "goodbye", "see you", "see ya", "that's all", "nothing else", "good night"],
    reply: { text: "Goodbye! Whenever you're ready, our team is one message away.", link: CONTACT },
  },

  // ---- Company ------------------------------------------------------------
  {
    id: "about",
    keywords: ["company", "about", "smartmed", "background", "founded", "mission", "business"],
    examples: [
      "who are you as a company",
      "tell me about smart med records",
      "what is smart med records",
      "what does your company do",
      "who is behind smart med",
      "what do you do",
      "what is this website",
      "what is this site about",
      "what kind of company is this",
      "about your business",
    ],
    reply: {
      text: "Smart Med Records is a medico-legal record review partner. We turn large medical record sets into clear, source-linked deliverables — chronologies, summaries, demand support and more — checked by people at every step.",
      link: { href: "/about", label: "About us" },
      suggestions: ["Who do you work with?", "How does it work?"],
    },
  },
  {
    id: "audience",
    keywords: [
      "attorney",
      "firm",
      "insurer",
      "paralegal",
      "injury",
      "malpractice",
      "litigation",
      "workers",
      "compensation",
      "claim",
      "adjuster",
      "plaintiff",
      "defense",
      "industry",
      "customer",
    ],
    examples: [
      "who do you work with",
      "who are your clients",
      "who are your customers",
      "do you work with law firms",
      "do you work with insurance companies",
      "is this for attorneys",
      "can a paralegal use this",
      "personal injury firm",
      "medical malpractice cases",
      "workers compensation claims",
      "do you do defense work",
      "plaintiff or defense",
      "which industries do you work in",
    ],
    reply: {
      text: "We work with law firms (personal injury, medical malpractice, workers' comp, plaintiff and defense), insurers and claims teams. A whole firm can share one account with team seats, so attorneys and paralegals see the same cases.",
      suggestions: ["What services do you offer?", "Can I get a free sample?"],
    },
  },

  // ---- Services -----------------------------------------------------------
  {
    id: "services",
    keywords: ["service", "offer", "provide", "deliverable", "product", "solution", "option"],
    examples: [
      "what services do you offer",
      "what all services you are doing",
      "what services are you providing",
      "what do you provide",
      "list your services",
      "list of services",
      "all services",
      "what can you help with",
      "what kind of work do you do",
      "what work do you do",
      "what products do you have",
      "which deliverables do you make",
      "what are your solutions",
      "what options do you have",
      "medical record review",
      "record review services",
    ],
    reply: {
      text: `We offer: ${services.map(([n]) => n).join(", ")}. Every deliverable is built from your records and checked by people before it reaches you.`,
      link: { href: "/#services", label: "Browse services" },
      suggestions: [
        "What is a medical chronology?",
        "What is a narrative summary?",
        "How much does it cost?",
      ],
    },
  },
  {
    id: "chronology",
    keywords: ["chronology", "timeline", "chronological", "events", "history"],
    examples: [
      "what is a medical chronology",
      "do you make medical chronologies",
      "timeline of medical treatment",
      "i need a chronology for my case",
      "chronological summary of records",
      "medical history timeline",
      "date wise list of treatment",
      "sequence of medical events",
    ],
    reply: {
      text: `Medical Chronology — ${describe("Medical Chronology")} Each entry cites the exact source page, so you can jump straight to the record.`,
      link: SERVICES_LINK,
      suggestions: ["How fast is delivery?", "Can I get a free sample?"],
    },
  },
  {
    id: "narrative",
    keywords: ["narrative", "summary", "summarize", "overview", "brief", "digest"],
    examples: [
      "what is a narrative summary",
      "can you summarize medical records",
      "plain english summary of records",
      "medical summary for my case",
      "short overview of the records",
      "record summary",
    ],
    reply: {
      text: `Narrative Summary — ${describe("Narrative Summary")}`,
      link: SERVICES_LINK,
      suggestions: ["What is a medical chronology?", "How fast is delivery?"],
    },
  },
  {
    id: "demand",
    keywords: ["demand", "settlement", "letter", "damages", "negotiation"],
    examples: [
      "do you write demand letters",
      "demand letter drafting",
      "help with a demand package",
      "settlement demand support",
      "letter to the insurance company",
      "damages summary",
    ],
    reply: {
      text: `Demand Letter Drafting — ${describe("Demand Letter Drafting")} Figures like damages and policy limits are always filled in by people, never guessed.`,
      link: SERVICES_LINK,
      suggestions: ["How much does it cost?", "Talk to a person"],
    },
  },
  {
    id: "deposition",
    keywords: ["deposition", "testimony", "transcript", "witness", "examination"],
    examples: [
      "deposition summary",
      "can you summarize a deposition",
      "deposition transcript review",
      "testimony summary",
      "witness transcript",
    ],
    reply: {
      text: `Deposition Summary — ${describe("Deposition Summary")}`,
      link: SERVICES_LINK,
      suggestions: ["What services do you offer?", "How fast is delivery?"],
    },
  },
  {
    id: "billing",
    keywords: ["bill", "billing", "charge", "coding", "ledger", "cpt", "overcharge", "itemized"],
    examples: [
      "medical billing analysis",
      "can you review medical bills",
      "check bills for errors",
      "billing summary of charges",
      "duplicate charges on bills",
      "hospital bill review",
      "medical expenses summary",
      "cpt code review",
    ],
    reply: {
      text: `Medical Billing Analysis — ${describe("Medical Billing Analysis")} You get an itemized summary of charges across every provider.`,
      link: SERVICES_LINK,
      suggestions: ["What services do you offer?", "How much does it cost?"],
    },
  },
  {
    id: "lifecare",
    keywords: ["lifecare", "future", "projection", "longterm"],
    examples: [
      "life care plan",
      "future medical costs",
      "future care needs",
      "cost projections for future treatment",
      "long term care needs",
    ],
    reply: {
      text: `Life Care Plan Support — ${describe("Life Care Plan Support")}`,
      link: SERVICES_LINK,
      suggestions: ["Expert medical opinion", "Talk to a person"],
    },
  },
  {
    id: "expert",
    keywords: ["expert", "doctor", "nurse", "md", "clinician", "opinion", "qualified", "certified"],
    examples: [
      "expert medical opinion",
      "do you have doctors",
      "physician review",
      "are records reviewed by a doctor",
      "nurse review",
      "who reviews the records",
      "board certified physicians",
      "medical expert witness",
      "are your reviewers qualified",
      "who does the work",
    ],
    reply: {
      text: `Expert Medical Opinion — ${describe("Expert Medical Opinion")} Our deliverables are reviewed by medical professionals (MDs and nurses), and clinical opinions are always written by people.`,
      link: SERVICES_LINK,
      suggestions: ["How do you check quality?", "Talk to a person"],
    },
  },
  {
    id: "retrieval",
    keywords: ["retrieval", "retrieve", "obtain", "request", "authorization", "missing", "collect"],
    examples: [
      "can you get records for me",
      "record retrieval",
      "request records from providers",
      "missing medical records",
      "hipaa authorization",
      "obtain records from hospital",
      "collect records from clinics",
      "i dont have the records yet",
    ],
    reply: {
      text: `Record Retrieval — ${describe("Record Retrieval")}`,
      link: SERVICES_LINK,
      suggestions: ["How do I send records?", "Talk to a person"],
    },
  },

  // ---- How it works -------------------------------------------------------
  {
    id: "process",
    keywords: [
      "upload",
      "process",
      "start",
      "step",
      "workflow",
      "order",
      "send",
      "submit",
      "begin",
      "procedure",
      "onboard",
    ],
    examples: [
      "how does it work",
      "how does this work",
      "how does that work",
      "what is the process",
      "how do i get started",
      "how do i send you records",
      "how do i upload records",
      "what happens after i upload",
      "steps to order",
      "how do i place an order",
      "how to begin",
      "onboarding process",
    ],
    reply: {
      text: "1) Upload your records securely. 2) We index and sort every page. 3) Our team prepares your deliverable. 4) A separate reviewer and a final auditor check it. 5) You receive the finished, source-linked file.",
      link: { href: "/#process", label: "How it works" },
      suggestions: ["What records can I send?", "How fast is delivery?"],
    },
  },
  {
    id: "recordtypes",
    keywords: [
      "scan",
      "scanned",
      "handwritten",
      "page",
      "volume",
      "size",
      "large",
      "type",
      "accept",
      "imaging",
      "xray",
      "mri",
    ],
    examples: [
      "what records can i send",
      "what types of records do you accept",
      "do you accept scanned records",
      "can you read handwritten notes",
      "how many pages can you handle",
      "we have thousands of pages",
      "large record sets",
      "do you handle imaging reports",
      "what documents do you need",
    ],
    reply: {
      text: "Send whatever you have: hospital and clinic records, physician and therapy notes, imaging reports, bills and deposition transcripts — including scanned PDFs. Large record sets of thousands of pages are routine; we index and sort every page first.",
      suggestions: ["How do I send records?", "How fast is delivery?"],
    },
  },
  {
    id: "quality",
    keywords: [
      "quality",
      "accurate",
      "accuracy",
      "audit",
      "qc",
      "revision",
      "error",
      "mistake",
      "trust",
      "verify",
      "check",
      "correct",
      "change",
      "edit",
      "reliable",
    ],
    examples: [
      "how do you check quality",
      "how accurate is it",
      "is the work reviewed",
      "quality control",
      "can i trust the results",
      "do you make mistakes",
      "can i request changes",
      "revisions",
      "what if something is wrong",
      "can you correct the report",
      "is it reliable",
    ],
    reply: {
      text: "Every order line passes three different people: a producer prepares it, a medical reviewer checks it, and an auditor does final QC. Every finding links to its source page, and if you need changes we issue a new revised version.",
      suggestions: ["Who reviews the records?", "How fast is delivery?"],
    },
  },
  {
    id: "turnaround",
    weight: 1.5,
    keywords: [
      "turnaround",
      "fast",
      "quick",
      "long",
      "time",
      "day",
      "hour",
      "deadline",
      "rush",
      "urgent",
      "soon",
      "deliver",
      "speed",
      "eta",
      "expedite",
      "wait",
    ],
    examples: [
      "how long does it take",
      "how fast is delivery",
      "what is the turnaround time",
      "when will i get it",
      "do you offer rush delivery",
      "i have a tight deadline",
      "how many days",
      "how quick",
      "how soon can i get it",
      "can you expedite",
      "how long do i have to wait",
    ],
    reply: {
      text: "Most deliverables are ready in 24–48 hours once we have your records. Very large record sets get a firm due date as soon as work starts. Tight deadline? Tell us and we'll do our best.",
      link: { href: "/#process", label: "See how it works" },
      suggestions: ["How much does it cost?", "Talk to a person"],
    },
  },
  {
    id: "formats",
    weight: 1.5,
    keywords: [
      "format",
      "word",
      "excel",
      "pdf",
      "file",
      "download",
      "hyperlink",
      "bookmark",
      "editable",
      "output",
    ],
    examples: [
      "what file formats do i get",
      "do you deliver in word",
      "can i get excel",
      "pdf with links",
      "what does the deliverable look like",
      "what format are files",
      "is the report editable",
      "how do i download the report",
    ],
    reply: {
      text: "Deliverables come as Word (DOCX), Excel (XLSX), PDF, and hyperlinked PDF — where every citation jumps straight to the source page.",
      suggestions: ["Can I get a free sample?", "How fast is delivery?"],
    },
  },

  // ---- Commercial ---------------------------------------------------------
  {
    id: "pricing",
    // "price" appears across many intents (so its IDF is low) — lift it more.
    weight: 1.8,
    keywords: [
      "price",
      "plan",
      "subscription",
      "quote",
      "budget",
      "package",
      "estimate",
      "discount",
      "tier",
    ],
    examples: [
      "how much does it cost",
      "what are your prices",
      "pricing plans",
      "is it expensive",
      "can i get a quote",
      "do you have subscriptions",
      "per page pricing",
      "monthly plan",
      "do you offer discounts",
      "what are your rates",
      "price list",
      "bulk pricing",
    ],
    reply: {
      text: "Pricing depends on the service and the size of the record set, with plans for occasional matters, busy firms and enterprise teams. Our pricing page has the details, or we can quote your specific case.",
      link: { href: "/pricing", label: "View pricing" },
      suggestions: ["Can I get a free sample?", "Talk to a person"],
    },
  },
  {
    id: "payments",
    weight: 1.2,
    keywords: ["invoice", "pay", "receipt", "card", "refund", "cancel", "transfer"],
    examples: [
      "how do i pay",
      "where is my invoice",
      "payment methods",
      "do you accept credit cards",
      "can i get a refund",
      "cancel my order",
      "billing question about my account",
      "bank transfer",
    ],
    reply: {
      text: "Invoices are available in your client portal once a case is delivered. For payment methods, refunds or cancellations, our team will sort it out with you directly.",
      link: CONTACT,
      suggestions: ["How much does it cost?", "How do I log in?"],
    },
  },
  {
    id: "sample",
    keywords: ["sample", "trial", "demo", "example", "free", "try", "test"],
    examples: [
      "can i get a free sample",
      "do you offer a free trial",
      "can i see an example",
      "show me a demo",
      "try before buying",
      "sample report",
      "test your service",
      "book a demo",
    ],
    reply: {
      text: "Absolutely! Tell us a little about your case and we'll send you a free sample deliverable.",
      link: { href: "/contact", label: "Get a free sample" },
      suggestions: ["What services do you offer?", "How much does it cost?"],
    },
  },
  {
    id: "team",
    keywords: ["seat", "colleague", "multiple", "share", "user", "staff", "collaborate"],
    examples: [
      "can my team use it",
      "multiple users",
      "team seats",
      "can my colleagues see the case",
      "share cases with my firm",
      "add another user",
      "collaborate with my staff",
    ],
    reply: {
      text: "Yes — your whole firm can work from one account. Team seats share the same cases, invoices and deliverables, and only your firm can see them.",
      suggestions: ["How do I log in?", "Is my data secure?"],
    },
  },
  {
    id: "integrations",
    keywords: [
      "api",
      "integration",
      "integrate",
      "whitelabel",
      "connect",
      "software",
      "system",
      "enterprise",
    ],
    examples: [
      "do you have an api",
      "integrate with our case management software",
      "white label option",
      "connect to our system",
      "enterprise features",
    ],
    reply: {
      text: "API and white-label options are part of our enterprise plans. Tell us what you use today and we'll walk you through it.",
      link: { href: "/pricing", label: "Enterprise plans" },
      suggestions: ["Talk to a person", "How much does it cost?"],
    },
  },

  // ---- Trust --------------------------------------------------------------
  {
    id: "security",
    weight: 1.5,
    keywords: [
      "secure",
      "security",
      "hipaa",
      "privacy",
      "private",
      "phi",
      "encrypt",
      "safe",
      "confidential",
      "protect",
      "access",
      "breach",
      "compliance",
      "gdpr",
      "nda",
      "storage",
    ],
    examples: [
      "is my data secure",
      "are you hipaa compliant",
      "how do you protect patient information",
      "is it confidential",
      "who can see my records",
      "is the data encrypted",
      "privacy policy",
      "where is data stored",
      "will you sign an nda",
      "do you sign a baa",
      "compliance",
    ],
    reply: {
      text: "Your records stay in HIPAA-aligned workflows: encrypted storage, role-based access (your firm only sees its own cases), and audit logs of who viewed or changed what. Need an NDA or BAA? Our team can help.",
      link: { href: "/features", label: "Security & features" },
      suggestions: ["Who reviews the records?", "Talk to a person"],
    },
  },
  {
    id: "portal",
    keywords: [
      "login",
      "signin",
      "signup",
      "portal",
      "account",
      "password",
      "register",
      "track",
      "status",
      "dashboard",
      "progress",
      "credential",
    ],
    examples: [
      "how do i log in",
      "client portal",
      "sign in to my account",
      "create an account",
      "sign up",
      "register",
      "forgot my password",
      "track my case",
      "check case status",
      "where is my case",
      "case progress",
      "i cant log in",
    ],
    reply: portalEnabled
      ? {
          text: "Clients sign in to the secure portal to upload records, track each case and download deliverables. Logins are created by our team — use Request access on the login page if you don't have one yet.",
          link: { href: "/portal/login", label: "Go to the portal" },
        }
      : {
          text: "Our secure client portal lets you upload records, track cases and download deliverables. Logins are set up by our team — get in touch and we'll create one for your firm.",
          link: { href: "/contact", label: "Request access" },
        },
  },

  // ---- People -------------------------------------------------------------
  {
    id: "contact",
    keywords: [
      "contact",
      "person",
      "someone",
      "call",
      "phone",
      "email",
      "reach",
      "support",
      "sales",
      "representative",
      "agent",
      "help",
      "callback",
      "message",
      "whatsapp",
    ],
    examples: [
      "talk to a person",
      "i want to speak to someone",
      "contact support",
      "how can i reach you",
      "what is your phone number",
      "what is your email",
      "customer service",
      "call me back",
      "speak to sales",
      "i need help",
      "connect me to an agent",
    ],
    reply: {
      text: "Of course — a real person from our team will get back to you. Send us a note here:",
      link: CONTACT,
    },
  },
  {
    id: "hours",
    keywords: ["open", "available", "weekend", "holiday", "timezone", "office", "hours"],
    examples: [
      "what are your business hours",
      "are you open on weekends",
      "are you available now",
      "what time zone are you in",
      "office hours",
      "do you work on holidays",
    ],
    reply: {
      text: "You can send us a message any time — our team replies as quickly as possible, and urgent deadlines get priority.",
      link: CONTACT,
      suggestions: ["How fast is delivery?", "Talk to a person"],
    },
  },
  {
    id: "location",
    keywords: ["located", "location", "address", "country", "city", "where", "based"],
    examples: [
      "where are you located",
      "what is your address",
      "which country are you in",
      "where is your office",
      "where are you based",
      "do you work outside the us",
    ],
    reply: {
      text: "We work with clients remotely through our secure portal. For our office details or work in your region, reach out and the team will confirm.",
      link: CONTACT,
    },
  },
  {
    id: "careers",
    keywords: [
      "job",
      "career",
      "hiring",
      "vacancy",
      "work",
      "apply",
      "recruit",
      "internship",
      "freelance",
    ],
    examples: [
      "are you hiring",
      "job openings",
      "can i work for you",
      "careers",
      "i want to apply",
      "do you hire nurses",
      "freelance reviewer jobs",
    ],
    reply: {
      text: "Thanks for your interest in joining us! Send us a note with your background and we'll pass it to the team.",
      link: CONTACT,
    },
  },

  // ---- Boundaries ---------------------------------------------------------
  {
    id: "advice",
    weight: 1.3,
    keywords: [
      "diagnose",
      "diagnosis",
      "symptom",
      "pain",
      "sick",
      "medicine",
      "treatment",
      "prescription",
      "dose",
      "lawsuit",
      "sue",
      "win",
      "legal",
      "advice",
      "worth",
    ],
    examples: [
      "can you diagnose me",
      "what medicine should i take",
      "i have pain what should i do",
      "should i sue",
      "will i win my case",
      "how much is my case worth",
      "give me legal advice",
      "give me medical advice",
    ],
    reply: {
      text: "I'm sorry, I can't give medical or legal advice. Please speak with your doctor or attorney — and if your firm needs records reviewed, our team is happy to help.",
      link: CONTACT,
      suggestions: ["What services do you offer?"],
    },
  },
];

/* -------------------------------------------------------------------------- */
/* Language normalization                                                     */
/* -------------------------------------------------------------------------- */

const STOP_WORDS = new Set(
  (
    "a an the and or but if of to in on at for from by with into over under " +
    "is am are was were be been being do does did have has had having " +
    "i me my we our us you your yours ur u r he she it its they them their this that these those " +
    "what wat wht which who whom whose when why how can could would should will shall may might must " +
    "there here just so very too also any some all each more most no not only own same than then " +
    "please pls plz tell know want need like get got let make give show kindly " +
    "im ive id dont doesnt cant wont isnt arent guys sir madam mam " +
    "really actually basically something anything thing stuff"
  ).split(" "),
);
// Short words that still carry meaning.
const KEEP = new Set([
  "hi",
  "hey",
  "yo",
  "bye",
  "md",
  "qc",
  "pdf",
  "api",
  "baa",
  "nda",
  "eta",
  "cpt",
  "mri",
  "rn",
  "lcp",
  "tat",
  "dr",
  "ai",
]);

/** Maps word variants and common misspellings (after stemming) to one concept. */
const SYNONYMS: Record<string, string> = {
  // services
  servic: "service",
  servis: "service",
  servise: "service",
  serive: "service",
  sevice: "service",
  srvice: "service",
  servcy: "service",
  servcie: "service",
  servie: "service",
  sevic: "service",
  servicy: "service",
  servce: "service",
  sirvice: "service",
  offering: "offer",
  provid: "provide",
  deliverabl: "deliverable",
  report: "deliverable",
  product: "product",
  // price
  cost: "price",
  pricing: "price",
  priced: "price",
  pric: "price",
  pricng: "price",
  prise: "price",
  fee: "price",
  rate: "price",
  expensive: "price",
  cheap: "price",
  afford: "price",
  affordable: "price",
  much: "price",
  dollar: "price",
  money: "price",
  charges: "charge",
  charg: "charge",
  quotation: "quote",
  estimat: "estimate",
  packag: "package",
  payment: "pay",
  paid: "pay",
  paying: "pay",
  invoic: "invoice",
  refunded: "refund",
  cancellation: "cancel",
  cancelled: "cancel",
  canceled: "cancel",
  credit: "card",
  debit: "card",
  // speed
  turn: "turnaround",
  tat: "turnaround",
  turnround: "turnaround",
  quickly: "quick",
  fastest: "fast",
  faster: "fast",
  asap: "urgent",
  urgently: "urgent",
  immediately: "urgent",
  delivery: "deliver",
  delivered: "deliver",
  week: "day",
  minute: "hour",
  expedit: "expedite",
  waiting: "wait",
  // records & services
  chrono: "chronology",
  chronologie: "chronology",
  chronolog: "chronology",
  cronology: "chronology",
  chronolgy: "chronology",
  timelin: "timeline",
  event: "events",
  summarise: "summarize",
  summariz: "summarize",
  summary: "summary",
  summarie: "summary",
  sumary: "summary",
  summery: "summary",
  depo: "deposition",
  deposit: "deposition",
  medical_bill: "bill",
  bills: "bill",
  expens: "bill",
  expense: "bill",
  billing: "billing",
  "life-care": "lifecare",
  lcp: "lifecare",
  longterm: "lifecare",
  doc: "doctor",
  physician: "doctor",
  dr: "doctor",
  nurs: "nurse",
  rn: "nurse",
  specialist: "expert",
  retriev: "retrieve",
  obtain: "obtain",
  gather: "collect",
  fetch: "retrieve",
  record: "record",
  file: "file",
  document: "file",
  doc_: "file",
  scan: "scan",
  scann: "scan",
  xrays: "xray",
  "x-ray": "xray",
  // security
  hippa: "hipaa",
  hipa: "hipaa",
  encrypted: "encrypt",
  encryption: "encrypt",
  secur: "secure",
  safety: "safe",
  confidentiality: "confidential",
  protected: "protect",
  protection: "protect",
  compliant: "compliance",
  complianc: "compliance",
  stor: "storage",
  stored: "storage",
  // portal
  log: "login",
  logon: "login",
  signon: "login",
  sign: "signin",
  username: "account",
  passwd: "password",
  pwd: "password",
  tracking: "track",
  progres: "progress",
  // contact
  speak: "talk",
  chat: "talk",
  mail: "email",
  telephone: "phone",
  number: "phone",
  mobile: "phone",
  human: "person",
  people: "person",
  somebody: "person",
  rep: "representative",
  // sample
  freebie: "free",
  demonstration: "demo",
  testing: "test",
  // company
  smart: "smartmed",
  med: "smartmed",
  // audience
  lawyer: "attorney",
  advocate: "attorney",
  counsel: "attorney",
  law: "firm",
  insurance: "insurer",
  claims: "claim",
  worker: "workers",
  comp: "compensation",
  // formats
  docx: "word",
  xls: "excel",
  xlsx: "excel",
  spreadsheet: "excel",
  link: "hyperlink",
  hyperlinked: "hyperlink",
  bookmarked: "bookmark",
  // team
  seats: "seat",
  colleagu: "colleague",
  users: "user",
  sharing: "share",
  team: "seat",
  // integrations
  integrat: "integration",
  "white-label": "whitelabel",
  connector: "connect",
  // hours / location / careers
  opening: "open",
  availabl: "available",
  weekends: "weekend",
  saturday: "weekend",
  sunday: "weekend",
  locat: "location",
  headquarter: "location",
  jobs: "job",
  careers: "career",
  hire: "hiring",
  // small talk
  hello: "hi",
  hey: "hi",
  hii: "hi",
  helo: "hi",
  hiya: "hi",
  howdy: "hi",
  greeting: "hi",
  namaste: "hi",
  morning: "hi",
  afternoon: "hi",
  evening: "hi",
  thank: "thanks",
  thx: "thanks",
  ty: "thanks",
  appreciate: "thanks",
  tq: "thanks",
  goodbye: "bye",
  cya: "bye",
  robot: "bot",
  ai: "bot",
  chatbot: "bot",
  assistant: "bot",
  // advice
  diagnos: "diagnose",
  symptoms: "symptom",
  medication: "medicine",
  tablet: "medicine",
  suing: "sue",
  lawsuit: "lawsuit",
};

function stem(word: string): string {
  if (word.length <= 3 || KEEP.has(word)) return word;
  if (word.endsWith("ies") && word.length > 4) return word.slice(0, -3) + "y";
  if (word.endsWith("ing") && word.length > 5) return word.slice(0, -3);
  if (word.endsWith("ed") && word.length > 4) return word.slice(0, -2);
  if (word.endsWith("es") && word.length > 4 && /(ch|sh|x|ss)es$/.test(word))
    return word.slice(0, -2);
  if (word.endsWith("s") && !word.endsWith("ss") && word.length > 3) return word.slice(0, -1);
  return word;
}

function canonical(word: string): string {
  const direct = SYNONYMS[word];
  if (direct) return direct;
  const s = stem(word);
  return SYNONYMS[s] ?? s;
}

function tokenize(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/\bsign[\s-]?in\b/g, "signin")
    .replace(/\bsign[\s-]?up\b/g, "signup")
    .replace(/\blog[\s-]?in\b/g, "login")
    .replace(/\blife[\s-]?care\b/g, "lifecare")
    .replace(/\blong[\s-]?term\b/g, "longterm")
    .replace(/\bsmart[\s-]?med\b/g, "smartmed")
    .replace(/\bwhite[\s-]?label\b/g, "whitelabel")
    .replace(/\bx[\s-]?ray/g, "xray")
    .replace(/\bcall[\s-]?back\b/g, "callback")
    .split(/[^a-z0-9]+/)
    // Bare numbers ("5000 pages") carry no topic of their own.
    .filter((w) => w && !/^\d+$/.test(w));
  return words.filter((w) => KEEP.has(w) || !STOP_WORDS.has(w)).map(canonical);
}

/**
 * Optimal-string-alignment distance (Levenshtein + adjacent swaps count as one
 * edit), with an early exit once it exceeds `max`.
 */
function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows: number[][] = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(rows[i - 1][j] + 1, cur[j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d = Math.min(d, rows[i - 2][j - 2] + 1);
      cur[j] = d;
      rowMin = Math.min(rowMin, d);
    }
    if (rowMin > max) return max + 1;
    rows.push(cur);
  }
  return rows[a.length][b.length];
}

/* -------------------------------------------------------------------------- */
/* Training                                                                   */
/* -------------------------------------------------------------------------- */

type TrainedIntent = { intent: Intent; weights: Map<string, number> };

/** Filler that doesn't change a phrase's meaning ("what do you guys do"). */
const FILLER = new Set([
  "guys",
  "all",
  "exactly",
  "actually",
  "please",
  "pls",
  "kindly",
  "really",
  "so",
]);

/** Phrase form used for exact example matches ("who are you" is all stop words). */
const phrase = (text: string) =>
  text
    .toLowerCase()
    .replace(/[’']/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !FILLER.has(w))
    .join(" ");

const exactPhrases = new Map<string, Intent>();
for (const intent of INTENTS)
  for (const ex of intent.examples)
    if (!exactPhrases.has(phrase(ex))) exactPhrases.set(phrase(ex), intent);

const KEYWORD_WEIGHT = 1.5;
const EXAMPLE_WEIGHT = 1;

const trained: TrainedIntent[] = INTENTS.map((intent) => {
  const weights = new Map<string, number>();
  for (const ex of intent.examples)
    for (const t of tokenize(ex)) weights.set(t, Math.max(weights.get(t) ?? 0, EXAMPLE_WEIGHT));
  for (const kw of intent.keywords ?? [])
    for (const t of tokenize(kw)) weights.set(t, KEYWORD_WEIGHT);
  return { intent, weights };
});

const vocabulary = new Map<string, number>(); // token → number of intents using it
for (const { weights } of trained)
  for (const t of weights.keys()) vocabulary.set(t, (vocabulary.get(t) ?? 0) + 1);

const idf = (token: string) => Math.log(1 + trained.length / (vocabulary.get(token) ?? 1));

/** Snap an unknown word to the closest known one, if the typo is small. */
function resolve(token: string): { token: string; known: boolean; fuzzy: boolean } {
  if (vocabulary.has(token)) return { token, known: true, fuzzy: false };
  // Short words are too easy to mis-snap ("play" → "plan"), so they must match exactly.
  const max = token.length >= 6 ? 2 : token.length >= 5 ? 1 : 0;
  if (max === 0) return { token, known: false, fuzzy: false };
  let best: string | null = null;
  let bestDist = max + 1;
  for (const v of vocabulary.keys()) {
    // Never stretch a short known word over a long typo (or vice versa).
    if (v.length < 4) continue;
    const d = editDistance(token, v, max);
    if (d < bestDist) {
      bestDist = d;
      best = v;
    }
  }
  return best ? { token: best, known: true, fuzzy: true } : { token, known: false, fuzzy: false };
}

/* -------------------------------------------------------------------------- */
/* Answering                                                                  */
/* -------------------------------------------------------------------------- */

const FALLBACK: MedloReply = {
  text: "I'm sorry, I can only help with questions about Smart Med Records and our services. For anything else, please contact our team and a real person will help you.",
  link: CONTACT,
  suggestions: ["What services do you offer?", "How much does it cost?", "Is my data secure?"],
};

const PHI_WARNING: MedloReply = {
  text: "Please don't share patient details (names, dates of birth, SSNs or record numbers) in this chat — it isn't the secure portal. Our team will set up a secure way to send records.",
  link: CONTACT,
};

const PHI_PATTERN =
  /\b\d{3}-\d{2}-\d{4}\b|\b(dob|date of birth|ssn|social security|mrn|medical record number)\b|\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/i;

/** Minimum score, and minimum share of the question Medlo must recognise. */
const MIN_SCORE = 1.1;
const MIN_COVERAGE = 0.45;
/** Unknown words weigh as much as a fairly specific known word. */
const UNKNOWN_WEIGHT = 2;
/** Typo-corrected words count a bit less than exact ones. */
const FUZZY_FACTOR = 0.8;

export function medloAnswer(input: string): MedloReply {
  return medloMatch(input).reply;
}

/** Which intent answered (`fallback` / `phi` when none) — handy for tests. */
export function medloMatch(input: string): { id: string; reply: MedloReply } {
  if (PHI_PATTERN.test(input)) return { id: "phi", reply: PHI_WARNING };

  const exact = exactPhrases.get(phrase(input));
  if (exact) return { id: exact.id, reply: exact.reply };

  const tokens = [...new Set(tokenize(input))];
  if (tokens.length === 0) return { id: "fallback", reply: FALLBACK };

  const resolved = tokens.map(resolve);
  const knownMass = resolved
    .filter((r) => r.known)
    .reduce((sum, r) => sum + idf(r.token) * (r.fuzzy ? FUZZY_FACTOR : 1), 0);
  const unknownMass = resolved.filter((r) => !r.known).length * UNKNOWN_WEIGHT;
  const coverage = knownMass / (knownMass + unknownMass);

  let best: { score: number; intent: Intent } | null = null;
  for (const { intent, weights } of trained) {
    let score = 0;
    let keywordHits = 0;
    let exampleHits = 0;
    for (const r of resolved) {
      const w = r.known ? weights.get(r.token) : undefined;
      if (!w) continue;
      score += w * idf(r.token) * (r.fuzzy ? FUZZY_FACTOR : 1);
      if (w >= KEYWORD_WEIGHT) keywordHits++;
      else exampleHits++;
    }
    score *= intent.weight ?? 1;
    // One incidental word from an example ("write" → demand letters) isn't enough.
    if (keywordHits === 0 && exampleHits < 2) continue;
    if (!best || score > best.score) best = { score, intent };
  }

  if (!best || best.score < MIN_SCORE || coverage < MIN_COVERAGE)
    return { id: "fallback", reply: FALLBACK };
  return { id: best.intent.id, reply: best.intent.reply };
}
