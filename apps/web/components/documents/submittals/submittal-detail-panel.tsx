"use client";

import { useEffect, useState, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  X,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Clock,
  Send,
  Plus,
  ArrowRight,
  ShieldCheck,
  Building2,
  Download,
  PackageCheck,
  RotateCcw,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CommentResolutionSheet } from "./comment-resolution-sheet";
import { insertSubmittalItem, insertSubmittalPackagesReturning, listDocumentsByProjectIdOfIdAndDocumentNumberAndTitle, listSubmittalItemsBySubmittalId, updateSubmittalPackageById } from "@/lib/documents/documents-queries";

export interface SubmittalRecord {
  id: string;
  project_id: string;
  submittal_number: string;
  title: string;
  submittal_type: string;
  discipline: string;
  wbs_node_id: string | null;
  package_code: string | null;
  contractor_qc_status: "pending" | "passed" | "rejected";
  contractor_qc_by: string | null;
  contractor_qc_at: string | null;
  contractor_qc_remarks: string | null;
  consultant_status: string;
  current_revision_code: string;
  target_submission_date: string | null;
  actual_submission_date: string | null;
  consultant_due_date: string | null;
  consultant_returned_at: string | null;
  consultant_reviewer_id: string | null;
  sla_days: number;
  remarks: string | null;
  created_at: string;
  originator?: { full_name: string } | null;
  reviewer?: { full_name: string } | null;
}

interface SubmittalItem {
  id: string;
  submittal_id: string;
  document_id: string | null;
  document_revision_id: string | null;
  item_type: "document" | "physical_sample" | "test_cert" | "catalog_cut" | "calculation";
  item_description: string;
  sample_quantity: number | null;
  sample_location: string | null;
  sample_returned: boolean;
  consultant_item_status: string | null;
  consultant_comments: string | null;
  document?: { document_number: string; title: string; current_revision_code: string } | null;
  revision?: { file_url: string | null; file_name: string | null } | null;
}

interface SubmittalDetailPanelProps {
  submittal: SubmittalRecord;
  onClose: () => void;
  onUpdate: (updated: SubmittalRecord) => void;
}

const CONSULTANT_CODES = [
  {
    code: "code_a_approved",
    label: "Code A — approved (No exceptions)",
    description: "Work may proceed in full compliance with contract.",
    color: "bg-status-ontrack-dot/10 text-status-ontrack-fg border-status-ontrack-line hover:bg-status-ontrack-dot/20",
  },
  {
    code: "code_b_approved_as_noted",
    label: "Code B — approved as noted",
    description: "Work may proceed subject to incorporating noted comments.",
    color: "bg-status-ontrack-dot/10 text-status-ontrack-fg border-status-ontrack-line hover:bg-status-ontrack-dot/20",
  },
  {
    code: "code_c_revise_resubmit",
    label: "Code C — revise & resubmit",
    description: "Work CANNOT proceed. Revise and resubmit with CRS.",
    color: "bg-status-atrisk-dot/10 text-status-atrisk-fg border-status-atrisk-line hover:bg-status-atrisk-dot/20",
  },
  {
    code: "code_d_rejected",
    label: "Code D — rejected",
    description: "Submission violates contract specifications.",
    color: "bg-status-blocked-dot/10 text-status-blocked-fg border-status-blocked-line hover:bg-status-blocked-dot/20",
  },
  {
    code: "code_e_for_information",
    label: "Code E — for information only",
    description: "Receipt acknowledged; no approval required.",
    color: "bg-blueprint-50/10 text-tone-info-fg border-status-complete-line hover:bg-blueprint-50/20",
  },
];

export function SubmittalDetailPanel({ submittal, onClose, onUpdate }: SubmittalDetailPanelProps) {
  const supabase = useMemo(() => createClient(), []);
  const [activeTab, setActiveTab] = useState<"items" | "crs" | "qc" | "consultant">("items");
  const [items, setItems] = useState<SubmittalItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);

  // Add Item Dialog state
  const [showAddItem, setShowAddItem] = useState(false);
  const [itemType, setItemType] = useState<"document" | "physical_sample">("document");
  const [itemDesc, setItemDesc] = useState("");
  const [availableDocs, setAvailableDocs] = useState<{ id: string; document_number: string; title: string }[]>([]);
  const [selectedDocId, setSelectedDocId] = useState("");
  const [sampleQty, setSampleQty] = useState(1);
  const [sampleLoc, setSampleLoc] = useState("");

  // Consultant action state
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [selectedCode, setSelectedCode] = useState("code_a_approved");
  const [consultantRemarks, setConsultantRemarks] = useState("");

  function fetchItems() {
    listSubmittalItemsBySubmittalId(submittal.id)
      .then(({ data, error }) => {
        if (!error && data) {
          setItems(data as SubmittalItem[]);
        }
        setLoadingItems(false);
      });
  }

  useEffect(() => {
    fetchItems();
    listDocumentsByProjectIdOfIdAndDocumentNumberAndTitle(submittal.project_id)
      .then(({ data }) => {
        if (data) setAvailableDocs(data);
      });
  }, [submittal.id, submittal.project_id, supabase]);

  // SLA Calculation
  const slaInfo = useMemo(() => {
    if (!submittal.consultant_due_date) return null;
    const due = new Date(submittal.consultant_due_date);
    const now = new Date();
    const diffDays = Math.ceil((due.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

    if (submittal.consultant_returned_at) {
      return {
        status: "completed",
        label: `Returned on ${new Date(submittal.consultant_returned_at).toLocaleDateString()}`,
        color: "text-status-ontrack-fg bg-status-ontrack-bg border-status-ontrack-line",
      };
    }
    if (diffDays < 0) {
      return {
        status: "overdue",
        label: `OVERDUE by ${Math.abs(diffDays)} day${Math.abs(diffDays) > 1 ? "s" : ""}`,
        color: "text-status-blocked-fg bg-status-blocked-bg border-status-blocked-line font-bold",
      };
    }
    return {
      status: "pending",
      label: `${diffDays} day${diffDays > 1 ? "s" : ""} remaining for Consultant Review`,
      color: diffDays <= 3 ? "text-status-atrisk-fg bg-status-atrisk-bg border-status-atrisk-line font-bold" : "text-tone-info-fg bg-surface-info-soft border-status-complete-line",
    };
  }, [submittal.consultant_due_date, submittal.consultant_returned_at]);

  async function handlePassQC() {
    setActionLoading(true);
    const { data: userData } = await supabase.auth.getUser();
    const userId = userData?.user?.id;

    // Calculate consultant due date: today + sla_days
    const today = new Date();
    const dueDate = new Date();
    dueDate.setDate(today.getDate() + (submittal.sla_days || 14));
    const dueStr = dueDate.toISOString().split("T")[0];
    const todayStr = today.toISOString().split("T")[0];

    const updates = {
      contractor_qc_status: "passed",
      contractor_qc_by: userId,
      contractor_qc_at: new Date().toISOString(),
      consultant_status: "submitted",
      actual_submission_date: todayStr,
      consultant_due_date: dueStr,
    };

    const { error } = await updateSubmittalPackageById(updates, submittal.id);

    if (error) {
      toast.error(error.message);
    } else {
      toast.success("Contractor QC passed! submittal transmitted for consultant review.");
      onUpdate({ ...submittal, ...updates } as SubmittalRecord);
    }
    setActionLoading(false);
  }

  async function handleConsultantReview() {
    setActionLoading(true);
    const { data: userData } = await supabase.auth.getUser();
    const userId = userData?.user?.id;

    const updates: Partial<SubmittalRecord> = {
      consultant_status: selectedCode,
      consultant_returned_at: new Date().toISOString(),
      consultant_reviewer_id: userId,
      remarks: consultantRemarks.trim() || submittal.remarks,
    };

    const { error } = await updateSubmittalPackageById(updates, submittal.id);

    if (error) {
      toast.error(error.message);
    } else {
      toast.success(`Consultant Review recorded: ${selectedCode.replace(/_/g, " ").toUpperCase()}`);
      setShowReviewModal(false);
      onUpdate({ ...submittal, ...updates } as SubmittalRecord);
    }
    setActionLoading(false);
  }

  async function handleResubmitIncrement() {
    // Generate next revision code: R00 -> R01 -> R02
    const currentRev = submittal.current_revision_code || "R00";
    const numPart = parseInt(currentRev.replace(/\D/g, ""), 10) || 0;
    const nextRev = `R${String(numPart + 1).padStart(2, "0")}`;

    const oldNum = submittal.submittal_number;
    const newNum = oldNum.replace(new RegExp(`${currentRev}$`), nextRev);

    if (!confirm(`Create next revision ${nextRev} (${newNum}) to address consultant comments?`)) return;

    setActionLoading(true);
    const { data: userData } = await supabase.auth.getUser();
    const userId = userData?.user?.id;

    const payload = {
      project_id: submittal.project_id,
      submittal_number: newNum,
      title: submittal.title,
      submittal_type: submittal.submittal_type,
      discipline: submittal.discipline,
      package_code: submittal.package_code,
      wbs_node_id: submittal.wbs_node_id,
      originator_id: userId,
      contractor_qc_status: "pending",
      consultant_status: "draft",
      current_revision_code: nextRev,
      sla_days: submittal.sla_days,
      remarks: `Resubmission following ${submittal.consultant_status.replace(/_/g, " ")} on ${currentRev}`,
      created_by: userId,
    };

    const { data: newSub, error } = await insertSubmittalPackagesReturning(payload);

    if (error) {
      toast.error("Failed to create resubmission: " + error.message);
    } else {
      toast.success(`Created Resubmission ${nextRev}!`);
      onUpdate(newSub as SubmittalRecord);
    }
    setActionLoading(false);
  }

  async function handleAddItem(e: React.FormEvent) {
    e.preventDefault();
    if (!itemDesc.trim()) return;

    const { error } = await insertSubmittalItem({
      submittal_id: submittal.id,
      document_id: itemType === "document" && selectedDocId ? selectedDocId : null,
      item_type: itemType,
      item_description: itemDesc.trim(),
      sample_quantity: itemType === "physical_sample" ? Number(sampleQty) || 1 : null,
      sample_location: itemType === "physical_sample" ? sampleLoc.trim() || null : null,
    });

    if (error) {
      toast.error("Failed to attach item: " + error.message);
    } else {
      toast.success("Item attached to submittal package");
      setItemDesc("");
      setSelectedDocId("");
      setShowAddItem(false);
      fetchItems();
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-xs" onClick={onClose} />
      <div className="relative w-full max-w-3xl bg-background border-l border-border shadow-ds-overlay flex flex-col h-full overflow-hidden">
        {/* Top Header */}
        <div className="border-b border-border p-5 bg-muted/20">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-base font-black text-foreground">
                  {submittal.submittal_number}
                </span>
                <span className="rounded bg-primary/10 px-2 py-0.5 text-xs font-mono font-bold text-primary">
                  {submittal.current_revision_code}
                </span>
                <span className="rounded border border-border bg-background px-2 py-0.5 text-xs font-semibold text-muted-foreground uppercase">
                  {submittal.discipline}
                </span>
                <span className="rounded border border-border bg-background px-2 py-0.5 text-xs font-medium capitalize">
                  {submittal.submittal_type.replace(/_/g, " ")}
                </span>
              </div>
              <h2 className="text-lg font-bold text-foreground mt-1">
                {submittal.title}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* SLA Alert Banner */}
          {slaInfo && (
            <div className={cn("mt-3 flex items-center gap-2 rounded-lg border p-2.5 text-xs", slaInfo.color)}>
              <Clock className="h-4 w-4 shrink-0" />
              <span>{slaInfo.label}</span>
              {submittal.consultant_due_date && (
                <span className="ml-auto font-mono text-[11px] opacity-80">
                  Target: {submittal.consultant_due_date}
                </span>
              )}
            </div>
          )}

          {/* Quick Action Ribbon */}
          <div className="mt-4 flex items-center gap-2 flex-wrap">
            {submittal.contractor_qc_status === "pending" && (
              <Button size="sm" onClick={handlePassQC} disabled={actionLoading}>
                <ShieldCheck className="mr-1.5 h-4 w-4 text-status-ontrack-dot" />
                Pass Internal QC &amp; Submit to Consultant
              </Button>
            )}

            {submittal.consultant_status !== "draft" && (
              <Button
                size="sm"
                variant="outline"
                className="border-primary/40 text-primary hover:bg-primary/5"
                onClick={() => setShowReviewModal(true)}
              >
                <CheckCircle2 className="mr-1.5 h-4 w-4" />
                Record Consultant Code (A/B/C/D)
              </Button>
            )}

            {(submittal.consultant_status === "code_c_revise_resubmit" ||
              submittal.consultant_status === "code_b_approved_as_noted") && (
              <Button
                size="sm"
                variant="secondary"
                onClick={handleResubmitIncrement}
                disabled={actionLoading}
              >
                <RotateCcw className="mr-1.5 h-4 w-4 text-primary" />
                Create resubmission package
              </Button>
            )}
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-border bg-muted/40 px-5 text-sm font-medium">
          <button
            type="button"
            onClick={() => setActiveTab("items")}
            className={cn(
              "border-b-2 py-2.5 px-3 transition-colors",
              activeTab === "items"
                ? "border-primary text-foreground font-bold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            Bundled Items ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("crs")}
            className={cn(
              "border-b-2 py-2.5 px-3 transition-colors",
              activeTab === "crs"
                ? "border-primary text-foreground font-bold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            Comment Resolution Sheet (CRS)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("qc")}
            className={cn(
              "border-b-2 py-2.5 px-3 transition-colors",
              activeTab === "qc"
                ? "border-primary text-foreground font-bold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            Contractor QA/QC gate
          </button>
        </div>

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === "items" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-foreground">Package deliverables</h3>
                  <p className="text-xs text-muted-foreground">
                    Documents, technical specifications, and physical material samples included in this submittal.
                  </p>
                </div>
                <Button size="sm" onClick={() => setShowAddItem(true)}>
                  <Plus className="mr-1.5 h-3.5 w-3.5" />
                  Attach item / sample
                </Button>
              </div>

              {/* Add Item Form */}
              {showAddItem && (
                <form onSubmit={handleAddItem} className="rounded-lg border border-primary/30 bg-primary/5 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium font-mono uppercase tracking-[0.09em]r text-primary">
                      Attach deliverable to submittal
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setItemType("document")}
                        className={cn(
                          "px-2.5 py-1 text-xs rounded-md font-medium",
                          itemType === "document" ? "bg-primary text-white" : "bg-muted text-muted-foreground"
                        )}
                      >
                        Document / drawing
                      </button>
                      <button
                        type="button"
                        onClick={() => setItemType("physical_sample")}
                        className={cn(
                          "px-2.5 py-1 text-xs rounded-md font-medium",
                          itemType === "physical_sample" ? "bg-primary text-white" : "bg-muted text-muted-foreground"
                        )}
                      >
                        Physical sample
                      </button>
                    </div>
                  </div>

                  {itemType === "document" ? (
                    <div className="space-y-2">
                      <label className="text-xs font-medium text-foreground">Select project document</label>
                      <select
                        value={selectedDocId}
                        onChange={(e) => {
                          setSelectedDocId(e.target.value);
                          const d = availableDocs.find((x) => x.id === e.target.value);
                          if (d && !itemDesc) setItemDesc(`${d.document_number} — ${d.title}`);
                        }}
                        className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-xs outline-hidden focus:border-primary"
                      >
                        <option value="">— choose document —</option>
                        {availableDocs.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.document_number} — {d.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-foreground">Sample quantity</label>
                        <input
                          type="number"
                          min={1}
                          value={sampleQty}
                          onChange={(e) => setSampleQty(Number(e.target.value))}
                          className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-xs outline-hidden focus:border-primary"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-foreground">Physical storage location</label>
                        <input
                          value={sampleLoc}
                          onChange={(e) => setSampleLoc(e.target.value)}
                          placeholder="e.g. Site Office Sample Room Shelf B3"
                          className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-xs outline-hidden focus:border-primary"
                        />
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-foreground">Item description *</label>
                    <input
                      value={itemDesc}
                      onChange={(e) => setItemDesc(e.target.value)}
                      placeholder="e.g. 300x300mm Vitrified Floor Tile Sample (Grey)"
                      className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-xs outline-hidden focus:border-primary"
                      required
                    />
                  </div>

                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => setShowAddItem(false)}>
                      Cancel
                    </Button>
                    <Button type="submit" size="sm">
                      Attach deliverable
                    </Button>
                  </div>
                </form>
              )}

              {/* Items List */}
              {loadingItems ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : items.length === 0 ? (
                <div className="text-center py-10 border border-dashed border-border rounded-lg">
                  <FileText className="h-8 w-8 text-muted-foreground mx-auto mb-2 opacity-50" />
                  <p className="text-xs font-medium text-foreground">No items bundled yet</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Attach drawings, test reports, or physical material samples to complete the submission.
                  </p>
                </div>
              ) : (
                <div className="rounded-lg border border-border divide-y divide-border">
                  {items.map((it) => (
                    <div key={it.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                          {it.item_type === "physical_sample" ? (
                            <PackageCheck className="h-4 w-4" />
                          ) : (
                            <FileText className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground truncate">{it.item_description}</p>
                          <div className="flex items-center gap-2 text-[11px] text-muted-foreground mt-0.5 font-mono">
                            <span className="capitalize">{it.item_type.replace(/_/g, " ")}</span>
                            {it.sample_quantity && <span>Qty: {it.sample_quantity}</span>}
                            {it.sample_location && <span>Loc: {it.sample_location}</span>}
                          </div>
                        </div>
                      </div>

                      {it.revision?.file_url && (
                        <a
                          href={it.revision.file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-primary hover:underline"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === "crs" && (
            <CommentResolutionSheet
              submittalId={submittal.id}
              revisionCode={submittal.current_revision_code}
            />
          )}

          {activeTab === "qc" && (
            <div className="space-y-4">
              <div className="rounded-lg border border-border p-4 bg-muted/20 space-y-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-primary" />
                  <h4 className="text-sm font-bold text-foreground">Internal contractor QA/QC gate</h4>
                </div>
                <p className="text-xs text-muted-foreground">
                  Before a submittal is transmitted externally to the Consultant / Resident Engineer, the Contractor QA/QC manager must verify technical compliance with project specifications.
                </p>

                <div className="pt-2 border-t border-border grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <span className="text-muted-foreground">QC status:</span>
                    <p className="font-bold text-foreground capitalize mt-0.5">
                      {submittal.contractor_qc_status}
                    </p>
                  </div>
                  {submittal.contractor_qc_at && (
                    <div>
                      <span className="text-muted-foreground">QC verified date:</span>
                      <p className="font-mono text-foreground mt-0.5">
                        {new Date(submittal.contractor_qc_at).toLocaleDateString()}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Consultant Review Modal */}
        {showReviewModal && (
          <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-lg bg-background rounded-xl border border-border shadow-ds-overlay p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <h3 className="text-base font-bold text-foreground">Record Consultant Review Code</h3>
                <button type="button" onClick={() => setShowReviewModal(false)} className="text-muted-foreground">
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium text-foreground font-mono uppercase tracking-[0.09em]r">
                  Select consultant review action code
                </label>
                <div className="space-y-2">
                  {CONSULTANT_CODES.map((c) => (
                    <label
                      key={c.code}
                      className={cn(
                        "flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors",
                        selectedCode === c.code ? "border-primary bg-primary/5" : "border-border hover:bg-muted/30"
                      )}
                    >
                      <input
                        type="radio"
                        name="consultant_code"
                        value={c.code}
                        checked={selectedCode === c.code}
                        onChange={() => setSelectedCode(c.code)}
                        className="mt-1"
                      />
                      <div>
                        <p className="text-xs font-bold text-foreground">{c.label}</p>
                        <p className="text-[11px] text-muted-foreground">{c.description}</p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground">Consultant endorsement remarks</label>
                <textarea
                  value={consultantRemarks}
                  onChange={(e) => setConsultantRemarks(e.target.value)}
                  rows={3}
                  placeholder="Record summary consultant comments or reference to attached review letter..."
                  className="w-full rounded-md border border-border bg-background p-2 text-xs outline-hidden focus:border-primary resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowReviewModal(false)}>
                  Cancel
                </Button>
                <Button size="sm" onClick={handleConsultantReview} disabled={actionLoading}>
                  {actionLoading && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                  Confirm Consultant Review
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
