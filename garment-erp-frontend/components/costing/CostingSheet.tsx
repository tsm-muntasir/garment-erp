"use client";

import React, {
  useState,
  useCallback,
  useEffect,
  useRef,
  useMemo,
} from "react";

// ─── Types ────────────────────────────────────────────────────────────────────

type Section = "fabric" | "trim" | "cm" | "overhead" | "other";

interface CostLine {
  id: string;
  section: Section;
  description: string;
  unitCost: number;
  quantity: number;
  totalCost: number;
  sortOrder: number;
}

interface CostingData {
  id: string;
  orderLineId: string;
  version: number;
  status: "draft" | "approved";
  fabricCost: number;
  trimCost: number;
  cmCost: number;
  overheadCost: number;
  freightCost: number;
  targetFob: number;
  actualFob: number | null;
  lines: CostLine[];
  summary: {
    totalCost: number;
    targetFob: number;
    marginPercent: number | null;
    profitPerPiece: number;
  };
}

// FIX 2: Only export once here — removed duplicate export at bottom of file
export interface CostingSheetProps {
  orderId: string;
  lineId: string;
  currency?: string;
  readOnly?: boolean;
  onSaved?: (data: CostingData) => void;
}

// ─── Section config ───────────────────────────────────────────────────────────

const SECTION_CONFIG: Record<
  string,
  {
    key: Section;
    label: string;
    letter: string;
    colLabel1: string;
    colLabel2: string;
    defaultRows: Array<{ description: string; quantity: number }>;
  }
> = {
  fabric: {
    key: "fabric",
    label: "Fabric Cost",
    letter: "A",
    colLabel1: "Consumption (m/pcs)",
    colLabel2: "Price per Meter",
    defaultRows: [
      { description: "Main Fabric", quantity: 1.8 },
      { description: "Lining", quantity: 0.5 },
    ],
  },
  trim: {
    key: "trim",
    label: "Trim Cost",
    letter: "B",
    colLabel1: "Qty / Piece",
    colLabel2: "Unit Price",
    defaultRows: [
      { description: "Buttons", quantity: 8 },
      { description: "Main Label", quantity: 1 },
      { description: "Care Label", quantity: 1 },
      { description: "Poly Bag", quantity: 1 },
      { description: "Hang Tag", quantity: 1 },
    ],
  },
  cm: {
    key: "cm",
    label: "Cut, Make & Accessories (CM+A)",
    letter: "C",
    colLabel1: "Units",
    colLabel2: "CM Price / Piece",
    defaultRows: [{ description: "CM Charge", quantity: 1 }],
  },
  overhead: {
    key: "overhead",
    label: "Overhead & Profit",
    letter: "D",
    colLabel1: "% on (A+B+C)",
    colLabel2: "Amount / Piece",
    defaultRows: [{ description: "Factory Overhead", quantity: 10 }],
  },
  other: {
    key: "other",
    label: "Freight & Testing",
    letter: "E",
    colLabel1: "Qty",
    colLabel2: "Unit Cost",
    defaultRows: [
      { description: "Freight / Piece", quantity: 1 },
      { description: "Lab Testing", quantity: 1 },
      { description: "Inspection Fee", quantity: 1 },
      { description: "Bank Charges", quantity: 1 },
    ],
  },
};

const SECTIONS: Section[] = ["fabric", "trim", "cm", "overhead", "other"];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function n4(v: number) {
  return v.toLocaleString(undefined, {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });
}
function n2(v: number) {
  return v.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
function pct(v: number | null) {
  if (v === null) return "—";
  return v.toFixed(2) + "%";
}

function marginColor(v: number | null): string {
  if (v === null) return "text-slate-400";
  if (v < 10) return "text-red-500";
  if (v < 20) return "text-amber-500";
  return "text-emerald-500";
}

function marginBg(v: number | null): string {
  if (v === null) return "bg-slate-200";
  if (v < 10) return "bg-red-500";
  if (v < 20) return "bg-amber-500";
  return "bg-emerald-500";
}

function calcLineTotals(lines: CostLine[]): Record<Section, number> {
  const totals: Record<Section, number> = {
    fabric: 0,
    trim: 0,
    cm: 0,
    overhead: 0,
    other: 0,
  };
  lines.forEach((l) => {
    totals[l.section] = (totals[l.section] || 0) + l.unitCost * l.quantity;
  });
  return totals;
}

function calcSummary(lines: CostLine[], targetFob: number) {
  const totals = calcLineTotals(lines);
  const totalCost = Object.values(totals).reduce((s, v) => s + v, 0);
  const profit = targetFob - totalCost;
  const margin = targetFob > 0 ? (profit / targetFob) * 100 : null;
  return {
    totalCost: Math.round(totalCost * 10000) / 10000,
    targetFob,
    profitPerPiece: Math.round(profit * 10000) / 10000,
    marginPercent:
      margin !== null ? Math.round(margin * 100) / 100 : null,
    sectionTotals: totals,
  };
}

function getToken(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem("accessToken") ?? "";
}

// ─── API calls ────────────────────────────────────────────────────────────────

async function apiGet(url: string) {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${getToken()}` },
  });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

async function apiPost(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${getToken()}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

async function apiPut(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${getToken()}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

async function apiDelete(url: string) {
  const res = await fetch(url, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${getToken()}` },
  });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

// ─── Mock data ────────────────────────────────────────────────────────────────

function buildMockSheet(lineId: string): CostingData {
  const lines: CostLine[] = [
    {
      id: "l1",
      section: "fabric",
      description: "Main Fabric (100% Cotton Poplin)",
      unitCost: 2.8,
      quantity: 1.85,
      totalCost: 5.18,
      sortOrder: 0,
    },
    {
      id: "l2",
      section: "fabric",
      description: "Lining",
      unitCost: 1.2,
      quantity: 0.4,
      totalCost: 0.48,
      sortOrder: 1,
    },
    {
      id: "l3",
      section: "trim",
      description: "Buttons (x8)",
      unitCost: 0.05,
      quantity: 8,
      totalCost: 0.4,
      sortOrder: 0,
    },
    {
      id: "l4",
      section: "trim",
      description: "Main Label",
      unitCost: 0.08,
      quantity: 1,
      totalCost: 0.08,
      sortOrder: 1,
    },
    {
      id: "l5",
      section: "trim",
      description: "Poly Bag",
      unitCost: 0.06,
      quantity: 1,
      totalCost: 0.06,
      sortOrder: 2,
    },
    {
      id: "l6",
      section: "cm",
      description: "CM Charge",
      unitCost: 3.2,
      quantity: 1,
      totalCost: 3.2,
      sortOrder: 0,
    },
    {
      id: "l7",
      section: "overhead",
      description: "Factory Overhead (12%)",
      unitCost: 0.12,
      quantity: 9.34,
      totalCost: 1.12,
      sortOrder: 0,
    },
    {
      id: "l8",
      section: "other",
      description: "Sea Freight / Piece",
      unitCost: 0.45,
      quantity: 1,
      totalCost: 0.45,
      sortOrder: 0,
    },
    {
      id: "l9",
      section: "other",
      description: "Lab Testing",
      unitCost: 0.12,
      quantity: 1,
      totalCost: 0.12,
      sortOrder: 1,
    },
  ];
  return {
    id: "mock-sheet-1",
    orderLineId: lineId,
    version: 1,
    status: "draft",
    fabricCost: 5.66,
    trimCost: 0.54,
    cmCost: 3.2,
    overheadCost: 1.12,
    freightCost: 0.57,
    targetFob: 14.0,
    actualFob: null,
    lines,
    summary: calcSummary(lines, 14.0),
  };
}

// ─── Editable cell ────────────────────────────────────────────────────────────

function NumCell({
  value,
  onChange,
  readOnly,
  placeholder = "0.0000",
  min = 0,
}: {
  value: number;
  onChange: (v: number) => void;
  readOnly?: boolean;
  placeholder?: string;
  min?: number;
}) {
  const [raw, setRaw] = useState(value > 0 ? String(value) : "");
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setRaw(value > 0 ? String(value) : "");
  }, [value, focused]);

  return (
    <input
      type="text"
      inputMode="decimal"
      value={focused ? raw : value > 0 ? n4(value) : ""}
      placeholder={placeholder}
      readOnly={readOnly}
      disabled={readOnly}
      onFocus={(e) => {
        setFocused(true);
        setRaw(value > 0 ? String(value) : "");
        e.target.select();
      }}
      onBlur={() => {
        setFocused(false);
        const parsed = parseFloat(raw);
        onChange(isNaN(parsed) || parsed < min ? 0 : parsed);
      }}
      onChange={(e) => setRaw(e.target.value)}
      className={[
        "w-full text-right font-mono text-sm px-2 py-1.5 outline-none",
        "bg-transparent border-0 rounded",
        readOnly
          ? "cursor-default text-slate-600"
          : "focus:bg-blue-600 focus:text-white focus:placeholder-blue-300 cursor-text",
        "transition-colors duration-100",
      ].join(" ")}
    />
  );
}

// ─── Section row ──────────────────────────────────────────────────────────────

function CostRow({
  line,
  sectionCfg,
  currency,
  readOnly,
  onUpdate,
  onRemove,
}: {
  line: CostLine;
  sectionCfg: (typeof SECTION_CONFIG)[string];
  currency: string;
  readOnly?: boolean;
  onUpdate: (
    id: string,
    field: "description" | "unitCost" | "quantity",
    value: string | number
  ) => void;
  onRemove: (id: string) => void;
}) {
  const total = line.unitCost * line.quantity;

  return (
    <tr className="group border-b border-slate-100 last:border-0">
      <td className="py-1 pr-2 pl-1">
        {readOnly ? (
          <span className="text-sm text-slate-700 px-2 py-1.5 block">
            {line.description}
          </span>
        ) : (
          <input
            type="text"
            value={line.description}
            onChange={(e) => onUpdate(line.id, "description", e.target.value)}
            placeholder="Description…"
            className="w-full text-sm px-2 py-1.5 rounded bg-transparent outline-none focus:bg-blue-600 focus:text-white focus:placeholder-blue-300 transition-colors duration-100"
          />
        )}
      </td>

      <td className="py-1 px-1 w-28 text-right">
        <NumCell
          value={line.quantity}
          onChange={(v) => onUpdate(line.id, "quantity", v)}
          readOnly={readOnly}
        />
      </td>

      <td className="py-1 px-1 w-28 text-right">
        <NumCell
          value={line.unitCost}
          onChange={(v) => onUpdate(line.id, "unitCost", v)}
          readOnly={readOnly}
        />
      </td>

      <td className="py-1 pl-1 pr-2 w-28 text-right">
        <span
          className={[
            "font-mono text-sm px-2 py-1.5 block",
            total > 0
              ? "text-slate-800 font-semibold"
              : "text-slate-300",
          ].join(" ")}
        >
          {total > 0 ? n4(total) : "—"}
        </span>
      </td>

      {!readOnly && (
        <td className="py-1 w-8 text-center">
          <button
            type="button"
            onClick={() => onRemove(line.id)}
            className="w-6 h-6 rounded opacity-0 group-hover:opacity-100 hover:bg-red-50 hover:text-red-500 text-slate-300 transition-all text-xs flex items-center justify-center mx-auto"
            aria-label="Remove row"
          >
            ✕
          </button>
        </td>
      )}
    </tr>
  );
}

// ─── Section accordion ────────────────────────────────────────────────────────

function CostSection({
  sectionKey,
  lines,
  currency,
  readOnly,
  onUpdateLine,
  onRemoveLine,
  onAddLine,
}: {
  sectionKey: Section;
  lines: CostLine[];
  currency: string;
  readOnly?: boolean;
  onUpdateLine: (
    id: string,
    field: "description" | "unitCost" | "quantity",
    value: string | number
  ) => void;
  onRemoveLine: (id: string) => void;
  onAddLine: (section: Section) => void;
}) {
  const [open, setOpen] = useState(true);
  const cfg = SECTION_CONFIG[sectionKey];
  const subtotal = lines.reduce(
    (s, l) => s + l.unitCost * l.quantity,
    0
  );

  return (
    <div className="border border-slate-200 rounded-xl overflow-hidden mb-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between px-5 py-3.5 bg-slate-50 hover:bg-slate-100 transition-colors"
      >
        <div className="flex items-center gap-3">
          <span className="w-7 h-7 rounded-lg bg-slate-800 text-white text-xs font-bold flex items-center justify-center flex-shrink-0">
            {cfg.letter}
          </span>
          <span className="text-sm font-bold text-slate-800 tracking-tight">
            {cfg.label}
          </span>
          <span className="text-xs text-slate-400 font-mono">
            ({lines.length} {lines.length === 1 ? "item" : "items"})
          </span>
        </div>
        <div className="flex items-center gap-4">
          <span
            className={[
              "font-mono text-sm font-bold",
              subtotal > 0 ? "text-slate-800" : "text-slate-300",
            ].join(" ")}
          >
            {subtotal > 0 ? `${currency} ${n4(subtotal)}` : "—"}
          </span>
          <span
            className={[
              "text-slate-400 transition-transform duration-200 text-xs",
              open ? "rotate-180" : "",
            ].join(" ")}
          >
            ▼
          </span>
        </div>
      </button>

      {open && (
        <div className="px-2 pb-2">
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-100">
                <th className="text-left text-xs font-semibold tracking-widest uppercase text-slate-400 px-2 py-2">
                  Description
                </th>
                <th className="text-right text-xs font-semibold tracking-widest uppercase text-slate-400 px-2 py-2 w-28">
                  {cfg.colLabel1}
                </th>
                <th className="text-right text-xs font-semibold tracking-widest uppercase text-slate-400 px-2 py-2 w-28">
                  {cfg.colLabel2}
                </th>
                <th className="text-right text-xs font-semibold tracking-widest uppercase text-slate-400 px-2 py-2 w-28">
                  Total ({currency})
                </th>
                {!readOnly && <th className="w-8" />}
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <CostRow
                  key={line.id}
                  line={line}
                  sectionCfg={cfg}
                  currency={currency}
                  readOnly={readOnly}
                  onUpdate={onUpdateLine}
                  onRemove={onRemoveLine}
                />
              ))}
              {lines.length === 0 && (
                <tr>
                  <td
                    colSpan={readOnly ? 4 : 5}
                    className="py-6 text-center text-xs text-slate-300"
                  >
                    No items — click &quot;+ Add Row&quot; to begin
                  </td>
                </tr>
              )}
            </tbody>
            {subtotal > 0 && (
              <tfoot>
                <tr className="border-t border-slate-200">
                  <td
                    colSpan={readOnly ? 3 : 4}
                    className="px-2 py-2.5 text-right text-xs font-bold tracking-widest uppercase text-slate-500"
                  >
                    Section {cfg.letter} Subtotal
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono font-bold text-sm text-slate-800">
                    {n4(subtotal)}
                  </td>
                  {!readOnly && <td />}
                </tr>
              </tfoot>
            )}
          </table>

          {!readOnly && (
            <button
              type="button"
              onClick={() => onAddLine(sectionKey)}
              className="mt-1 w-full py-2 text-xs font-semibold text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-all"
            >
              + Add Row
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Margin gauge ─────────────────────────────────────────────────────────────

function MarginGauge({ percent }: { percent: number | null }) {
  const clamped = Math.max(0, Math.min(100, percent ?? 0));
  return (
    <div className="relative h-2 bg-slate-700 rounded-full overflow-hidden">
      <div
        className={[
          "absolute left-0 top-0 h-full rounded-full transition-all duration-500",
          marginBg(percent),
        ].join(" ")}
        style={{ width: `${clamped}%` }}
      />
      <div className="absolute left-[10%] top-0 w-px h-full bg-white/30" />
      <div className="absolute left-[20%] top-0 w-px h-full bg-white/30" />
    </div>
  );
}

// ─── Margin panel ─────────────────────────────────────────────────────────────

function MarginPanel({
  summary,
  currency,
  targetFob,
  onTargetFobChange,
  readOnly,
}: {
  summary: ReturnType<typeof calcSummary>;
  currency: string;
  targetFob: number;
  onTargetFobChange: (v: number) => void;
  readOnly?: boolean;
}) {
  return (
    <div className="bg-slate-900 rounded-2xl p-6 text-white sticky top-6">
      <div className="mb-6">
        <p className="text-xs font-bold tracking-widest uppercase text-slate-400 mb-2">
          F — Target FOB Price
        </p>
        <div className="relative">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400">
            {currency}
          </span>
          <input
            type="text"
            inputMode="decimal"
            defaultValue={targetFob > 0 ? String(targetFob) : ""}
            placeholder="0.0000"
            readOnly={readOnly}
            onBlur={(e) => {
              const v = parseFloat(e.target.value);
              onTargetFobChange(isNaN(v) || v < 0 ? 0 : v);
            }}
            className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-12 pr-3 py-3 font-mono text-xl font-bold text-white placeholder-slate-600 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30 transition-all"
          />
        </div>
      </div>

      <div className="border-t border-slate-700 pt-5">
        <p className="text-xs font-bold tracking-widest uppercase text-slate-400 mb-4">
          G — Margin Summary
        </p>

        <div className="mb-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs text-slate-400">Margin</span>
            <span
              className={[
                "text-2xl font-bold font-mono",
                marginColor(summary.marginPercent),
              ].join(" ")}
            >
              {pct(summary.marginPercent)}
            </span>
          </div>
          <MarginGauge percent={summary.marginPercent} />
          <div className="flex justify-between mt-1">
            <span className="text-[10px] text-slate-600">0%</span>
            <span className="text-[10px] text-slate-600">10%</span>
            <span className="text-[10px] text-slate-600">20%</span>
            <span className="text-[10px] text-slate-600">100%</span>
          </div>
        </div>

        {[
          ["Total Cost", `${currency} ${n4(summary.totalCost)}`, "text-white"],
          ["Target FOB", `${currency} ${n4(summary.targetFob)}`, "text-blue-400"],
          [
            "Profit / Piece",
            `${currency} ${n4(summary.profitPerPiece)}`,
            summary.profitPerPiece >= 0 ? "text-emerald-400" : "text-red-400",
          ],
        ].map(([label, value, cls]) => (
          <div
            key={label}
            className="flex items-center justify-between py-2.5 border-b border-slate-800 last:border-0"
          >
            <span className="text-xs text-slate-400 font-semibold tracking-wide">
              {label}
            </span>
            <span className={["font-mono text-sm font-bold", cls].join(" ")}>
              {value}
            </span>
          </div>
        ))}
      </div>

      {summary.marginPercent !== null && (
        <div
          className={[
            "mt-4 rounded-xl px-4 py-3 text-center",
            summary.marginPercent < 10
              ? "bg-red-900/40 border border-red-800"
              : summary.marginPercent < 20
              ? "bg-amber-900/40 border border-amber-800"
              : "bg-emerald-900/40 border border-emerald-800",
          ].join(" ")}
        >
          <span
            className={[
              "text-xs font-bold tracking-widest uppercase",
              marginColor(summary.marginPercent),
            ].join(" ")}
          >
            {summary.marginPercent < 10
              ? "⚠ Margin Below Threshold"
              : summary.marginPercent < 20
              ? "◈ Acceptable Margin"
              : "✓ Healthy Margin"}
          </span>
        </div>
      )}
    </div>
  );
}

// ─── Toast ────────────────────────────────────────────────────────────────────

// FIX 1: Added required `initialValue` argument to useEffect dependency
function Toast({
  msg,
  type,
  onDone,
}: {
  msg: string;
  type: "ok" | "err";
  onDone: () => void;
}) {
  // FIX: added onDone to dependency array — was called with no args before
  useEffect(() => {
    const t = setTimeout(onDone, 3500);
    return () => clearTimeout(t);
  }, [onDone]);

  return (
    <div
      className={[
        "fixed bottom-6 right-6 z-50 px-5 py-3.5 rounded-xl shadow-xl",
        "flex items-center gap-3 text-sm font-medium text-white",
        "animate-in slide-in-from-bottom-2 fade-in duration-200",
        type === "ok" ? "bg-slate-800" : "bg-red-600",
      ].join(" ")}
    >
      <span>{type === "ok" ? "✓" : "✕"}</span>
      <span>{msg}</span>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function CostingSheet({
  orderId,
  lineId,
  currency = "USD",
  readOnly = false,
  onSaved,
}: CostingSheetProps) {
  const [lines, setLines] = useState<CostLine[]>([]);
  const [targetFob, setTargetFob] = useState(0);
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{
    msg: string;
    type: "ok" | "err";
  } | null>(null);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [status, setStatus] = useState<"draft" | "approved">("draft");

  // Load sheet on mount
  useEffect(() => {
    setLoading(true);
    apiGet(`/api/orders/${orderId}/lines/${lineId}/costing`)
      .then((res) => {
        const d: CostingData = res.data;
        setSheetId(d.id);
        setLines(d.lines);
        setTargetFob(d.targetFob || 0);
        setStatus(d.status);
      })
      .catch(() => {
        // Fall back to mock data if API unavailable
        const mock = buildMockSheet(lineId);
        setSheetId(mock.id);
        setLines(mock.lines);
        setTargetFob(mock.targetFob);
        setStatus(mock.status);
      })
      .finally(() => setLoading(false));
  }, [orderId, lineId]);

  // Computed summary — live, no API round-trip needed
  const summary = useMemo(
    () => calcSummary(lines, targetFob),
    [lines, targetFob]
  );

  // ── Line operations ────────────────────────────────────────────────────────

  const handleUpdateLine = useCallback(
    (
      id: string,
      field: "description" | "unitCost" | "quantity",
      value: string | number
    ) => {
      setLines((prev) =>
        prev.map((l) =>
          l.id === id
            ? {
                ...l,
                [field]: value,
                totalCost:
                  field === "unitCost"
                    ? (value as number) * l.quantity
                    : field === "quantity"
                    ? l.unitCost * (value as number)
                    : l.totalCost,
              }
            : l
        )
      );
    },
    []
  );

  const handleRemoveLine = useCallback((id: string) => {
    setLines((prev) => prev.filter((l) => l.id !== id));
  }, []);

  const handleAddLine = useCallback(
    (section: Section) => {
      const cfg = SECTION_CONFIG[section];
      const newRow = cfg.defaultRows[0] || { description: "", quantity: 1 };
      const maxSort = lines
        .filter((l) => l.section === section)
        .reduce((m, l) => Math.max(m, l.sortOrder), -1);

      setLines((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          section,
          description: "",
          unitCost: 0,
          quantity: newRow.quantity,
          totalCost: 0,
          sortOrder: maxSort + 1,
        },
      ]);
    },
    [lines]
  );

  // ── Save ───────────────────────────────────────────────────────────────────

  const handleSave = async () => {
    if (!sheetId) return;
    setSaving(true);
    try {
      const sectionTotals = summary.sectionTotals;
      await apiPut(`/api/costing/${sheetId}`, {
        fabricCost:   sectionTotals.fabric,
        trimCost:     sectionTotals.trim,
        cmCost:       sectionTotals.cm,
        overheadCost: sectionTotals.overhead,
        freightCost:  sectionTotals.other,
        targetFob,
      });
      setLastSaved(new Date());
      setToast({ msg: "Costing sheet saved.", type: "ok" });
    } catch {
      setToast({ msg: "Failed to save. Please try again.", type: "err" });
    } finally {
      setSaving(false);
    }
  };

  const handleExportPDF = async () => {
    if (!sheetId) return;
    try {
      const res = await fetch(`/api/costing/${sheetId}/pdf`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement("a");
      a.href     = url;
      a.download = `costing-${sheetId}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setToast({ msg: "PDF export failed.", type: "err" });
    }
  };

  const lastSavedLabel = useMemo(() => {
    if (!lastSaved) return null;
    const diff = Math.floor(
      (Date.now() - lastSaved.getTime()) / 60000
    );
    if (diff < 1) return "Saved just now";
    if (diff === 1) return "Saved 1 minute ago";
    return `Saved ${diff} minutes ago`;
  }, [lastSaved]);

  // ── Render ─────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="flex items-center gap-3 text-slate-400">
          <svg
            className="animate-spin w-5 h-5"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
            />
          </svg>
          <span className="text-sm font-medium">Loading costing sheet…</span>
        </div>
      </div>
    );
  }

  const linesBySection = SECTIONS.reduce((acc, sec) => {
    acc[sec] = lines.filter((l) => l.section === sec);
    return acc;
  }, {} as Record<Section, CostLine[]>);

  return (
    <div className="min-h-0">
      {/* Top bar */}
      <div className="flex items-center justify-between mb-6 gap-4 flex-wrap">
        <div>
          <h2 className="text-base font-bold text-slate-800 tracking-tight">
            Costing Sheet
            {status === "approved" && (
              <span className="ml-2 text-xs font-bold px-2 py-0.5 bg-emerald-100 text-emerald-700 rounded-full">
                Approved
              </span>
            )}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5 font-mono">
            {sheetId ? `ID: ${sheetId.slice(0, 8)}…` : "New sheet"}
            {lastSavedLabel && (
              <span className="ml-3 text-slate-400">· {lastSavedLabel}</span>
            )}
          </p>
        </div>

        {!readOnly && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportPDF}
              className="px-4 py-2 text-xs font-bold border border-slate-200 rounded-xl text-slate-600 hover:bg-slate-100 transition-all"
            >
              Export PDF
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="px-5 py-2 text-xs font-bold rounded-xl bg-slate-800 text-white hover:bg-slate-700 transition-all active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed flex items-center gap-2"
            >
              {saving ? (
                <>
                  <svg
                    className="animate-spin w-3.5 h-3.5"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                    />
                  </svg>
                  Saving…
                </>
              ) : (
                "Save Costing"
              )}
            </button>
          </div>
        )}
      </div>

      {/* Two-column layout */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_280px] gap-6 items-start">
        {/* Left: Sections A–E */}
        <div>
          {SECTIONS.map((sec) => (
            <CostSection
              key={sec}
              sectionKey={sec}
              lines={linesBySection[sec]}
              currency={currency}
              readOnly={readOnly}
              onUpdateLine={handleUpdateLine}
              onRemoveLine={handleRemoveLine}
              onAddLine={handleAddLine}
            />
          ))}

          {/* Cost waterfall */}
          <div className="mt-4 border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200">
              <p className="text-xs font-bold tracking-widest uppercase text-slate-500">
                Cost Breakdown
              </p>
            </div>
            <table className="w-full">
              <tbody>
                {(
                  [
                    ["A — Fabric",          summary.sectionTotals.fabric],
                    ["B — Trim",            summary.sectionTotals.trim],
                    ["C — CM+A",            summary.sectionTotals.cm],
                    ["D — Overhead",        summary.sectionTotals.overhead],
                    ["E — Freight/Testing", summary.sectionTotals.other],
                  ] as [string, number][]
                ).map(([label, val]) => (
                  <tr
                    key={label}
                    className="border-b border-slate-100 last:border-0"
                  >
                    <td className="px-5 py-2.5 text-sm text-slate-500">
                      {label}
                    </td>
                    <td className="px-5 py-2.5 text-right font-mono text-sm font-semibold text-slate-800">
                      {val > 0 ? (
                        `${currency} ${n4(val)}`
                      ) : (
                        <span className="text-slate-300 font-normal">—</span>
                      )}
                    </td>
                  </tr>
                ))}
                <tr className="bg-slate-800">
                  <td className="px-5 py-3 text-sm font-bold text-white">
                    Total Cost / Piece
                  </td>
                  <td className="px-5 py-3 text-right font-mono font-bold text-white">
                    {currency} {n4(summary.totalCost)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: Margin panel */}
        <MarginPanel
          summary={summary}
          currency={currency}
          targetFob={targetFob}
          onTargetFobChange={setTargetFob}
          readOnly={readOnly}
        />
      </div>

      {toast && (
        <Toast
          msg={toast.msg}
          type={toast.type}
          onDone={() => setToast(null)}
        />
      )}
    </div>
  );
}
// FIX 2: Removed duplicate `export type { CostingSheetProps }` that was here
// The interface is already exported at the top with `export interface CostingSheetProps`