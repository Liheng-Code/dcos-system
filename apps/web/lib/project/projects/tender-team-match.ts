import type { Workstream, WorkstreamCode } from "@/lib/qs/tender-lifecycle";

// Who fits each tender workstream, by HR position. Positions are matched by code, so renaming one changes nothing here.

export interface TenderPerson {
  id: string;
  full_name: string;
  status?: string | null;
  account_status?: string | null;
  position?: { position_code: string; position_name: string } | null;
}

interface Match {
  /** The position that owns this work. */
  position: string;
  /** Owns it while nobody holds that position. */
  standIn?: string;
  /** Also fit: listed under Suggested, never assigned automatically. */
  also?: string[];
}

const PROJECT_MANAGER = "PMO-PM";

/** BIM has no position yet, so its owner is chosen by hand. */
const MATCHES: Partial<Record<WorkstreamCode, Match>> = {
  documents: { position: "DC-MGR", standIn: PROJECT_MANAGER },
  technical_arc: { position: "DESIGN-ARCHMGR", also: ["DESIGN-ARCH"] },
  technical_str: { position: "ENG-STRMGR", also: ["ENG-STR"] },
  technical_mep: { position: "MEP-MGR", also: ["MEP-SENG", "MEP-ENG"] },
  qs_tendering: { position: "QS-MGR", also: ["QS-QS"] },
  planning: { position: "PLN-MGR", standIn: PROJECT_MANAGER },
  procurement: { position: "PRC-MGR", also: ["PRC-SPO", "PRC-PO"] },
  commercial: { position: "QS-MGR" },
  risk: { position: "TND-MGR", standIn: PROJECT_MANAGER },
  hse_qaqc: { position: "QHSE-MGR" },
  clarifications: { position: "TND-MGR", standIn: PROJECT_MANAGER },
  compilation: { position: "TND-MGR", standIn: PROJECT_MANAGER },
};

const AWAY = ["inactive", "suspended", "long_leave", "disabled", "resigned", "terminated", "retired", "deceased", "archived"];
const BLOCKED = ["LOCKED", "SUSPENDED", "DISABLED"];

/** Still working here with a usable account. */
export const canOwnWork = (p: TenderPerson) => !AWAY.includes(p.status ?? "") && !BLOCKED.includes(p.account_status ?? "");

const holders = (staff: TenderPerson[], position: string | undefined) =>
  position ? staff.filter((p) => p.position?.position_code === position && canOwnWork(p)) : [];

function owners(code: WorkstreamCode, staff: TenderPerson[]): TenderPerson[] {
  const match = MATCHES[code];
  const own = holders(staff, match?.position);
  return own.length ? own : holders(staff, match?.standIn);
}

/** The person whose position owns this work. Null when nobody does, or several do and someone has to choose. */
export function autoOwner(code: WorkstreamCode, staff: TenderPerson[]): TenderPerson | null {
  const found = owners(code, staff);
  return found.length === 1 ? found[0] : null;
}

/** Everyone whose position fits this work, best fit first. */
export function suggestedOwners(code: WorkstreamCode, staff: TenderPerson[]): TenderPerson[] {
  return [...owners(code, staff), ...(MATCHES[code]?.also ?? []).flatMap((position) => holders(staff, position))];
}

/** Workstream id → owner id, for the required workstreams without an owner that a position settles. */
export function matchEmptyOwners(workstreams: Pick<Workstream, "id" | "code" | "required" | "owner_id">[], staff: TenderPerson[]): Map<string, string> {
  const matched = new Map<string, string>();
  for (const w of workstreams) {
    if (!w.required || w.owner_id) continue;
    const owner = autoOwner(w.code, staff);
    if (owner) matched.set(w.id, owner.id);
  }
  return matched;
}
