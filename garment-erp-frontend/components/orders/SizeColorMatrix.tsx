"use client";

import React, {
  useCallback,
  useRef,
  useState,
  useEffect,
  KeyboardEvent,
  ClipboardEvent,
  FocusEvent,
} from "react";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface SizeColorMatrixProps {
  sizes: string[];
  colors: Array<{ id: string; name: string; hex?: string }>;
  value: Record<string, Record<string, number>>;
  onChange: (newValue: Record<string, Record<string, number>>) => void;
  readOnly?: boolean;
  showRatios?: boolean;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getQty(
  value: Record<string, Record<string, number>>,
  colorId: string,
  size: string
): number {
  return value?.[colorId]?.[size] ?? 0;
}

function rowTotal(
  value: Record<string, Record<string, number>>,
  colorId: string,
  sizes: string[]
): number {
  return sizes.reduce((sum, s) => sum + getQty(value, colorId, s), 0);
}

function colTotal(
  value: Record<string, Record<string, number>>,
  size: string,
  colors: Array<{ id: string }>
): number {
  return colors.reduce((sum, c) => sum + getQty(value, c.id, size), 0);
}

function grandTotal(
  value: Record<string, Record<string, number>>,
  sizes: string[],
  colors: Array<{ id: string }>
): number {
  return colors.reduce((sum, c) => sum + rowTotal(value, c.id, sizes), 0);
}

function distributeEvenly(total: number, count: number): number[] {
  if (count === 0) return [];
  const base = Math.floor(total / count);
  const remainder = total % count;
  return Array.from({ length: count }, (_, i) =>
    i < remainder ? base + 1 : base
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function SizeColorMatrix({
  sizes,
  colors,
  value,
  onChange,
  readOnly = false,
  showRatios = false,
}: SizeColorMatrixProps) {
  // Track distribute-row inputs: colorId → draft string
  const [distributeInputs, setDistributeInputs] = useState<
    Record<string, string>
  >({});

  // Ref map for focus management: `${colorIdx}-${sizeIdx}` → input el
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const setRef = useCallback(
    (colorIdx: number, sizeIdx: number) =>
      (el: HTMLInputElement | null) => {
        inputRefs.current[`${colorIdx}-${sizeIdx}`] = el;
      },
    []
  );

  // ── Cell change ────────────────────────────────────────────────────────────
  const handleCellChange = useCallback(
    (colorId: string, size: string, raw: string) => {
      const parsed = parseInt(raw.replace(/\D/g, ""), 10);
      const qty = isNaN(parsed) || parsed < 0 ? 0 : parsed;
      const next = {
        ...value,
        [colorId]: {
          ...(value[colorId] ?? {}),
          [size]: qty,
        },
      };
      onChange(next);
    },
    [value, onChange]
  );

  // ── Tab navigation ─────────────────────────────────────────────────────────
  const handleKeyDown = useCallback(
    (
      e: KeyboardEvent<HTMLInputElement>,
      colorIdx: number,
      sizeIdx: number
    ) => {
      if (e.key === "Tab" && !e.shiftKey) {
        e.preventDefault();
        const nextSizeIdx = sizeIdx + 1;
        const nextColorIdx = colorIdx + (nextSizeIdx >= sizes.length ? 1 : 0);
        const nextSizeIdxWrapped =
          nextSizeIdx >= sizes.length ? 0 : nextSizeIdx;

        if (nextColorIdx < colors.length) {
          const nextEl =
            inputRefs.current[`${nextColorIdx}-${nextSizeIdxWrapped}`];
          nextEl?.focus();
          nextEl?.select();
        }
      } else if (e.key === "Tab" && e.shiftKey) {
        e.preventDefault();
        const prevSizeIdx = sizeIdx - 1;
        const prevColorIdx =
          colorIdx + (prevSizeIdx < 0 ? -1 : 0);
        const prevSizeIdxWrapped =
          prevSizeIdx < 0 ? sizes.length - 1 : prevSizeIdx;

        if (prevColorIdx >= 0) {
          const prevEl =
            inputRefs.current[`${prevColorIdx}-${prevSizeIdxWrapped}`];
          prevEl?.focus();
          prevEl?.select();
        }
      }
    },
    [colors.length, sizes.length]
  );

  // ── Select-all on focus ────────────────────────────────────────────────────
  const handleFocus = useCallback((e: FocusEvent<HTMLInputElement>) => {
    e.target.select();
  }, []);

  // ── Excel paste ────────────────────────────────────────────────────────────
  const handlePaste = useCallback(
    (
      e: ClipboardEvent<HTMLInputElement>,
      startColorIdx: number,
      startSizeIdx: number
    ) => {
      const text = e.clipboardData.getData("text");
      // Only handle if it looks like tab/newline separated data
      if (!text.includes("\t") && !text.includes("\n")) return;

      e.preventDefault();

      const rows = text
        .split(/\r?\n/)
        .filter((r) => r.trim() !== "")
        .map((r) => r.split("\t"));

      const next = { ...value };

      rows.forEach((rowCells, rowOffset) => {
        const colorIdx = startColorIdx + rowOffset;
        if (colorIdx >= colors.length) return;
        const colorId = colors[colorIdx].id;

        rowCells.forEach((cellText, colOffset) => {
          const sizeIdx = startSizeIdx + colOffset;
          if (sizeIdx >= sizes.length) return;
          const size = sizes[sizeIdx];
          const parsed = parseInt(cellText.trim().replace(/\D/g, ""), 10);
          const qty = isNaN(parsed) || parsed < 0 ? 0 : parsed;

          next[colorId] = { ...(next[colorId] ?? {}), [size]: qty };
        });
      });

      onChange(next);
    },
    [value, colors, sizes, onChange]
  );

  // ── Distribute evenly ──────────────────────────────────────────────────────
  const handleDistribute = useCallback(
    (colorId: string) => {
      const raw = distributeInputs[colorId] ?? "";
      const total = parseInt(raw, 10);
      if (isNaN(total) || total < 0) return;

      const qtys = distributeEvenly(total, sizes.length);
      const next = {
        ...value,
        [colorId]: Object.fromEntries(sizes.map((s, i) => [s, qtys[i]])),
      };
      onChange(next);
      setDistributeInputs((prev) => ({ ...prev, [colorId]: "" }));
    },
    [distributeInputs, sizes, value, onChange]
  );

  // ── Computed totals ────────────────────────────────────────────────────────
  const gt = grandTotal(value, sizes, colors);

  // ─── Render ──────────────────────────────────────────────────────────────

  return (
    <div className="w-full font-[family-name:var(--font-matrix)]">
      {/* ── Outer scroll wrapper for mobile ── */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 shadow-sm bg-white">
        <table
          className="border-collapse text-sm"
          style={{ minWidth: `${(sizes.length + 2) * 80 + 160}px` }}
          role="grid"
          aria-label="Size and color quantity matrix"
        >
          {/* ── THEAD ─────────────────────────────────────── */}
          <thead>
            <tr>
              {/* Color label column */}
              <th
                scope="col"
                className="
                  sticky left-0 z-20
                  bg-slate-50 border-b border-r border-slate-200
                  px-4 py-3 text-left
                  text-xs font-semibold tracking-widest uppercase text-slate-400
                  min-w-[160px]
                "
              >
                Color / Size
              </th>

              {/* Size columns */}
              {sizes.map((size) => (
                <th
                  key={size}
                  scope="col"
                  className="
                    bg-slate-50 border-b border-r border-slate-200
                    px-2 py-3
                    text-center text-xs font-bold tracking-widest uppercase text-slate-600
                    min-w-[72px] w-[72px]
                  "
                >
                  {size}
                </th>
              ))}

              {/* Row total column */}
              <th
                scope="col"
                className="
                  bg-slate-50 border-b border-slate-200
                  px-3 py-3
                  text-center text-xs font-bold tracking-widest uppercase text-slate-500
                  min-w-[80px] w-[80px]
                "
              >
                Total
              </th>

              {/* Distribute column (edit mode only) */}
              {!readOnly && (
                <th
                  scope="col"
                  className="
                    bg-slate-50 border-b border-l border-slate-200
                    px-3 py-3
                    text-center text-xs font-semibold tracking-widest uppercase text-slate-400
                    min-w-[120px]
                  "
                >
                  Distribute
                </th>
              )}
            </tr>
          </thead>

          {/* ── TBODY ─────────────────────────────────────── */}
          <tbody>
            {colors.map((color, colorIdx) => {
              const rTotal = rowTotal(value, color.id, sizes);
              return (
                <tr
                  key={color.id}
                  className="group"
                >
                  {/* ── Color label cell ── */}
                  <td
                    className="
                      sticky left-0 z-10
                      bg-white group-hover:bg-slate-50/80
                      border-b border-r border-slate-200
                      px-4 py-2
                      transition-colors duration-100
                    "
                  >
                    <div className="flex items-center gap-2.5">
                      {/* Color swatch */}
                      {color.hex ? (
                        <span
                          className="
                            inline-block shrink-0
                            w-4 h-4 rounded-sm
                            border border-black/10
                            shadow-inner
                          "
                          style={{ backgroundColor: color.hex }}
                          aria-hidden="true"
                        />
                      ) : (
                        <span
                          className="
                            inline-block shrink-0
                            w-4 h-4 rounded-sm
                            border border-slate-200 bg-slate-100
                          "
                          aria-hidden="true"
                        />
                      )}
                      <span className="font-medium text-slate-700 truncate max-w-[120px]">
                        {color.name}
                      </span>
                    </div>
                  </td>

                  {/* ── Qty cells ── */}
                  {sizes.map((size, sizeIdx) => {
                    const qty = getQty(value, color.id, size);
                    const hasQty = qty > 0;

                    return (
                      <td
                        key={size}
                        className={`
                          border-b border-r border-slate-200 p-0
                          transition-colors duration-100
                          ${hasQty ? "bg-blue-50/70" : "bg-white group-hover:bg-slate-50/50"}
                        `}
                      >
                        <input
                          ref={setRef(colorIdx, sizeIdx)}
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          value={qty === 0 ? "" : String(qty)}
                          placeholder="—"
                          readOnly={readOnly}
                          disabled={readOnly}
                          aria-label={`${color.name} ${size} quantity`}
                          onChange={(e) =>
                            handleCellChange(color.id, size, e.target.value)
                          }
                          onKeyDown={(e) =>
                            handleKeyDown(e, colorIdx, sizeIdx)
                          }
                          onFocus={handleFocus}
                          onPaste={(e) =>
                            handlePaste(e, colorIdx, sizeIdx)
                          }
                          className={`
                            w-full h-full
                            text-center text-sm
                            font-mono font-medium
                            px-1 py-2.5
                            outline-none border-0 bg-transparent
                            text-slate-800 placeholder:text-slate-300
                            transition-colors duration-100
                            ${
                              readOnly
                                ? "cursor-default select-text"
                                : `
                                    cursor-text
                                    focus:bg-blue-600 focus:text-white
                                    focus:placeholder:text-blue-300
                                    focus:shadow-[inset_0_0_0_2px_rgba(37,99,235,0.6)]
                                    rounded-none
                                  `
                            }
                          `}
                        />
                      </td>
                    );
                  })}

                  {/* ── Row total ── */}
                  <td
                    className="
                      border-b border-slate-200
                      px-3 py-2.5
                      text-center
                      font-mono font-bold text-sm
                      text-slate-700
                      bg-slate-50/80
                    "
                  >
                    {rTotal > 0 ? rTotal.toLocaleString() : (
                      <span className="text-slate-300 font-normal">—</span>
                    )}
                  </td>

                  {/* ── Distribute cell ── */}
                  {!readOnly && (
                    <td
                      className="
                        border-b border-l border-slate-200
                        px-2 py-1.5
                        bg-white group-hover:bg-slate-50/50
                      "
                    >
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          value={distributeInputs[color.id] ?? ""}
                          placeholder="Total"
                          aria-label={`Distribute total for ${color.name}`}
                          onChange={(e) =>
                            setDistributeInputs((prev) => ({
                              ...prev,
                              [color.id]: e.target.value.replace(/\D/g, ""),
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleDistribute(color.id);
                          }}
                          className="
                            w-16 px-2 py-1.5
                            text-center text-xs font-mono
                            border border-slate-200 rounded-md
                            bg-white text-slate-700
                            placeholder:text-slate-300
                            focus:outline-none focus:ring-2 focus:ring-blue-500/40
                            focus:border-blue-400
                            transition-all duration-150
                          "
                        />
                        <button
                          type="button"
                          onClick={() => handleDistribute(color.id)}
                          disabled={!distributeInputs[color.id]}
                          title={`Distribute evenly across ${sizes.length} sizes`}
                          aria-label={`Distribute evenly for ${color.name}`}
                          className="
                            shrink-0
                            px-2 py-1.5
                            text-xs font-semibold
                            rounded-md border
                            transition-all duration-150
                            disabled:opacity-30 disabled:cursor-not-allowed
                            border-blue-200 text-blue-600 bg-blue-50
                            hover:bg-blue-600 hover:text-white hover:border-blue-600
                            focus:outline-none focus:ring-2 focus:ring-blue-500/40
                            active:scale-95
                          "
                        >
                          ÷
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>

          {/* ── TFOOT ─────────────────────────────────────── */}
          <tfoot>
            {/* ── Column totals row ── */}
            <tr className="border-t-2 border-slate-300">
              <td
                className="
                  sticky left-0 z-10
                  bg-slate-100 border-r border-slate-200
                  px-4 py-2.5
                  text-xs font-bold tracking-widest uppercase text-slate-500
                "
              >
                Total
              </td>

              {sizes.map((size) => {
                const ct = colTotal(value, size, colors);
                return (
                  <td
                    key={size}
                    className="
                      bg-slate-100 border-r border-slate-200
                      px-2 py-2.5
                      text-center
                      font-mono font-bold text-sm text-slate-700
                    "
                  >
                    {ct > 0 ? ct.toLocaleString() : (
                      <span className="text-slate-300 font-normal">—</span>
                    )}
                  </td>
                );
              })}

              {/* Grand total */}
              <td
                className="
                  bg-slate-800
                  px-3 py-2.5
                  text-center
                  font-mono font-bold text-sm text-white
                "
              >
                {gt > 0 ? gt.toLocaleString() : "—"}
              </td>

              {!readOnly && (
                <td className="bg-slate-100 border-l border-slate-200" />
              )}
            </tr>

            {/* ── Ratio row ── */}
            {showRatios && gt > 0 && (
              <tr>
                <td
                  className="
                    sticky left-0 z-10
                    bg-slate-50 border-r border-t border-slate-200
                    px-4 py-2
                    text-xs font-semibold tracking-widest uppercase text-slate-400
                  "
                >
                  Ratio %
                </td>

                {sizes.map((size) => {
                  const ct = colTotal(value, size, colors);
                  const pct = gt > 0 ? ((ct / gt) * 100).toFixed(1) : "0.0";
                  const pctNum = parseFloat(pct);

                  return (
                    <td
                      key={size}
                      className="
                        bg-slate-50 border-r border-t border-slate-200
                        px-2 py-2
                        text-center
                      "
                    >
                      <div className="flex flex-col items-center gap-1">
                        <span className="font-mono text-xs font-semibold text-slate-600">
                          {pct}%
                        </span>
                        {/* Mini bar */}
                        <div className="w-full h-1 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-blue-500 rounded-full transition-all duration-300"
                            style={{ width: `${pctNum}%` }}
                          />
                        </div>
                      </div>
                    </td>
                  );
                })}

                <td
                  className="
                    bg-slate-50 border-t border-slate-200
                    px-3 py-2
                    text-center
                    font-mono text-xs font-bold text-slate-500
                  "
                >
                  100%
                </td>

                {!readOnly && (
                  <td className="bg-slate-50 border-t border-l border-slate-200" />
                )}
              </tr>
            )}
          </tfoot>
        </table>
      </div>

      {/* ── Keyboard hint ── */}
      {!readOnly && (
        <p className="mt-2 text-xs text-slate-400 select-none">
          <span className="inline-flex items-center gap-1">
            <kbd className="px-1.5 py-0.5 text-[10px] font-mono border border-slate-200 rounded bg-slate-50 text-slate-500">Tab</kbd>
            {" "}to move between cells
          </span>
          <span className="mx-2 text-slate-200">·</span>
          <span className="inline-flex items-center gap-1">
            <kbd className="px-1.5 py-0.5 text-[10px] font-mono border border-slate-200 rounded bg-slate-50 text-slate-500">⌘V</kbd>
            {" "}to paste from Excel
          </span>
        </p>
      )}
    </div>
  );
}