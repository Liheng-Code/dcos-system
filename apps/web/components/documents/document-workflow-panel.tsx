"use client";

import { useEffect, useState } from "react";
import { insertDocumentAuditLog, insertDocumentViewer, listDocumentAuditLogByDocumentId, listDocumentRevisionTaskLinksByRevisionId, listDocumentRevisionsByDocumentId, listDocumentViewersByDocumentId, updateDocumentByIdReturning } from "@/lib/documents/documents-queries";
import { X, Loader2, Send, CheckCircle, XCircle, FileUp, Eye, Clock, History, Users, Link2, Edit3, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { DocumentRecord } from "@/components/documents/document-edit-sheet";
import { DocumentStampModal } from "./document-stamp-modal";

interface AuditEntry {
  id: string;
  action: string;
  field_name: string | null;
  old_value: string | null;
  new_value: string | null;
  comment: string | null;
  user_id: string | null;
  created_at: string;
  profiles?: { full_name: string }[] | null;
}

interface ViewerEntry {
  id: string;
  user_id: string | null;
  email: string | null;
  company_name: string | null;
  viewed_at: string | null;
  transmitted_at: string;
  purpose: string;
  profiles?: { full_name: string }[] | null;
}

interface TaskLink {
  id: string;
  revision_id: string;
  task_id: string;
  link_type: string;
  wbs_tasks?: { task_code: string; task_name: string } | null;
}

interface WorkflowPanelProps {
  document: DocumentRecord;
  onClose: () => void;
  onUpdate: (doc: DocumentRecord) => void;
  onEdit?: (doc: DocumentRecord) => void;
}

const WORKFLOW_ACTIONS: Record<string, { next: string; label: string; icon: typeof Send; color: string; }[]> = {
  draft: [
    { next: "submitted", label: "Submit for review", icon: Send, color: "bg-blueprint-50/10 text-text-link border-status-complete-line hover:bg-blueprint-50/20" },
  ],
  submitted: [
    { next: "under_review", label: "Start review", icon: Eye, color: "bg-status-atrisk-dot/10 text-status-atrisk-fg border-status-atrisk-line hover:bg-status-atrisk-dot/20" },
    { next: "rejected", label: "Reject", icon: XCircle, color: "bg-status-blocked-dot/10 text-status-blocked-fg border-status-blocked-line hover:bg-status-blocked-dot/20" },
  ],
  under_review: [
    { next: "approved", label: "Approve", icon: CheckCircle, color: "bg-status-ontrack-dot/10 text-status-ontrack-fg border-status-ontrack-line hover:bg-status-ontrack-dot/20" },
    { next: "approved_with_comment", label: "Approve with comments", icon: CheckCircle, color: "bg-status-ontrack-dot/10 text-status-ontrack-fg border-status-ontrack-line hover:bg-status-ontrack-dot/20" },
    { next: "rejected", label: "Reject", icon: XCircle, color: "bg-status-blocked-dot/10 text-status-blocked-fg border-status-blocked-line hover:bg-status-blocked-dot/20" },
  ],
  approved: [
    { next: "ifc", label: "Issue for construction", icon: FileUp, color: "bg-status-ontrack-dot/10 text-status-ontrack-fg border-status-ontrack-line hover:bg-status-ontrack-dot/20" },
  ],
  approved_with_comment: [
    { next: "ifc", label: "Issue for construction", icon: FileUp, color: "bg-status-ontrack-dot/10 text-status-ontrack-fg border-status-ontrack-line hover:bg-status-ontrack-dot/20" },
  ],
};

const STATUS_COLORS: Record<string, string> = {
  draft: "bg-status-draft-bg text-status-draft-fg border-status-draft-line",
  submitted: "bg-status-live-dot/10 text-status-live-fg border-status-live-line",
  under_review: "bg-status-live-dot/10 text-status-live-fg border-status-live-line",
  approved: "bg-status-complete-dot/10 text-status-complete-fg border-status-complete-line",
  approved_with_comment: "bg-status-complete-dot/10 text-status-complete-fg border-status-complete-line",
  rejected: "bg-status-blocked-dot/10 text-status-blocked-fg border-status-blocked-line",
  ifc: "bg-status-complete-dot/10 text-status-complete-fg border-status-complete-line",
  superseded: "bg-status-draft-bg text-status-draft-fg border-status-draft-line",
  archived: "bg-status-draft-bg text-status-draft-fg border-status-draft-line",
};

export function DocumentWorkflowPanel({ document, onClose, onUpdate, onEdit }: WorkflowPanelProps) {
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([]);
  const [viewers, setViewers] = useState<ViewerEntry[]>([]);
  const [taskLinks, setTaskLinks] = useState<TaskLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<"workflow" | "audit" | "distribution" | "tasks">("workflow");
  const [comment, setComment] = useState("");
  const [showAddViewer, setShowAddViewer] = useState(false);
  const [showStampModal, setShowStampModal] = useState(false);
  const [newViewerEmail, setNewViewerEmail] = useState("");
  const [newViewerPurpose, setNewViewerPurpose] = useState<"info" | "review" | "approval" | "distribution">("info");

  useEffect(() => {
    Promise.all([
      listDocumentAuditLogByDocumentId(document.id),
      listDocumentViewersByDocumentId(document.id),
      listDocumentRevisionsByDocumentId(document.id, "id"),
    ]).then(([auditRes, viewerRes, revRes]) => {
      if (auditRes.data) setAuditLog(auditRes.data as AuditEntry[]);
      if (viewerRes.data) setViewers(viewerRes.data as ViewerEntry[]);
      if (revRes.data && revRes.data.length > 0) {
        listDocumentRevisionTaskLinksByRevisionId(revRes.data[0].id)
          .then(({ data }) => {
            if (data) setTaskLinks(data as TaskLink[]);
          });
      }
      setLoading(false);
    });
  }, [document.id]);

  async function handleAction(nextStatus: string) {
    setActionLoading(true);
    const { error } = await updateDocumentByIdReturning({ status: nextStatus }, document.id);
    if (error) {
      toast.error(error.message);
      setActionLoading(false);
      return;
    }
    if (comment.trim()) {
      await insertDocumentAuditLog({
        document_id: document.id,
        action: "commented",
        comment: comment.trim(),
      });
      setComment("");
    }
    toast.success(`Document status changed to ${nextStatus.replace(/_/g, " ")}`);
    onUpdate({ ...document, status: nextStatus });
    setActionLoading(false);
  }

  async function handleAddViewer() {
    if (!newViewerEmail.trim()) return;
    const { error } = await insertDocumentViewer({
      document_id: document.id,
      email: newViewerEmail.trim(),
      purpose: newViewerPurpose,
      transmitted_at: new Date().toISOString(),
    });
    if (error) { toast.error(error.message); return; }
    toast.success("Viewer added");
    setNewViewerEmail("");
    setShowAddViewer(false);
    const { data } = await listDocumentViewersByDocumentId(document.id);
    if (data) setViewers(data as ViewerEntry[]);
  }

  const availableActions = WORKFLOW_ACTIONS[document.status] ?? [];

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/20" onClick={onClose} />
      <div className="relative w-full max-w-xl bg-background border-l border-border shadow-ds-3 overflow-y-auto">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="text-base font-semibold">{document.document_number}</h2>
            <p className="text-xs text-muted-foreground">{document.title}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowStampModal(true)}
              title="Stamp & issue controlled copy"
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              <Printer className="h-4 w-4" />
            </button>
            {onEdit && (
              <button
                type="button"
                onClick={() => onEdit(document)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              >
                <Edit3 className="h-4 w-4" />
              </button>
            )}
            <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted transition-colors">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="border-b border-border">
          <div className="flex">
            {[
              { key: "workflow", label: "Workflow", icon: Send },
              { key: "audit", label: "Audit Log", icon: History },
              { key: "distribution", label: "Distribution", icon: Users },
              { key: "tasks", label: "Task links", icon: Link2 },
            ].map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key as typeof activeTab)}
                className={cn(
                  "flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium border-b-2 transition-colors",
                  activeTab === tab.key
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                <tab.icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-5 space-y-5">
          {activeTab === "workflow" && (
            <>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium font-mono uppercase tracking-[0.09em]r text-muted-foreground">Current status</span>
                <span className={cn(
                  "inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium capitalize",
                  STATUS_COLORS[document.status] ?? "bg-graphite-50/10 text-text-muted border-line-hairline",
                )}>
                  {document.status.replace(/_/g, " ")}
                </span>
              </div>

              {availableActions.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-medium font-mono uppercase tracking-[0.09em]r text-muted-foreground">Actions</p>
                  <div className="flex flex-wrap gap-2">
                    {availableActions.map((action) => (
                      <button
                        key={action.next}
                        onClick={() => handleAction(action.next)}
                        disabled={actionLoading}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-50",
                          action.color,
                        )}
                      >
                        {actionLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <action.icon className="h-3.5 w-3.5" />}
                        {action.label}
                      </button>
                    ))}
                  </div>
                  <textarea
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Add a comment..."
                    rows={2}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-hidden focus:border-primary resize-none"
                  />
                </div>
              )}

              {document.status === "rejected" && (
                <div className="rounded-lg bg-status-blocked-bg border border-status-blocked-line px-4 py-3 text-sm text-status-blocked-fg">
                  This document has been rejected.
                </div>
              )}

              {document.status === "ifc" && (
                <div className="rounded-lg bg-status-ontrack-bg border border-status-ontrack-line px-4 py-3 text-sm text-status-ontrack-fg">
                  This document has been issued for construction.
                </div>
              )}

              <div className="pt-2 border-t border-border">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowStampModal(true)}
                  className="w-full flex items-center justify-center gap-2 text-xs border-status-atrisk-dot/30 text-status-atrisk-fg hover:bg-status-atrisk-dot/10"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Stamp Controlled Copy & Jobsite QR Code
                </Button>
              </div>
            </>
          )}

          {activeTab === "audit" && (
            <div className="space-y-2">
              <p className="text-xs font-medium font-mono uppercase tracking-[0.09em]r text-muted-foreground">Activity log</p>
              {loading ? (
                <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
              ) : auditLog.length === 0 ? (
                <p className="text-sm text-muted-foreground py-8 text-center">No activity recorded yet</p>
              ) : (
                <div className="space-y-2">
                  {auditLog.map((entry) => (
                    <div key={entry.id} className="flex items-start gap-3 rounded-lg border border-border bg-muted/20 px-3 py-2.5">
                      <Clock className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium capitalize">{entry.action.replace(/_/g, " ")}</span>
                          <span className="text-xs text-muted-foreground">
                            {new Date(entry.created_at).toLocaleString()}
                          </span>
                        </div>
                        {entry.comment && <p className="text-xs text-muted-foreground mt-0.5">{entry.comment}</p>}
                        {entry.old_value && entry.new_value && (
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {entry.field_name}: {entry.old_value} → {entry.new_value}
                          </p>
                        )}
                        {entry.profiles?.[0] && (
                          <p className="text-xs text-muted-foreground mt-0.5">by {entry.profiles[0].full_name}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === "distribution" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium font-mono uppercase tracking-[0.09em]r text-muted-foreground">Distribution list</p>
                <Button variant="outline" size="sm" onClick={() => setShowAddViewer(!showAddViewer)}>
                  <Users className="mr-1 h-3.5 w-3.5" />
                  Add
                </Button>
              </div>

              {showAddViewer && (
                <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-2">
                  <input
                    value={newViewerEmail}
                    onChange={(e) => setNewViewerEmail(e.target.value)}
                    placeholder="Email address"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-hidden focus:border-primary"
                  />
                  <select
                    value={newViewerPurpose}
                    onChange={(e) => setNewViewerPurpose(e.target.value as typeof newViewerPurpose)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-hidden focus:border-primary"
                  >
                    <option value="info">For information</option>
                    <option value="review">For review</option>
                    <option value="approval">For approval</option>
                    <option value="distribution">Distribution</option>
                  </select>
                  <div className="flex justify-end gap-2">
                    <Button variant="outline" size="sm" onClick={() => setShowAddViewer(false)}>Cancel</Button>
                    <Button size="sm" onClick={handleAddViewer}>Add</Button>
                  </div>
                </div>
              )}

              {loading ? (
                <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
              ) : viewers.length === 0 ? (
                <p className="text-sm text-muted-foreground py-8 text-center">No viewers recorded</p>
              ) : (
                <div className="space-y-2">
                  {viewers.map((v) => (
                    <div key={v.id} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2.5 text-sm">
                      <div className="flex-1 min-w-0">
                        <p className="font-medium truncate">{v.profiles?.[0]?.full_name || v.email || "Unknown"}</p>
                        <p className="text-xs text-muted-foreground">
                          {v.company_name && <span>{v.company_name} · </span>}
                          <span className="capitalize">{v.purpose}</span>
                          {v.viewed_at && <span> · Viewed {new Date(v.viewed_at).toLocaleDateString()}</span>}
                        </p>
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {new Date(v.transmitted_at).toLocaleDateString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === "tasks" && (
            <div className="space-y-2">
              <p className="text-xs font-medium font-mono uppercase tracking-[0.09em]r text-muted-foreground">Linked tasks</p>
              {loading ? (
                <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
              ) : taskLinks.length === 0 ? (
                <p className="text-sm text-muted-foreground py-8 text-center">No linked tasks</p>
              ) : (
                <div className="space-y-2">
                  {taskLinks.map((link) => (
                    <div key={link.id} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2.5 text-sm">
                      <Link2 className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <div className="flex-1 min-w-0">
                        <p className="font-medium">{link.wbs_tasks?.task_code || link.task_id}</p>
                        <p className="text-xs text-muted-foreground truncate">{link.wbs_tasks?.task_name || "—"}</p>
                      </div>
                      <span className="text-xs capitalize text-muted-foreground">{link.link_type}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {showStampModal && (
        <DocumentStampModal
          document={document}
          onClose={() => setShowStampModal(false)}
        />
      )}
    </div>
  );
}
