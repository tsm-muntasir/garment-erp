"use client";

import React, { useState, useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import SizeColorMatrix from "@/components/orders/SizeColorMatrix";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Buyer {
  id: string;
  buyerCode: string;
  companyName: string;
  currency?: string;
  paymentTerms?: string;
}

interface Style {
  id: string;
  styleCode: string;
  styleName: string;
  category: string;
}

interface Colorway {
  id: string;
  colorName: string;
  colorCode?: string;
}

interface SizeSet {
  id: string;
  name: string;
  sizes: string[];
}

interface OrderLine {
  id: string; // local id
  styleId: string;
  styleCode: string;
  styleName: string;
  colorId: string;
  colorName: string;
  colorHex?: string;
  sizeSetId: string;
  sizeSetName: string;
  sizes: string[];
  unitPrice: string;
  matrix: Record<string, Record<string, number>>; // value[colorId][size] = qty
}

interface OrderHeader {
  buyerId: string;
  poNumber: string;
  orderDate: string;
  shipDate: string;
  paymentTerms: string;
  shipmentTerms: string;
  destinationCountry: string;
  currency: string;
  notes: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const PAYMENT_TERMS  = ["TT", "LC", "DP"];
const SHIPMENT_TERMS = ["FOB", "CIF", "CNF", "EXW"];
const CURRENCIES     = ["USD", "EUR", "GBP", "BDT"];
const COUNTRIES = [
  { code: "BD", name: "Bangladesh" },
  { code: "US", name: "United States" },
  { code: "GB", name: "United Kingdom" },
  { code: "DE", name: "Germany" },
  { code: "FR", name: "France" },
  { code: "CN", name: "China" },
  { code: "IN", name: "India" },
  { code: "VN", name: "Vietnam" },
  { code: "TR", name: "Turkey" },
  { code: "IT", name: "Italy" },
];

const STEPS = [
  { n: 1, label: "Order Details" },
  { n: 2, label: "Styles & Quantities" },
  { n: 3, label: "Review & Confirm" },
];

const today = new Date().toISOString().split("T")[0];

// ─── Mock data fetcher (replace with real API calls) ──────────────────────────

async function fetchBuyers(tenantToken: string): Promise<Buyer[]> {
  try {
    const res = await fetch("/api/buyers?limit=100", {
      headers: { Authorization: `Bearer ${tenantToken}` },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data.data?.buyers ?? [];
  } catch {
    // Return mock data if API not available
    return [
      { id: "b1", buyerCode: "BUY-0001", companyName: "H&M Group", currency: "USD", paymentTerms: "TT" },
      { id: "b2", buyerCode: "BUY-0002", companyName: "Zara International", currency: "EUR", paymentTerms: "LC" },
      { id: "b3", buyerCode: "BUY-0003", companyName: "Next PLC", currency: "GBP", paymentTerms: "TT" },
    ];
  }
}

async function fetchStyles(tenantToken: string): Promise<Style[]> {
  try {
    const res = await fetch("/api/styles?status=active&limit=100", {
      headers: { Authorization: `Bearer ${tenantToken}` },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data.data?.styles ?? [];
  } catch {
    return [
      { id: "s1", styleCode: "ST-2025-0001", styleName: "Men's Slim Fit Shirt", category: "woven" },
      { id: "s2", styleCode: "ST-2025-0002", styleName: "Women's Polo Tee", category: "knit" },
      { id: "s3", styleCode: "ST-2025-0003", styleName: "Kids Denim Jacket", category: "woven" },
    ];
  }
}

async function fetchColorsForStyle(styleId: string, tenantToken: string): Promise<Colorway[]> {
  try {
    const res = await fetch(`/api/styles/${styleId}`, {
      headers: { Authorization: `Bearer ${tenantToken}` },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data.data?.colorways ?? [];
  } catch {
    return [
      { id: "c1", colorName: "Navy Blue",   colorCode: "#1e3a5f" },
      { id: "c2", colorName: "Cream White", colorCode: "#f5f0e8" },
      { id: "c3", colorName: "Charcoal",    colorCode: "#36454f" },
    ];
  }
}

async function fetchSizeSets(tenantToken: string): Promise<SizeSet[]> {
  try {
    const res = await fetch("/api/size-sets?limit=50", {
      headers: { Authorization: `Bearer ${tenantToken}` },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data.data?.sizeSets ?? [];
  } catch {
    return [
      { id: "ss1", name: "Standard US",  sizes: ["XS","S","M","L","XL","XXL"] },
      { id: "ss2", name: "EU Standard",  sizes: ["36","38","40","42","44","46"] },
      { id: "ss3", name: "Kids 4-14Y",   sizes: ["4Y","6Y","8Y","10Y","12Y","14Y"] },
    ];
  }
}

// ─── Token helper ──────────────────────────────────────────────────────────────

function getToken(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem("accessToken") ?? "";
}

// ─── Step 1 component ─────────────────────────────────────────────────────────

function Step1({
  header,
  setHeader,
  buyers,
  errors,
}: {
  header: OrderHeader;
  setHeader: (h: OrderHeader) => void;
  buyers: Buyer[];
  errors: Record<string, string>;
}) {
  const set = (key: keyof OrderHeader) => (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => setHeader({ ...header, [key]: e.target.value });

  // Auto-fill currency/terms from buyer
  const handleBuyerChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const buyer = buyers.find(b => b.id === e.target.value);
    setHeader({
      ...header,
      buyerId:      e.target.value,
      currency:     buyer?.currency     || header.currency,
      paymentTerms: buyer?.paymentTerms || header.paymentTerms,
    });
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5">

      {/* Buyer */}
      <div className="md:col-span-2">
        <Field label="Buyer" required error={errors.buyerId}>
          <select
            value={header.buyerId}
            onChange={handleBuyerChange}
            className={inputCls(!!errors.buyerId)}
          >
            <option value="">Select buyer…</option>
            {buyers.map(b => (
              <option key={b.id} value={b.id}>
                {b.buyerCode} — {b.companyName}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {/* Buyer PO Number */}
      <Field label="Buyer PO Number" error={errors.poNumber}>
        <input
          type="text"
          value={header.poNumber}
          onChange={set("poNumber")}
          placeholder="e.g. HM-2025-78432"
          className={inputCls(false)}
        />
      </Field>

      {/* Order Date */}
      <Field label="Order Date" error={errors.orderDate}>
        <input
          type="date"
          value={header.orderDate}
          onChange={set("orderDate")}
          className={inputCls(false)}
        />
      </Field>

      {/* Ship Date */}
      <Field label="Required Ship Date" required error={errors.shipDate}>
        <input
          type="date"
          value={header.shipDate}
          onChange={set("shipDate")}
          min={header.orderDate || today}
          className={inputCls(!!errors.shipDate)}
        />
      </Field>

      {/* Payment Terms */}
      <Field label="Payment Terms" error={errors.paymentTerms}>
        <select value={header.paymentTerms} onChange={set("paymentTerms")} className={inputCls(false)}>
          {PAYMENT_TERMS.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
      </Field>

      {/* Shipment Terms */}
      <Field label="Shipment Terms" error={errors.shipmentTerms}>
        <select value={header.shipmentTerms} onChange={set("shipmentTerms")} className={inputCls(false)}>
          {SHIPMENT_TERMS.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
      </Field>

      {/* Destination Country */}
      <Field label="Destination Country" error={errors.destinationCountry}>
        <select value={header.destinationCountry} onChange={set("destinationCountry")} className={inputCls(false)}>
          <option value="">Select country…</option>
          {COUNTRIES.map(c => (
            <option key={c.code} value={c.code}>{c.name}</option>
          ))}
        </select>
      </Field>

      {/* Currency */}
      <Field label="Currency" error={errors.currency}>
        <select value={header.currency} onChange={set("currency")} className={inputCls(false)}>
          {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </Field>

      {/* Notes */}
      <div className="md:col-span-2">
        <Field label="Notes" error={errors.notes}>
          <textarea
            value={header.notes}
            onChange={set("notes")}
            rows={3}
            placeholder="Internal notes, buyer instructions, special requirements…"
            className={inputCls(false) + " resize-none"}
          />
        </Field>
      </div>
    </div>
  );
}

// ─── Add Style Modal ──────────────────────────────────────────────────────────

function AddStyleModal({
  onAdd,
  onClose,
  existingLines,
}: {
  onAdd: (line: Omit<OrderLine, "id" | "unitPrice" | "matrix">) => void;
  onClose: () => void;
  existingLines: OrderLine[];
}) {
  const token = getToken();
  const [styles,   setStyles]   = useState<Style[]>([]);
  const [colors,   setColors]   = useState<Colorway[]>([]);
  const [sizeSets, setSizeSets] = useState<SizeSet[]>([]);
  const [loading,  setLoading]  = useState(true);

  const [styleId,   setStyleId]   = useState("");
  const [colorId,   setColorId]   = useState("");
  const [sizeSetId, setSizeSetId] = useState("");

  useEffect(() => {
    Promise.all([fetchStyles(token), fetchSizeSets(token)]).then(([s, ss]) => {
      setStyles(s);
      setSizeSets(ss);
      if (ss.length) setSizeSetId(ss[0].id);
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    if (!styleId) { setColors([]); setColorId(""); return; }
    fetchColorsForStyle(styleId, token).then(c => {
      setColors(c);
      setColorId(c[0]?.id ?? "");
    });
  }, [styleId]);

  const selectedStyle   = styles.find(s => s.id === styleId);
  const selectedColor   = colors.find(c => c.id === colorId);
  const selectedSizeSet = sizeSets.find(ss => ss.id === sizeSetId);

  const alreadyAdded = existingLines.some(
    l => l.styleId === styleId && l.colorId === colorId
  );

  const handleAdd = () => {
    if (!styleId || !colorId || !sizeSetId) return;
    if (alreadyAdded) return;
    onAdd({
      styleId,
      styleCode:   selectedStyle!.styleCode,
      styleName:   selectedStyle!.styleName,
      colorId,
      colorName:   selectedColor!.colorName,
      colorHex:    selectedColor!.colorCode,
      sizeSetId,
      sizeSetName: selectedSizeSet!.name,
      sizes:       selectedSizeSet!.sizes,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-slate-800 tracking-tight">Add Style</h3>
            <p className="text-xs text-slate-400 mt-0.5">Select style, colorway, and size set</p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-slate-100 transition-colors text-slate-400 hover:text-slate-600"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-4">
          {loading ? (
            <div className="py-8 text-center text-slate-400 text-sm">Loading…</div>
          ) : (
            <>
              <Field label="Style" required>
                <select
                  value={styleId}
                  onChange={e => setStyleId(e.target.value)}
                  className={inputCls(false)}
                >
                  <option value="">Select style…</option>
                  {styles.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.styleCode} — {s.styleName}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Colorway" required>
                <select
                  value={colorId}
                  onChange={e => setColorId(e.target.value)}
                  disabled={!styleId}
                  className={inputCls(false)}
                >
                  <option value="">
                    {!styleId ? "Select a style first" : "Select color…"}
                  </option>
                  {colors.map(c => (
                    <option key={c.id} value={c.id}>{c.colorName}</option>
                  ))}
                </select>
              </Field>

              <Field label="Size Set" required>
                <select
                  value={sizeSetId}
                  onChange={e => setSizeSetId(e.target.value)}
                  className={inputCls(false)}
                >
                  {sizeSets.map(ss => (
                    <option key={ss.id} value={ss.id}>
                      {ss.name} ({ss.sizes.join(", ")})
                    </option>
                  ))}
                </select>
              </Field>

              {alreadyAdded && (
                <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  This style/color combination is already in the order.
                </p>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleAdd}
            disabled={!styleId || !colorId || !sizeSetId || alreadyAdded}
            className="px-5 py-2 text-sm font-semibold rounded-lg bg-slate-800 text-white hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-all active:scale-95"
          >
            Add Style
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Step 2 component ─────────────────────────────────────────────────────────

function Step2({
  lines,
  setLines,
  currency,
  errors,
}: {
  lines: OrderLine[];
  setLines: (l: OrderLine[]) => void;
  currency: string;
  errors: Record<string, string>;
}) {
  const [showModal, setShowModal] = useState(false);

  const removeLine = (id: string) =>
    setLines(lines.filter(l => l.id !== id));

  const updateUnitPrice = (id: string, price: string) =>
    setLines(lines.map(l => l.id === id ? { ...l, unitPrice: price } : l));

  const updateMatrix = (id: string, matrix: Record<string, Record<string, number>>) =>
    setLines(lines.map(l => l.id === id ? { ...l, matrix } : l));

  const addLine = (partial: Omit<OrderLine, "id" | "unitPrice" | "matrix">) => {
    setLines([
      ...lines,
      {
        ...partial,
        id:        crypto.randomUUID(),
        unitPrice: "",
        matrix:    { [partial.colorId]: {} },
      },
    ]);
  };

  // Running totals
  const grandQty = lines.reduce((sum, line) => {
    const lineQty = line.sizes.reduce(
      (s, sz) => s + (line.matrix[line.colorId]?.[sz] ?? 0),
      0
    );
    return sum + lineQty;
  }, 0);

  const grandValue = lines.reduce((sum, line) => {
    const price = parseFloat(line.unitPrice) || 0;
    const lineQty = line.sizes.reduce(
      (s, sz) => s + (line.matrix[line.colorId]?.[sz] ?? 0),
      0
    );
    return sum + price * lineQty;
  }, 0);

  return (
    <div className="space-y-6">

      {/* Running totals bar */}
      {lines.length > 0 && (
        <div className="flex items-center gap-6 px-5 py-3.5 bg-slate-800 rounded-xl text-white">
          <div>
            <p className="text-xs font-semibold tracking-widest uppercase text-slate-400">Lines</p>
            <p className="text-xl font-bold font-mono mt-0.5">{lines.length}</p>
          </div>
          <div className="w-px h-8 bg-slate-600" />
          <div>
            <p className="text-xs font-semibold tracking-widest uppercase text-slate-400">Total Qty</p>
            <p className="text-xl font-bold font-mono mt-0.5">{grandQty.toLocaleString()}</p>
          </div>
          <div className="w-px h-8 bg-slate-600" />
          <div>
            <p className="text-xs font-semibold tracking-widest uppercase text-slate-400">Est. Value</p>
            <p className="text-xl font-bold font-mono mt-0.5">
              {currency} {grandValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
          </div>
        </div>
      )}

      {/* Empty state */}
      {lines.length === 0 && (
        <div className="flex flex-col items-center justify-center py-16 border-2 border-dashed border-slate-200 rounded-xl">
          <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center mb-3">
            <span className="text-2xl">📋</span>
          </div>
          <p className="text-sm font-semibold text-slate-600">No styles added yet</p>
          <p className="text-xs text-slate-400 mt-1">Click "+ Add Style" to start entering quantities</p>
        </div>
      )}

      {errors._lines && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
          {errors._lines}
        </p>
      )}

      {/* Line cards */}
      {lines.map((line, idx) => {
        const lineQty = line.sizes.reduce(
          (s, sz) => s + (line.matrix[line.colorId]?.[sz] ?? 0), 0
        );
        const lineVal = (parseFloat(line.unitPrice) || 0) * lineQty;

        return (
          <div
            key={line.id}
            className="border border-slate-200 rounded-xl overflow-hidden"
          >
            {/* Line header */}
            <div className="flex items-start justify-between px-5 py-4 bg-slate-50 border-b border-slate-200">
              <div className="flex items-center gap-3">
                <span className="w-6 h-6 rounded-full bg-slate-200 flex items-center justify-center text-xs font-bold text-slate-600">
                  {idx + 1}
                </span>
                {line.colorHex && (
                  <span
                    className="w-4 h-4 rounded-sm border border-black/10 flex-shrink-0"
                    style={{ backgroundColor: line.colorHex }}
                  />
                )}
                <div>
                  <p className="text-sm font-bold text-slate-800">
                    {line.styleCode} — {line.styleName}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {line.colorName} · {line.sizeSetName}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <div className="text-right hidden sm:block">
                  <p className="text-xs text-slate-400 font-semibold tracking-widest uppercase">Qty / Value</p>
                  <p className="text-sm font-bold font-mono text-slate-700 mt-0.5">
                    {lineQty.toLocaleString()} pcs
                    {lineVal > 0 && (
                      <span className="text-slate-400 font-normal ml-2">
                        {currency} {lineVal.toFixed(2)}
                      </span>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => removeLine(line.id)}
                  className="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all text-sm"
                  aria-label="Remove line"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Unit price */}
            <div className="px-5 pt-4 pb-2">
              <div className="w-48">
                <Field
                  label={`Unit Price (${currency})`}
                  required
                  error={errors[`line_${line.id}_price`]}
                >
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400">
                      {currency}
                    </span>
                    <input
                      type="number"
                      step="0.0001"
                      min="0"
                      value={line.unitPrice}
                      onChange={e => updateUnitPrice(line.id, e.target.value)}
                      placeholder="0.0000"
                      className={inputCls(!!errors[`line_${line.id}_price`]) + " pl-12 font-mono"}
                    />
                  </div>
                </Field>
              </div>
            </div>

            {/* Matrix */}
            <div className="px-5 pb-5 pt-2">
              <p className="text-xs font-semibold tracking-widest uppercase text-slate-400 mb-3">
                Quantity Entry
              </p>
              <SizeColorMatrix
                sizes={line.sizes}
                colors={[{ id: line.colorId, name: line.colorName, hex: line.colorHex }]}
                value={line.matrix}
                onChange={matrix => updateMatrix(line.id, matrix)}
                showRatios
              />
            </div>
          </div>
        );
      })}

      {/* Add Style button */}
      <button
        type="button"
        onClick={() => setShowModal(true)}
        className="
          w-full py-3.5 border-2 border-dashed border-slate-300
          rounded-xl text-sm font-semibold text-slate-500
          hover:border-slate-800 hover:text-slate-800 hover:bg-slate-50
          transition-all duration-200 active:scale-[0.99]
        "
      >
        + Add Style
      </button>

      {showModal && (
        <AddStyleModal
          onAdd={addLine}
          onClose={() => setShowModal(false)}
          existingLines={lines}
        />
      )}
    </div>
  );
}

// ─── Step 3 component ─────────────────────────────────────────────────────────

function Step3({
  header,
  lines,
  buyers,
  currency,
}: {
  header: OrderHeader;
  lines: OrderLine[];
  buyers: Buyer[];
  currency: string;
}) {
  const buyer = buyers.find(b => b.id === header.buyerId);

  const grandQty = lines.reduce((sum, line) =>
    sum + line.sizes.reduce((s, sz) => s + (line.matrix[line.colorId]?.[sz] ?? 0), 0), 0
  );
  const grandValue = lines.reduce((sum, line) => {
    const price  = parseFloat(line.unitPrice) || 0;
    const lineQty = line.sizes.reduce((s, sz) => s + (line.matrix[line.colorId]?.[sz] ?? 0), 0);
    return sum + price * lineQty;
  }, 0);

  return (
    <div className="space-y-6">
      {/* Order summary */}
      <div className="bg-slate-50 rounded-xl p-5 border border-slate-200">
        <h3 className="text-xs font-bold tracking-widest uppercase text-slate-400 mb-4">
          Order Details
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-x-8 gap-y-3">
          {[
            ["Buyer",           buyer?.companyName ?? "—"],
            ["Buyer PO",        header.poNumber    || "—"],
            ["Order Date",      header.orderDate   || today],
            ["Ship Date",       header.shipDate],
            ["Payment Terms",   header.paymentTerms],
            ["Shipment Terms",  header.shipmentTerms],
            ["Currency",        header.currency],
            ["Destination",     COUNTRIES.find(c => c.code === header.destinationCountry)?.name || header.destinationCountry || "—"],
          ].map(([label, value]) => (
            <div key={label}>
              <p className="text-xs text-slate-400 font-semibold tracking-wider uppercase">{label}</p>
              <p className="text-sm font-semibold text-slate-700 mt-0.5">{value}</p>
            </div>
          ))}
        </div>
        {header.notes && (
          <div className="mt-4 pt-4 border-t border-slate-200">
            <p className="text-xs text-slate-400 font-semibold tracking-wider uppercase">Notes</p>
            <p className="text-sm text-slate-600 mt-1">{header.notes}</p>
          </div>
        )}
      </div>

      {/* Lines table */}
      <div>
        <h3 className="text-xs font-bold tracking-widest uppercase text-slate-400 mb-3">
          Order Lines ({lines.length})
        </h3>
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                {["Style", "Color", "Size Set", "Qty", `Unit Price (${currency})`, `Total (${currency})`].map(h => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-bold tracking-widest uppercase text-slate-500 whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lines.map((line, idx) => {
                const lineQty = line.sizes.reduce(
                  (s, sz) => s + (line.matrix[line.colorId]?.[sz] ?? 0), 0
                );
                const lineVal = (parseFloat(line.unitPrice) || 0) * lineQty;
                return (
                  <tr key={line.id} className={idx % 2 === 0 ? "bg-white" : "bg-slate-50/50"}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800">{line.styleCode}</p>
                      <p className="text-xs text-slate-400">{line.styleName}</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {line.colorHex && (
                          <span
                            className="w-3.5 h-3.5 rounded-sm border border-black/10 flex-shrink-0"
                            style={{ backgroundColor: line.colorHex }}
                          />
                        )}
                        <span className="text-slate-700">{line.colorName}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{line.sizeSetName}</td>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-800">
                      {lineQty.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700">
                      {parseFloat(line.unitPrice).toFixed(4) || "—"}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-800">
                      {lineVal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-800 text-white">
                <td className="px-4 py-3 font-bold" colSpan={3}>Grand Total</td>
                <td className="px-4 py-3 font-mono font-bold">{grandQty.toLocaleString()}</td>
                <td className="px-4 py-3" />
                <td className="px-4 py-3 font-mono font-bold">
                  {grandValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── Shared UI helpers ────────────────────────────────────────────────────────

function inputCls(hasError: boolean) {
  return [
    "w-full px-3.5 py-2.5 text-sm rounded-lg border outline-none transition-all duration-150",
    "bg-white text-slate-800 placeholder:text-slate-300",
    "focus:ring-2 focus:ring-slate-800/20 focus:border-slate-600",
    hasError
      ? "border-red-400 focus:ring-red-400/20 focus:border-red-500"
      : "border-slate-200 hover:border-slate-300",
  ].join(" ");
}

function Field({
  label,
  required,
  error,
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="block text-xs font-bold tracking-wide uppercase text-slate-500 mb-1.5">
        {label}
        {required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      {children}
      {error && (
        <p className="mt-1.5 text-xs text-red-500 font-medium">{error}</p>
      )}
    </div>
  );
}

// ─── Toast ────────────────────────────────────────────────────────────────────

function Toast({ message, type }: { message: string; type: "success" | "error" }) {
  return (
    <div
      className={[
        "fixed bottom-6 right-6 z-[100] flex items-center gap-3 px-5 py-3.5",
        "rounded-xl shadow-xl text-sm font-medium max-w-sm",
        "animate-in slide-in-from-bottom-2 fade-in duration-300",
        type === "success"
          ? "bg-slate-800 text-white"
          : "bg-red-600 text-white",
      ].join(" ")}
    >
      <span>{type === "success" ? "✓" : "✕"}</span>
      <span>{message}</span>
    </div>
  );
}

// ─── Progress bar ─────────────────────────────────────────────────────────────

function ProgressBar({ step }: { step: number }) {
  return (
    <div className="flex items-center gap-0 mb-8">
      {STEPS.map((s, i) => {
        const done    = step > s.n;
        const current = step === s.n;
        return (
          <React.Fragment key={s.n}>
            <div className="flex flex-col items-center">
              <div
                className={[
                  "w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition-all duration-300",
                  done    ? "bg-slate-800 text-white" :
                  current ? "bg-slate-800 text-white ring-4 ring-slate-800/20" :
                            "bg-slate-200 text-slate-400",
                ].join(" ")}
              >
                {done ? "✓" : s.n}
              </div>
              <span
                className={[
                  "mt-2 text-xs font-semibold tracking-wide whitespace-nowrap",
                  current ? "text-slate-800" : done ? "text-slate-600" : "text-slate-400",
                ].join(" ")}
              >
                {s.label}
              </span>
            </div>
            {i < STEPS.length - 1 && (
              <div
                className={[
                  "flex-1 h-0.5 mx-2 mt-[-12px] transition-all duration-300",
                  done ? "bg-slate-800" : "bg-slate-200",
                ].join(" ")}
              />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function NewOrderPage() {
  const router = useRouter();

  const [step, setStep]   = useState(1);
  const [buyers, setBuyers] = useState<Buyer[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [header, setHeader] = useState<OrderHeader>({
    buyerId:            "",
    poNumber:           "",
    orderDate:          today,
    shipDate:           "",
    paymentTerms:       "TT",
    shipmentTerms:      "FOB",
    destinationCountry: "",
    currency:           "USD",
    notes:              "",
  });

  const [lines, setLines] = useState<OrderLine[]>([]);

  // Load buyers on mount
  useEffect(() => {
    fetchBuyers(getToken()).then(setBuyers);
  }, []);

  // Auto-dismiss toast
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // ── Validation ──────────────────────────────────────────────────────────────
  const validateStep1 = (): boolean => {
    const errs: Record<string, string> = {};
    if (!header.buyerId)  errs.buyerId  = "Buyer is required.";
    if (!header.shipDate) errs.shipDate = "Ship date is required.";
    if (header.shipDate && header.orderDate && header.shipDate < header.orderDate) {
      errs.shipDate = "Ship date must be on or after order date.";
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const validateStep2 = (): boolean => {
    const errs: Record<string, string> = {};
    if (lines.length === 0) {
      errs._lines = "Add at least one style line.";
    }
    lines.forEach(line => {
      const price = parseFloat(line.unitPrice);
      if (isNaN(price) || price <= 0) {
        errs[`line_${line.id}_price`] = "Unit price required.";
      }
      const lineQty = line.sizes.reduce(
        (s, sz) => s + (line.matrix[line.colorId]?.[sz] ?? 0), 0
      );
      if (lineQty === 0) {
        errs[`line_${line.id}_qty`] = "At least one quantity must be entered.";
      }
    });
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  // ── Navigation ──────────────────────────────────────────────────────────────
  const goNext = () => {
    if (step === 1 && !validateStep1()) return;
    if (step === 2 && !validateStep2()) return;
    setErrors({});
    setStep(s => Math.min(s + 1, 3));
  };

  const goBack = () => {
    setErrors({});
    setStep(s => Math.max(s - 1, 1));
  };

  // ── Submit ──────────────────────────────────────────────────────────────────
  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      const payload = {
        ...header,
        destinationCountry: header.destinationCountry || null,
        lines: lines.map(line => ({
          styleId:   line.styleId,
          colorId:   line.colorId,
          sizeSetId: line.sizeSetId,
          unitPrice: parseFloat(line.unitPrice),
          matrix:    line.sizes.flatMap(sz => {
            const qty = line.matrix[line.colorId]?.[sz] ?? 0;
            return qty > 0 ? [{ size: sz, colorId: line.colorId, quantity: qty }] : [];
          }),
        })),
      };

      const res = await fetch("/api/orders", {
        method:  "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization:  `Bearer ${getToken()}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok) {
        setToast({ message: data.message || "Failed to create order.", type: "error" });
        if (data.errors) {
          const errs: Record<string, string> = {};
          data.errors.forEach((e: { field: string; message: string }) => {
            errs[e.field] = e.message;
          });
          setErrors(errs);
        }
        return;
      }

      setToast({ message: `Order ${data.data.orderNo} created successfully!`, type: "success" });
      setTimeout(() => router.push(`/orders/${data.data.id}`), 1200);
    } catch (err) {
      setToast({ message: "Network error. Please try again.", type: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Page header */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => router.push("/orders")}
              className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-slate-100 transition-colors text-slate-500 hover:text-slate-800"
              aria-label="Back to orders"
            >
              ←
            </button>
            <div>
              <h1 className="text-base font-bold text-slate-800 tracking-tight">New Order</h1>
              <p className="text-xs text-slate-400 font-mono">Step {step} of 3</p>
            </div>
          </div>
          <span className="text-xs font-mono text-slate-400">
            PO-{new Date().getFullYear()}-****
          </span>
        </div>
      </div>

      {/* Form */}
      <div className="max-w-4xl mx-auto px-6 py-8">
        <ProgressBar step={step} />

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm">
          {/* Step heading */}
          <div className="px-8 py-6 border-b border-slate-100">
            <h2 className="text-lg font-bold text-slate-800 tracking-tight">
              {step === 1 && "Order Details"}
              {step === 2 && "Styles & Quantities"}
              {step === 3 && "Review & Confirm"}
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              {step === 1 && "Fill in the buyer, dates, and commercial terms for this order."}
              {step === 2 && "Add style/colorway combinations and enter quantities per size."}
              {step === 3 && "Review everything before submitting. This will create a draft order."}
            </p>
          </div>

          {/* Step content */}
          <div className="px-8 py-6">
            {step === 1 && (
              <Step1
                header={header}
                setHeader={setHeader}
                buyers={buyers}
                errors={errors}
              />
            )}
            {step === 2 && (
              <Step2
                lines={lines}
                setLines={setLines}
                currency={header.currency}
                errors={errors}
              />
            )}
            {step === 3 && (
              <Step3
                header={header}
                lines={lines}
                buyers={buyers}
                currency={header.currency}
              />
            )}
          </div>

          {/* Navigation footer */}
          <div className="flex items-center justify-between px-8 py-5 border-t border-slate-100 bg-slate-50/50 rounded-b-2xl">
            <div>
              {step > 1 && (
                <button
                  type="button"
                  onClick={goBack}
                  disabled={submitting}
                  className="px-5 py-2.5 text-sm font-semibold text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-100 hover:text-slate-800 transition-all disabled:opacity-50"
                >
                  ← Back
                </button>
              )}
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-400 font-mono hidden sm:inline">
                {step === 2 && lines.length > 0 && `${lines.length} line${lines.length !== 1 ? 's' : ''}`}
              </span>
              {step < 3 ? (
                <button
                  type="button"
                  onClick={goNext}
                  className="px-6 py-2.5 text-sm font-bold rounded-xl bg-slate-800 text-white hover:bg-slate-700 transition-all active:scale-95 shadow-sm"
                >
                  Next →
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={submitting}
                  className="
                    px-7 py-2.5 text-sm font-bold rounded-xl
                    bg-slate-800 text-white
                    hover:bg-slate-700 transition-all active:scale-95 shadow-sm
                    disabled:opacity-60 disabled:cursor-not-allowed
                    flex items-center gap-2
                  "
                >
                  {submitting ? (
                    <>
                      <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                      </svg>
                      Creating…
                    </>
                  ) : (
                    "Create Order"
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Toast */}
      {toast && <Toast message={toast.message} type={toast.type} />}
    </div>
  );
}