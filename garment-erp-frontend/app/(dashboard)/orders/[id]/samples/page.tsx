"use client";

import React, { useState, useCallback } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  CheckCircle2,
  XCircle,
  Clock,
  AlertCircle,
  ChevronRight,
  MessageSquare,
  RefreshCw,
  X,
  Save,
  CalendarClock,
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

export type SampleStatus =
  | "pending"
  | "submitted"
  | "approved"
  | "rejected"
  | "approved_with_comments";

export type SampleType = "proto" | "fit" | "pp" | "top";

export interface SampleMilestone {
  id: string;
  order_line_id: string;
  sample_type: SampleType;
  due_date: string | null;
  submission_date: string | null;
  approval_date: string | null;
  status: SampleStatus;
  buyer_comments: string | null;
  revision_count: number;
  created_at: string;
  updated_at: string;
}

export interface OrderLineWithSamples {
  lineId: string;
  styleCode: string;
  styleName: string;
  colorName: string;
  totalQuantity: number;
  shipDate: string | null;
  currency: string;
  milestones: SampleMilestone[];
}

interface SampleTimelineProps {
  line: OrderLineWithSamples;
  orderId: string;
  /** Called after a successful save so parent can refetch */
  onUpdate?: () => void;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const SAMPLE_LABELS: Record<SampleType, string> = {
  proto: "Proto",
  fit:   "Fit",
  pp:    "PP",
  top:   "Top",
};

const SAMPLE_DESCRIPTIONS: Record<SampleType, string> = {
  proto: "Prototype — confirms silhouette",
  fit:   "Fit Sample — confirms measurements",
  pp:    "Pre-Production — last approval before cutting",
  top:   "Top of Production — from actual run",
};

const STATUS_CONFIG: Record<
  SampleStatus,
  { label: string; color: string; icon: React.ReactNode }
> = {
  pending: {
    label: "Pending",
    color: "bg-slate-100 text-slate-600 border-slate-200",
    icon: <Clock className="h-3.5 w-3.5" />,
  },
  submitted: {
    label: "Submitted",
    color: "bg-blue-100 text-blue-700 border-blue-200",
    icon: <ChevronRight className="h-3.5 w-3.5" />,
  },
  approved: {
    label: "Approved",
    color: "bg-emerald-100 text-emerald-700 border-emerald-200",
    icon: <CheckCircle2 className="h-3.5 w-3.5" />,
  },
  approved_with_comments: {
    label: "Approved*",
    color: "bg-amber-100 text-amber-700 border-amber-200",
    icon: <MessageSquare className="h-3.5 w-3.5" />,
  },
  rejected: {
    label: "Rejected",
    color: "bg-red-100 text-red-700 border-red-200",
    icon: <XCircle className="h-3.5 w-3.5" />,
  },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(dateStr: string | null): string {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function toInputDate(dateStr: string | null): string {
  if (!dateStr) return "";
  return dateStr.split("T")[0];
}

function daysFromNow(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const due  = new Date(dateStr);
  const now  = new Date();
  due.setHours(0, 0, 0, 0);
  now.setHours(0, 0, 0, 0);
  return Math.round((due.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

function isOverdue(m: SampleMilestone): boolean {
  if (!m.due_date) return false;
  if (["approved", "approved_with_comments"].includes(m.status)) return false;
  return daysFromNow(m.due_date)! < 0;
}

function isApproved(status: SampleStatus): boolean {
  return status === "approved" || status === "approved_with_comments";
}

// ─── SampleStatusBadge (compact, exportable) ──────────────────────────────────

export function SampleStatusBadge({
  milestones,
}: {
  milestones: SampleMilestone[];
}) {
  const types: SampleType[] = ["proto", "fit", "pp", "top"];
  return (
    <div className="flex items-center gap-1">
      {types.map((type) => {
        const m      = milestones.find((x) => x.sample_type === type);
        const status = m?.status ?? "pending";
        const cfg    = STATUS_CONFIG[status];
        const late   = m ? isOverdue(m) : false;
        return (
          <span
            key={type}
            title={`${SAMPLE_LABELS[type]}: ${cfg.label}${late ? " (overdue)" : ""}`}
            className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${cfg.color} ${
              late ? "ring-1 ring-red-400" : ""
            }`}
          >
            {cfg.icon}
            {SAMPLE_LABELS[type]}
          </span>
        );
      })}
    </div>
  );
}

// ─── SlideOver Edit Panel ─────────────────────────────────────────────────────

interface SlideOverProps {
  milestone: SampleMilestone;
  onClose: () => void;
  onSave: (id: string, updates: Partial<UpdatePayload>) => void;
  isSaving: boolean;
}

interface UpdatePayload {
  dueDate: string;
  submissionDate: string;
  status: SampleStatus;
  buyerComments: string;
}

function SlideOver({ milestone, onClose, onSave, isSaving }: SlideOverProps) {
  const [form, setForm] = useState<UpdatePayload>({
    dueDate:        toInputDate(milestone.due_date),
    submissionDate: toInputDate(milestone.submission_date),
    status:         milestone.status,
    buyerComments:  milestone.buyer_comments ?? "",
  });

  const cfg = STATUS_CONFIG[milestone.status];

  // Allowed next statuses based on current
  const VALID_TRANSITIONS: Record<SampleStatus, SampleStatus[]> = {
    pending:                ["pending", "submitted"],
    submitted:              ["submitted", "approved", "approved_with_comments", "rejected"],
    approved:               ["approved"],
    approved_with_comments: ["approved_with_comments"],
    rejected:               ["rejected", "submitted"],
  };
  const allowedStatuses = VALID_TRANSITIONS[milestone.status];

  function handleSave() {
    const updates: Partial<UpdatePayload> = {};
    if (form.dueDate        !== toInputDate(milestone.due_date))        updates.dueDate        = form.dueDate;
    if (form.submissionDate !== toInputDate(milestone.submission_date)) updates.submissionDate = form.submissionDate;
    if (form.status         !== milestone.status)                       updates.status         = form.status;
    if (form.buyerComments  !== (milestone.buyer_comments ?? ""))        updates.buyerComments  = form.buyerComments;

    if (Object.keys(updates).length === 0) {
      toast.info("No changes to save.");
      return;
    }
    onSave(milestone.id, updates);
  }

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40 bg-black/30 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Panel */}
      <div className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b px-6 py-4">
          <div>
            <p className="text-xs font-mono text-muted-foreground uppercase tracking-widest">
              {SAMPLE_LABELS[milestone.sample_type]} Sample
            </p>
            <h2 className="text-lg font-semibold">Edit Milestone</h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-1.5 hover:bg-muted"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Description */}
          <p className="text-sm text-muted-foreground">
            {SAMPLE_DESCRIPTIONS[milestone.sample_type]}
          </p>

          {/* Current status badge */}
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">Current Status:</span>
            <span
              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-semibold ${cfg.color}`}
            >
              {cfg.icon}
              {cfg.label}
            </span>
            {milestone.revision_count > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 text-orange-700 px-2 py-0.5 text-xs font-semibold">
                <RefreshCw className="h-3 w-3" />
                Rev {milestone.revision_count}
              </span>
            )}
          </div>

          {/* Due Date */}
          <div className="space-y-1">
            <label className="text-sm font-medium">Due Date</label>
            <input
              type="date"
              value={form.dueDate}
              onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          {/* Submission Date */}
          <div className="space-y-1">
            <label className="text-sm font-medium">Submission Date</label>
            <input
              type="date"
              value={form.submissionDate}
              onChange={(e) => setForm((f) => ({ ...f, submissionDate: e.target.value }))}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          {/* Status */}
          <div className="space-y-1">
            <label className="text-sm font-medium">Update Status</label>
            <select
              value={form.status}
              onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as SampleStatus }))}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            >
              {allowedStatuses.map((s) => (
                <option key={s} value={s}>
                  {STATUS_CONFIG[s].label}
                </option>
              ))}
            </select>
            {milestone.status === "rejected" && (
              <p className="text-xs text-orange-600 mt-1">
                Changing to Submitted will increment the revision count.
              </p>
            )}
          </div>

          {/* Buyer Comments */}
          <div className="space-y-1">
            <label className="text-sm font-medium">Buyer Comments</label>
            <textarea
              rows={4}
              value={form.buyerComments}
              onChange={(e) => setForm((f) => ({ ...f, buyerComments: e.target.value }))}
              placeholder="Enter buyer's feedback or comments..."
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring resize-none"
            />
          </div>

          {/* Read-only info */}
          <div className="rounded-md bg-muted/40 p-4 space-y-2 text-sm">
            <p className="font-medium text-muted-foreground uppercase text-xs tracking-widest mb-3">
              Record Info
            </p>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Approval Date</span>
              <span className="font-mono">{formatDate(milestone.approval_date)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Last Updated</span>
              <span className="font-mono">{formatDate(milestone.updated_at)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Revisions</span>
              <span className="font-mono">{milestone.revision_count}</span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="border-t px-6 py-4 flex items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={isSaving}>
            {isSaving ? (
              <>
                <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <Save className="h-4 w-4 mr-2" />
                Save Changes
              </>
            )}
          </Button>
        </div>
      </div>
    </>
  );
}

// ─── Stage Card ───────────────────────────────────────────────────────────────

interface StageCardProps {
  milestone: SampleMilestone | undefined;
  type: SampleType;
  index: number;
  totalStages: number;
  onClick: () => void;
  isLocked: boolean; // previous stage not approved yet
}

function StageCard({ milestone, type, index, totalStages, onClick, isLocked }: StageCardProps) {
  const status  = milestone?.status ?? "pending";
  const cfg     = STATUS_CONFIG[status];
  const late    = milestone ? isOverdue(milestone) : false;
  const dayDiff = milestone ? daysFromNow(milestone.due_date) : null;
  const approved = isApproved(status);

  return (
    <div className="flex items-stretch flex-1 min-w-0">
      {/* Card */}
      <button
        onClick={isLocked ? undefined : onClick}
        disabled={isLocked}
        className={`
          relative flex-1 rounded-xl border-2 p-4 text-left transition-all
          ${isLocked
            ? "border-slate-100 bg-slate-50 opacity-50 cursor-not-allowed"
            : "cursor-pointer hover:shadow-md hover:-translate-y-0.5"
          }
          ${approved
            ? "border-emerald-200 bg-emerald-50"
            : late
            ? "border-red-200 bg-red-50"
            : "border-slate-200 bg-white"
          }
        `}
      >
        {/* Stage number */}
        <div className="flex items-center justify-between mb-3">
          <span
            className={`
              flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold
              ${approved
                ? "bg-emerald-500 text-white"
                : late
                ? "bg-red-500 text-white"
                : "bg-slate-200 text-slate-600"
              }
            `}
          >
            {index + 1}
          </span>
          {milestone?.revision_count ? (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-orange-100 text-orange-700 px-1.5 py-0.5 text-[10px] font-bold">
              <RefreshCw className="h-2.5 w-2.5" />
              Rev {milestone.revision_count}
            </span>
          ) : null}
        </div>

        {/* Stage name */}
        <p className="font-semibold text-sm mb-0.5">{SAMPLE_LABELS[type]}</p>
        <p className="text-xs text-muted-foreground mb-3 leading-tight">
          {SAMPLE_DESCRIPTIONS[type].split("—")[1]?.trim()}
        </p>

        {/* Status badge */}
        <span
          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-semibold mb-3 ${cfg.color}`}
        >
          {cfg.icon}
          {cfg.label}
        </span>

        {/* Dates */}
        <div className="space-y-1 text-xs">
          {milestone?.due_date && (
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Due</span>
              <span
                className={`font-mono font-medium ${
                  late ? "text-red-600" : "text-foreground"
                }`}
              >
                {formatDate(milestone.due_date)}
              </span>
            </div>
          )}
          {milestone?.submission_date && (
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Submitted</span>
              <span className="font-mono">{formatDate(milestone.submission_date)}</span>
            </div>
          )}
          {milestone?.approval_date && (
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Approved</span>
              <span className="font-mono text-emerald-700">
                {formatDate(milestone.approval_date)}
              </span>
            </div>
          )}
        </div>

        {/* Days late/early pill */}
        {dayDiff !== null && !approved && milestone?.due_date && (
          <div
            className={`
              mt-3 flex items-center gap-1 text-[10px] font-semibold
              ${dayDiff < 0 ? "text-red-600" : dayDiff <= 3 ? "text-amber-600" : "text-emerald-600"}
            `}
          >
            <CalendarClock className="h-3 w-3" />
            {dayDiff < 0
              ? `${Math.abs(dayDiff)}d overdue`
              : dayDiff === 0
              ? "Due today"
              : `${dayDiff}d remaining`}
          </div>
        )}

        {/* Buyer comments indicator */}
        {milestone?.buyer_comments && (
          <div className="mt-2 flex items-center gap-1 text-[10px] text-muted-foreground">
            <MessageSquare className="h-3 w-3" />
            Has buyer comments
          </div>
        )}

        {/* PP warning */}
        {type === "pp" && !approved && !isLocked && (
          <div className="mt-3 flex items-start gap-1 rounded bg-amber-50 border border-amber-200 px-2 py-1.5 text-[10px] text-amber-700">
            <AlertCircle className="h-3 w-3 mt-0.5 flex-shrink-0" />
            Production cannot start until PP is approved
          </div>
        )}
      </button>

      {/* Connector arrow between cards */}
      {index < totalStages - 1 && (
        <div className="flex items-center px-1.5 flex-shrink-0">
          <ChevronRight
            className={`h-5 w-5 ${
              approved ? "text-emerald-400" : "text-slate-300"
            }`}
          />
        </div>
      )}
    </div>
  );
}

// ─── Summary Row ──────────────────────────────────────────────────────────────

function SummaryRow({ milestones, shipDate }: { milestones: SampleMilestone[]; shipDate: string | null }) {
  const total    = 4;
  const approved = milestones.filter((m) => isApproved(m.status)).length;
  const overdue  = milestones.filter(isOverdue).length;
  const shipDays = daysFromNow(shipDate);

  return (
    <div className="flex flex-wrap items-center gap-3 mt-4 px-1">
      {/* Progress */}
      <div className="flex items-center gap-2">
        <div className="h-2 w-24 rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all"
            style={{ width: `${(approved / total) * 100}%` }}
          />
        </div>
        <span className="text-sm font-medium text-muted-foreground">
          {approved}/{total} approved
        </span>
      </div>

      {/* Overdue alert */}
      {overdue > 0 && (
        <span className="inline-flex items-center gap-1 rounded-full bg-red-100 border border-red-200 px-2.5 py-0.5 text-xs font-semibold text-red-700">
          <AlertCircle className="h-3 w-3" />
          {overdue} sample{overdue > 1 ? "s" : ""} overdue
        </span>
      )}

      {/* Ship date countdown */}
      {shipDays !== null && (
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold border ${
            shipDays < 0
              ? "bg-red-100 text-red-700 border-red-200"
              : shipDays <= 14
              ? "bg-amber-100 text-amber-700 border-amber-200"
              : "bg-slate-100 text-slate-600 border-slate-200"
          }`}
        >
          <CalendarClock className="h-3 w-3" />
          {shipDays < 0
            ? `Ship date passed ${Math.abs(shipDays)}d ago`
            : shipDays === 0
            ? "Ship date: today"
            : `${shipDays}d to ship date`}
        </span>
      )}
    </div>
  );
}

// ─── Main SampleTimeline Component ───────────────────────────────────────────

export default function SampleTimeline({ line, orderId, onUpdate }: SampleTimelineProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const queryClient             = useQueryClient();

  const TYPES: SampleType[] = ["proto", "fit", "pp", "top"];

  const getMilestone = (type: SampleType) =>
    line.milestones.find((m) => m.sample_type === type);

  // A stage is locked if the previous stage is not yet approved
  function isLocked(type: SampleType): boolean {
    const idx = TYPES.indexOf(type);
    if (idx === 0) return false;
    const prev = getMilestone(TYPES[idx - 1]);
    return !prev || !isApproved(prev.status);
  }

  const activeMilestone = activeId
    ? line.milestones.find((m) => m.id === activeId) ?? null
    : null;

  // ── Mutation ────────────────────────────────────────────────
  const { mutate: saveSample, isPending: isSaving } = useMutation({
    mutationFn: async ({
      id,
      updates,
    }: {
      id: string;
      updates: Partial<UpdatePayload>;
    }) => {
      const res  = await fetch(`/api/samples/${id}`, {
        method:      "PUT",
        headers:     { "Content-Type": "application/json" },
        credentials: "include",
        body:        JSON.stringify(updates),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message ?? "Save failed");
      return json.data;
    },
    onSuccess: () => {
      toast.success("Sample updated successfully");
      setActiveId(null);
      queryClient.invalidateQueries({ queryKey: ["samples", orderId] });
      onUpdate?.();
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  const handleSave = useCallback(
    (id: string, updates: Partial<UpdatePayload>) => {
      saveSample({ id, updates });
    },
    [saveSample]
  );

  return (
    <div className="relative">
      {/* Timeline cards */}
      <div className="flex items-stretch gap-0">
        {TYPES.map((type, i) => {
          const m = getMilestone(type);
          return (
            <StageCard
              key={type}
              type={type}
              milestone={m}
              index={i}
              totalStages={TYPES.length}
              onClick={() => {
                if (m) setActiveId(m.id);
              }}
              isLocked={isLocked(type)}
            />
          );
        })}
      </div>

      {/* Summary row */}
      <SummaryRow milestones={line.milestones} shipDate={line.shipDate} />

      {/* SlideOver panel */}
      {activeMilestone && (
        <SlideOver
          milestone={activeMilestone}
          onClose={() => setActiveId(null)}
          onSave={handleSave}
          isSaving={isSaving}
        />
      )}
    </div>
  );
}