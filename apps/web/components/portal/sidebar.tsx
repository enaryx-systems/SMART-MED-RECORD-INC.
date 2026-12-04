"use client";

import Image from "next/image";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Banknote,
  BarChart3,
  Building2,
  ChevronDown,
  ClipboardCheck,
  PenLine,
  Settings,
  Table2,
  FilePlus2,
  FileText,
  FolderOpen,
  LayoutDashboard,
  LifeBuoy,
  ListChecks,
  Receipt,
  Users,
  X,
} from "lucide-react";
import { useAppDispatch, useAppSelector } from "@/redux/hooks";
import { setMobileNavOpen, setSidebarOpen } from "@/redux/uiSlice";
import type { Role } from "@/lib/types/portal";
import { caseGroupHref } from "@/components/portal/case-groups";

interface Leaf {
  label: string;
  href: string;
  external?: boolean;
  noActive?: boolean;
}

interface NavItem {
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  href?: string;
  children?: Leaf[];
}

const CLIENT_NAV: NavItem[] = [
  { label: "Dashboard", icon: LayoutDashboard, href: "/portal/dashboard" },
  {
    label: "Add Records",
    icon: FilePlus2,
    children: [
      { label: "New Records", href: "/portal/records/new" },
      { label: "Additional Records", href: "/portal/cases", noActive: true },
    ],
  },
  {
    label: "Cases",
    icon: FolderOpen,
    children: [
      { label: "All Cases", href: caseGroupHref() },
      { label: "In Progress", href: caseGroupHref("progress") },
      { label: "On Hold", href: caseGroupHref("hold") },
      { label: "Delivered", href: caseGroupHref("delivered") },
      { label: "Canceled", href: caseGroupHref("canceled") },
    ],
  },
  { label: "Billing", icon: Receipt, href: "/portal/billing" },
  { label: "Support", icon: LifeBuoy, href: "/portal/support" },
  {
    label: "Our Sample",
    icon: FileText,
    children: [{ label: "Sample SOP", href: "/Medical_Records_Review_SOP.pdf", external: true }],
  },
];

const ADMIN_NAV: NavItem[] = [
  { label: "Dashboard", icon: LayoutDashboard, href: "/portal/admin/dashboard" },
  {
    label: "Operations",
    icon: Table2,
    children: [
      { label: "Case Tracker", href: "/portal/admin/tracker" },
      { label: "Case Queue", href: "/portal/admin/cases" },
      { label: "Leads", href: "/portal/admin/leads" },
    ],
  },
  {
    label: "Production",
    icon: PenLine,
    children: [
      { label: "Production Queue", href: "/portal/work" },
      { label: "MD Review Queue", href: "/portal/reviewer/queue" },
      { label: "Final Audit Queue", href: "/portal/audit" },
    ],
  },
  { label: "Organizations", icon: Building2, href: "/portal/admin/organizations" },
  { label: "Users", icon: Users, href: "/portal/admin/users" },
  { label: "Billing", icon: Receipt, href: "/portal/admin/billing" },
  { label: "Reports", icon: BarChart3, href: "/portal/admin/reports" },
  {
    label: "Admin",
    icon: Settings,
    children: [
      { label: "Rates & SLA", href: "/portal/admin/settings" },
      { label: "Email Templates", href: "/portal/admin/emails" },
      { label: "Audit Log", href: "/portal/admin/audit" },
    ],
  },
  { label: "Support", icon: LifeBuoy, href: "/portal/support" },
];

const PRODUCER_NAV: NavItem[] = [
  { label: "My Queue", icon: PenLine, href: "/portal/work" },
  { label: "Support", icon: LifeBuoy, href: "/portal/support" },
];

const AUDITOR_NAV: NavItem[] = [
  { label: "Final Audit Queue", icon: ClipboardCheck, href: "/portal/audit" },
  { label: "Support", icon: LifeBuoy, href: "/portal/support" },
];

const REVIEWER_NAV: NavItem[] = [
  { label: "Dashboard", icon: LayoutDashboard, href: "/portal/reviewer/dashboard" },
  { label: "MD Review Queue", icon: ListChecks, href: "/portal/reviewer/queue" },
  { label: "My Cases", icon: FolderOpen, href: "/portal/reviewer/cases" },
  { label: "Support", icon: LifeBuoy, href: "/portal/support" },
];

const BILLING_NAV: NavItem[] = [
  { label: "Dashboard", icon: LayoutDashboard, href: "/portal/finance/dashboard" },
  { label: "Invoices", icon: Banknote, href: "/portal/finance/invoices" },
  { label: "Support", icon: LifeBuoy, href: "/portal/support" },
];

function navFor(role: Role): NavItem[] {
  switch (role) {
    case "ADMIN":
      return ADMIN_NAV;
    case "PRODUCER":
      return PRODUCER_NAV;
    case "REVIEWER":
      return REVIEWER_NAV;
    case "AUDITOR":
      return AUDITOR_NAV;
    case "BILLING":
      return BILLING_NAV;
    case "CLIENT":
    default:
      return CLIENT_NAV;
  }
}

function isActive(pathname: string, search: string, href: string) {
  const [path, query] = href.split("?");
  if (pathname !== path) return false;
  if (!query) return true;
  return search.replace(/^\?/, "") === query;
}

/**
 * Selected item: a soft multi-shade pill — pale lime → mint → light aqua,
 * all drawn from the brand greens — with dark bold text and a plain icon.
 */
const ACTIVE_PILL =
  "bg-gradient-to-r from-[#E4F1C2] via-[#D9F1E3] to-[#D2F3EE] font-bold text-ink shadow-[0_1px_2px_rgba(16,40,34,0.06),inset_0_0_0_1px_rgba(255,255,255,0.6)]";
/** Lighter version for a group whose child is selected, and for sub-items. */
const SOFT_PILL = "bg-gradient-to-r from-[#EEF6DA] via-[#E8F6EE] to-[#E3F6F3]";

/**
 * 32px icon chip, centred on the rail's 40px axis (the logo icon sits on the
 * same axis), so icons never jump when the rail expands.
 */
function IconChip({
  icon: Icon,
  state,
}: {
  icon: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
  state: "active" | "parent" | "idle";
}) {
  return (
    <span
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors duration-fast ${
        state === "active"
          ? "text-ink"
          : state === "parent"
            ? "text-pine"
            : "text-ink/45 group-hover:text-ink/75"
      }`}
    >
      <Icon size={18} strokeWidth={1.8} />
    </span>
  );
}

export function PortalSidebar({ role }: { role: Role }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const nav = navFor(role);
  const [open, setOpen] = useState<Record<string, boolean>>({
    "Add Records": false,
    Cases: pathname.startsWith("/portal/cases"),
    Operations: ["/portal/admin/tracker", "/portal/admin/cases", "/portal/admin/leads"].some((p) =>
      pathname.startsWith(p),
    ),
    Production: ["/portal/work", "/portal/reviewer/queue", "/portal/audit"].some((p) =>
      pathname.startsWith(p),
    ),
    Admin: ["/portal/admin/settings", "/portal/admin/emails", "/portal/admin/audit"].some((p) =>
      pathname.startsWith(p),
    ),
  });
  const dispatch = useAppDispatch();
  const desktopExpanded = useAppSelector((state) => state.ui.sidebarOpen);
  const mobileOpen = useAppSelector((state) => state.ui.mobileNavOpen);
  // The drawer is always shown with labels; the desktop rail expands on hover.
  const expandedView = desktopExpanded || mobileOpen;

  // Close the drawer after navigating, and on Escape.
  useEffect(() => {
    dispatch(setMobileNavOpen(false));
  }, [pathname, search, dispatch]);
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && dispatch(setMobileNavOpen(false));
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileOpen, dispatch]);

  return (
    <>
      {/* backdrop behind the mobile drawer */}
      <div
        aria-hidden
        onClick={() => dispatch(setMobileNavOpen(false))}
        className={`fixed inset-0 z-modal-backdrop bg-ink/35 backdrop-blur-[2px] transition-opacity duration-base lg:hidden ${
          mobileOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />
      <aside
        onMouseEnter={() => dispatch(setSidebarOpen(true))}
        onMouseLeave={() => dispatch(setSidebarOpen(false))}
        aria-label="Main navigation"
        className={`fixed inset-y-0 left-0 z-modal flex w-72 max-w-[85vw] shrink-0 flex-col border-r border-pine/10 bg-white text-ink/80 shadow-modal transition-[transform,width] duration-base lg:relative lg:inset-auto lg:z-auto lg:max-w-none lg:translate-x-0 lg:shadow-none ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        } ${desktopExpanded ? "lg:w-64" : "lg:w-20"}`}
      >
        {/* drawer header (phones / tablets only) */}
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-pine/10 px-4 lg:hidden">
          <span className="flex min-w-0 items-center gap-1" aria-label="Smart Med Records">
            <Image
              src="/images/brand/white_bg_logo-removebg-preview.png"
              alt=""
              width={453}
              height={503}
              className="h-9 w-auto object-contain"
            />
            <Image
              src="/images/brand/white_bg_text-removebg-preview.png"
              alt="Smart Med Records Inc."
              width={936}
              height={267}
              className="h-8 w-auto object-contain"
            />
          </span>
          <button
            type="button"
            onClick={() => dispatch(setMobileNavOpen(false))}
            aria-label="Close menu"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-ink text-white hover:bg-black"
          >
            <X size={16} strokeWidth={2.5} />
          </button>
        </div>
        <nav className="no-scrollbar flex-1 space-y-1 overflow-y-auto overflow-x-hidden px-3 py-4">
          {nav.map((item) => {
            const Icon = item.icon;
            if (!item.children) {
              const active = isActive(pathname, search, item.href!);
              return (
                <Link
                  key={item.label}
                  href={item.href!}
                  title={item.label}
                  aria-current={active ? "page" : undefined}
                  className={`group relative flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors sm:h-11 sm:text-[15px] duration-fast ${
                    active ? ACTIVE_PILL : "font-medium text-ink/65 hover:bg-mint/35 hover:text-ink"
                  }`}
                >
                  <IconChip icon={Icon} state={active ? "active" : "idle"} />
                  {expandedView && <span className="truncate">{item.label}</span>}
                </Link>
              );
            }

            const expanded = open[item.label] && expandedView;
            const childActive = item.children.some(
              (c) => !c.external && !c.noActive && isActive(pathname, search, c.href),
            );

            return (
              <div key={item.label}>
                <button
                  type="button"
                  title={item.label}
                  onClick={() => {
                    if (!expandedView) return;
                    setOpen((o) => ({ ...o, [item.label]: !o[item.label] }));
                  }}
                  className={`group relative flex h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-sm transition-colors sm:h-11 sm:text-[15px] duration-fast ${
                    childActive
                      ? `font-semibold text-ink ${expanded ? "hover:bg-mint/35" : SOFT_PILL}`
                      : "font-medium text-ink/65 hover:bg-mint/35 hover:text-ink"
                  }`}
                >
                  <IconChip icon={Icon} state={childActive ? "parent" : "idle"} />
                  {expandedView && <span className="flex-1 truncate">{item.label}</span>}
                  {expandedView && (
                    <ChevronDown
                      size={16}
                      className={`shrink-0 text-ink/40 transition-transform duration-fast ${expanded ? "rotate-180" : ""}`}
                    />
                  )}
                </button>
                {expanded && (
                  <div className="ml-[28px] mt-1 space-y-0.5 border-l border-pine/10 py-0.5 pl-3">
                    {item.children.map((child) =>
                      child.external ? (
                        <a
                          key={child.label}
                          href={encodeURI(child.href)}
                          target="_blank"
                          rel="noreferrer"
                          className="block rounded-lg px-3 py-2 text-sm text-ink/60 hover:bg-mint/35 hover:text-ink"
                        >
                          {child.label}
                        </a>
                      ) : (
                        <Link
                          key={child.label}
                          href={child.href}
                          aria-current={
                            !child.noActive && isActive(pathname, search, child.href)
                              ? "page"
                              : undefined
                          }
                          className={`relative flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors duration-fast ${
                            !child.noActive && isActive(pathname, search, child.href)
                              ? `${SOFT_PILL} font-semibold text-ink`
                              : "text-ink/60 hover:bg-mint/35 hover:text-ink"
                          }`}
                        >
                          {!child.noActive && isActive(pathname, search, child.href) && (
                            <span className="absolute -left-[15px] top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-pine ring-2 ring-white" />
                          )}
                          {child.label}
                        </Link>
                      ),
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
        {expandedView && (
          <div className="flex items-center gap-2 border-t border-pine/10 px-6 py-4 text-xs text-ink/45">
            HIPAA-aligned client portal
          </div>
        )}
      </aside>
    </>
  );
}
