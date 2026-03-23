'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';           // ← sonner, no hook needed
import { Loader2, Plus, Save, Trash2 } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type StyleStatus = 'active' | 'development' | 'discontinued';

interface BomLine {
  id:               string;
  itemType:         string;
  itemCode:         string;
  itemDescription:  string;
  uom:              string;
  quantityPerPiece: number;
  wastagePercent:   number;
}

interface BOM {
  id:      string;
  version: number;
  lines:   BomLine[];
}

interface Colorway {
  id:           string;
  colorName:    string;
  colorCode?:   string | null;
  pantoneCode?: string | null;
  status:       'pending' | 'approved' | 'rejected';
}

interface StyleDetail {
  id:           string;
  styleCode:    string;
  styleName:    string;
  buyerId:      string;
  buyerName?:   string;
  season:       string | null;
  year:         number;
  category:     'woven' | 'knit';
  gender:       'men' | 'women' | 'kids' | 'unisex';
  description?: string | null;
  status:       StyleStatus;
  bom:          BOM | null;
  colorways:    Colorway[];
}

interface OrderRow {
  id:        string;
  orderNo:   string;
  buyerName: string;
  quantity:  number;
  status:    string;
}

// ─── Status Badge ─────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: StyleStatus }) {
  const color =
    status === 'active'       ? 'bg-emerald-100 text-emerald-800' :
    status === 'development'  ? 'bg-amber-100 text-amber-800'     :
                                'bg-slate-200 text-slate-800';
  const label =
    status === 'active'       ? 'Active'       :
    status === 'development'  ? 'Development'  :
                                'Discontinued';
  return <Badge className={color}>{label}</Badge>;
}

// ─── BOM Row ──────────────────────────────────────────────────────────────────
// Keeps local state — text inputs only call the API on blur, not on every keystroke.

interface BomRowProps {
  line:       BomLine;
  onUpdate:   (updated: BomLine) => void;
  onDelete:   (id: string) => void;
  isUpdating: boolean;
  isDeleting: boolean;
}

function BomRow({ line, onUpdate, onDelete, isUpdating, isDeleting }: BomRowProps) {
  const [local, setLocal] = useState<BomLine>(line);

  // Keep in sync if server data changes after a refetch
  useEffect(() => { setLocal(line); }, [line]);

  // Only fire API if something actually changed
  const handleBlur = useCallback(() => {
    const changed =
      local.itemCode         !== line.itemCode         ||
      local.itemDescription  !== line.itemDescription  ||
      local.quantityPerPiece !== line.quantityPerPiece ||
      local.wastagePercent   !== line.wastagePercent;
    if (changed) onUpdate(local);
  }, [local, line, onUpdate]);

  // Selects fire immediately (no typing involved)
  const handleSelectChange = useCallback(
    (field: keyof BomLine, value: string) => {
      const updated = { ...local, [field]: value };
      setLocal(updated);
      onUpdate(updated);
    },
    [local, onUpdate],
  );

  return (
    <TableRow>
      <TableCell>
        <Select
          value={local.itemType}
          onValueChange={(v: string) => handleSelectChange('itemType', v)}
          disabled={isUpdating}
        >
          <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="fabric">Fabric</SelectItem>
            <SelectItem value="lining">Lining</SelectItem>
            <SelectItem value="interlining">Interlining</SelectItem>
            <SelectItem value="button">Button</SelectItem>
            <SelectItem value="zipper">Zipper</SelectItem>
            <SelectItem value="label">Label</SelectItem>
            <SelectItem value="thread">Thread</SelectItem>
            <SelectItem value="other">Other</SelectItem>
          </SelectContent>
        </Select>
      </TableCell>

      <TableCell>
        <Input
          className="h-8"
          value={local.itemCode}
          disabled={isUpdating}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            setLocal((prev) => ({ ...prev, itemCode: e.target.value }))
          }
          onBlur={handleBlur}
        />
      </TableCell>

      <TableCell>
        <Input
          className="h-8"
          value={local.itemDescription}
          disabled={isUpdating}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            setLocal((prev) => ({ ...prev, itemDescription: e.target.value }))
          }
          onBlur={handleBlur}
        />
      </TableCell>

      <TableCell>
        <Select
          value={local.uom}
          onValueChange={(v: string) => handleSelectChange('uom', v)}
          disabled={isUpdating}
        >
          <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="meter">Meter</SelectItem>
            <SelectItem value="yard">Yard</SelectItem>
            <SelectItem value="kg">Kg</SelectItem>
            <SelectItem value="pcs">Pcs</SelectItem>
            <SelectItem value="dozen">Dozen</SelectItem>
          </SelectContent>
        </Select>
      </TableCell>

      <TableCell className="text-right">
        <Input
          className="h-8 text-right"
          type="number"
          step="0.00001"
          value={local.quantityPerPiece}
          disabled={isUpdating}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            setLocal((prev) => ({ ...prev, quantityPerPiece: Number(e.target.value || 0) }))
          }
          onBlur={handleBlur}
        />
      </TableCell>

      <TableCell className="text-right">
        <Input
          className="h-8 text-right"
          type="number"
          step="0.01"
          value={local.wastagePercent}
          disabled={isUpdating}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            setLocal((prev) => ({ ...prev, wastagePercent: Number(e.target.value || 0) }))
          }
          onBlur={handleBlur}
        />
      </TableCell>

      <TableCell className="text-right">
        <Button
          size="icon"
          variant="ghost"
          disabled={isDeleting}
          onClick={() => onDelete(line.id)}
        >
          {isDeleting
            ? <Loader2 className="h-4 w-4 animate-spin" />
            : <Trash2 className="h-4 w-4 text-red-600" />
          }
        </Button>
      </TableCell>
    </TableRow>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function StyleDetailPage() {
  const params = useParams<{ id: string }>();
  const id     = params.id;
  const queryClient = useQueryClient();

  // ── Fetch style ────────────────────────────────────────────────────────────
  const styleQuery = useQuery<StyleDetail>({
    queryKey: ['style', id],
    queryFn:  async () => {
      const res  = await fetch(`/api/styles/${id}`, { credentials: 'include' });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Failed to load style');
      return json.data;
    },
  });

  // ── Fetch orders that use this style ───────────────────────────────────────
  const ordersQuery = useQuery<OrderRow[]>({
    queryKey: ['style-orders', id],
    queryFn:  async () => {
      const res  = await fetch(`/api/orders?styleId=${id}`, { credentials: 'include' });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Failed to load orders');
      return json.data;
    },
  });

  // ── Local state for Details tab ────────────────────────────────────────────
  const [detailState, setDetailState] = useState<Partial<StyleDetail> | null>(null);

  useEffect(() => {
    if (styleQuery.data) setDetailState(styleQuery.data);
  }, [styleQuery.data]);

  const bom = useMemo(() => styleQuery.data?.bom ?? null, [styleQuery.data]);

  // ── New BOM line form ──────────────────────────────────────────────────────
  const [newBomLine, setNewBomLine] = useState<Partial<BomLine>>({
    itemType:         'fabric',
    uom:              'meter',
    quantityPerPiece: 1,
    wastagePercent:   0,
    itemCode:         '',
    itemDescription:  '',
  });

  // Per-row loading indicators
  const [deletingLineId, setDeletingLineId] = useState<string | null>(null);
  const [updatingLineId, setUpdatingLineId] = useState<string | null>(null);

  // ── Mutations ──────────────────────────────────────────────────────────────

  const updateStyleMutation = useMutation({
    mutationFn: async () => {
      if (!detailState) return;
      const payload = {
        styleName:   detailState.styleName,
        buyerId:     detailState.buyerId,
        season:      detailState.season,
        year:        detailState.year,
        category:    detailState.category,
        gender:      detailState.gender,
        description: detailState.description,
        status:      detailState.status,
      };
      const res  = await fetch(`/api/styles/${id}`, {
        method:      'PUT',
        credentials: 'include',
        headers:     { 'Content-Type': 'application/json' },
        body:        JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Failed to update style');
      return json.data;
    },
    onSuccess: (data: StyleDetail) => {
      queryClient.invalidateQueries({ queryKey: ['style', id] });
      toast.success('Changes have been saved.');       // ← sonner
      setDetailState(data);
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to update style.');  // ← sonner
    },
  });

  const updateBomLineMutation = useMutation({
    mutationFn: async (line: BomLine) => {
      setUpdatingLineId(line.id);
      const res  = await fetch(`/api/styles/${id}/bom/${line.id}`, {
        method:      'PUT',
        credentials: 'include',
        headers:     { 'Content-Type': 'application/json' },
        body:        JSON.stringify({
          itemType:         line.itemType,
          itemCode:         line.itemCode,
          itemDescription:  line.itemDescription,
          uom:              line.uom,
          quantityPerPiece: line.quantityPerPiece,
          wastagePercent:   line.wastagePercent,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Failed to update BOM line');
      return json.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['style', id] });
      toast.success('BOM line updated.');              // ← sonner
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to update BOM line.');  // ← sonner
    },
    onSettled: () => setUpdatingLineId(null),
  });

  const addBomLineMutation = useMutation({
    mutationFn: async () => {
      if (!newBomLine.itemCode?.trim() || !newBomLine.itemDescription?.trim()) {
        throw new Error('Item code and description are required.');
      }
      const res  = await fetch(`/api/styles/${id}/bom`, {
        method:      'POST',
        credentials: 'include',
        headers:     { 'Content-Type': 'application/json' },
        body:        JSON.stringify({
          itemType:         newBomLine.itemType,
          itemCode:         newBomLine.itemCode.trim(),
          itemDescription:  newBomLine.itemDescription.trim(),
          uom:              newBomLine.uom,
          quantityPerPiece: newBomLine.quantityPerPiece,
          wastagePercent:   newBomLine.wastagePercent ?? 0,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Failed to add BOM line');
      return json.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['style', id] });
      toast.success('Material added successfully.');   // ← sonner
      setNewBomLine({
        itemType: 'fabric', uom: 'meter',
        quantityPerPiece: 1, wastagePercent: 0,
        itemCode: '', itemDescription: '',
      });
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to add BOM line.');  // ← sonner
    },
  });

  const deleteBomLineMutation = useMutation({
    mutationFn: async (lineId: string) => {
      setDeletingLineId(lineId);
      const res  = await fetch(`/api/styles/${id}/bom/${lineId}`, {
        method: 'DELETE', credentials: 'include',
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Failed to delete BOM line');
      return json;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['style', id] });
      toast.success('Material removed.');              // ← sonner
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to delete BOM line.');  // ← sonner
    },
    onSettled: () => setDeletingLineId(null),
  });

  // ─── Loading / error states ────────────────────────────────────────────────

  if (styleQuery.isLoading || !detailState) {
    return (
      <div className="flex h-40 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  if (styleQuery.isError) {
    return <div className="text-center text-sm text-red-600">Failed to load style.</div>;
  }

  const style = detailState as StyleDetail;

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-muted-foreground">{style.styleCode}</span>
            <StatusBadge status={style.status} />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">{style.styleName}</h1>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => styleQuery.refetch()}>
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={() => updateStyleMutation.mutate()}
            disabled={updateStyleMutation.isPending}
          >
            {updateStyleMutation.isPending
              ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Saving...</>
              : <><Save className="mr-2 h-4 w-4" />Save</>
            }
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="details" className="space-y-4">
        <TabsList>
          <TabsTrigger value="details">Details</TabsTrigger>
          <TabsTrigger value="bom">BOM</TabsTrigger>
          <TabsTrigger value="colors">Colors</TabsTrigger>
          <TabsTrigger value="orders">Orders</TabsTrigger>
        </TabsList>

        {/* ── DETAILS TAB ─────────────────────────────────────────────────── */}
        <TabsContent value="details">
          <div className="grid gap-4 rounded-md border bg-card p-4 md:grid-cols-2">

            <div className="space-y-1">
              <Label>Style Code</Label>
              <Input value={style.styleCode} disabled />
            </div>

            <div className="space-y-1">
              <Label>Style Name</Label>
              <Input
                value={style.styleName}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setDetailState((prev) => prev ? { ...prev, styleName: e.target.value } : prev)
                }
              />
            </div>

            <div className="space-y-1">
              <Label>Season</Label>
              <Input
                value={style.season ?? ''}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setDetailState((prev) => prev ? { ...prev, season: e.target.value } : prev)
                }
              />
            </div>

            <div className="space-y-1">
              <Label>Year</Label>
              <Input
                type="number"
                value={style.year}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setDetailState((prev) =>
                    prev ? { ...prev, year: Number(e.target.value || 0) } : prev,
                  )
                }
              />
            </div>

            <div className="space-y-1">
              <Label>Category</Label>
              <Select
                value={style.category}
                onValueChange={(v: string) =>
                  setDetailState((prev) =>
                    prev ? { ...prev, category: v as 'woven' | 'knit' } : prev,
                  )
                }
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="woven">Woven</SelectItem>
                  <SelectItem value="knit">Knit</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label>Gender</Label>
              <Select
                value={style.gender}
                onValueChange={(v: string) =>
                  setDetailState((prev) =>
                    prev ? { ...prev, gender: v as 'men' | 'women' | 'kids' | 'unisex' } : prev,
                  )
                }
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="men">Men</SelectItem>
                  <SelectItem value="women">Women</SelectItem>
                  <SelectItem value="kids">Kids</SelectItem>
                  <SelectItem value="unisex">Unisex</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label>Status</Label>
              <Select
                value={style.status}
                onValueChange={(v: string) =>
                  setDetailState((prev) =>
                    prev ? { ...prev, status: v as StyleStatus } : prev,
                  )
                }
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="development">Development</SelectItem>
                  <SelectItem value="discontinued">Discontinued</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="md:col-span-2 space-y-1">
              <Label>Description</Label>
              <Textarea
                rows={4}
                value={style.description ?? ''}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                  setDetailState((prev) =>
                    prev ? { ...prev, description: e.target.value } : prev,
                  )
                }
              />
            </div>
          </div>
        </TabsContent>

        {/* ── BOM TAB ─────────────────────────────────────────────────────── */}
        <TabsContent value="bom">
          <div className="space-y-4 rounded-md border bg-card p-4">
            <div>
              <p className="text-sm font-medium">Bill of Materials</p>
              <p className="text-xs text-muted-foreground">Version {bom?.version ?? 1}</p>
            </div>

            <div className="rounded-md border bg-background">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item Type</TableHead>
                    <TableHead>Item Code</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>UOM</TableHead>
                    <TableHead className="text-right">Qty/Piece</TableHead>
                    <TableHead className="text-right">Wastage %</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>

                <TableBody>
                  {/* Existing BOM lines */}
                  {bom?.lines && bom.lines.length > 0 ? (
                    bom.lines.map((line) => (
                      <BomRow
                        key={line.id}
                        line={line}
                        onUpdate={(updated) => updateBomLineMutation.mutate(updated)}
                        onDelete={(lineId) => deleteBomLineMutation.mutate(lineId)}
                        isUpdating={updatingLineId === line.id}
                        isDeleting={deletingLineId === line.id}
                      />
                    ))
                  ) : (
                    <TableRow>
                      <TableCell
                        colSpan={7}
                        className="py-6 text-center text-xs text-muted-foreground"
                      >
                        No materials defined. Add your first material below.
                      </TableCell>
                    </TableRow>
                  )}

                  {/* New BOM line row */}
                  <TableRow className="bg-muted/30">
                    <TableCell>
                      <Select
                        value={newBomLine.itemType as string}
                        onValueChange={(v: string) =>
                          setNewBomLine((prev) => ({ ...prev, itemType: v }))
                        }
                      >
                        <SelectTrigger className="h-8">
                          <SelectValue placeholder="Type" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="fabric">Fabric</SelectItem>
                          <SelectItem value="lining">Lining</SelectItem>
                          <SelectItem value="interlining">Interlining</SelectItem>
                          <SelectItem value="button">Button</SelectItem>
                          <SelectItem value="zipper">Zipper</SelectItem>
                          <SelectItem value="label">Label</SelectItem>
                          <SelectItem value="thread">Thread</SelectItem>
                          <SelectItem value="other">Other</SelectItem>
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell>
                      <Input
                        className="h-8"
                        placeholder="Code"
                        value={newBomLine.itemCode ?? ''}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                          setNewBomLine((prev) => ({ ...prev, itemCode: e.target.value }))
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        className="h-8"
                        placeholder="Description"
                        value={newBomLine.itemDescription ?? ''}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                          setNewBomLine((prev) => ({ ...prev, itemDescription: e.target.value }))
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <Select
                        value={newBomLine.uom as string}
                        onValueChange={(v: string) =>
                          setNewBomLine((prev) => ({ ...prev, uom: v }))
                        }
                      >
                        <SelectTrigger className="h-8">
                          <SelectValue placeholder="UOM" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="meter">Meter</SelectItem>
                          <SelectItem value="yard">Yard</SelectItem>
                          <SelectItem value="kg">Kg</SelectItem>
                          <SelectItem value="pcs">Pcs</SelectItem>
                          <SelectItem value="dozen">Dozen</SelectItem>
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell className="text-right">
                      <Input
                        className="h-8 text-right"
                        type="number"
                        step="0.00001"
                        value={newBomLine.quantityPerPiece ?? 1}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                          setNewBomLine((prev) => ({
                            ...prev,
                            quantityPerPiece: Number(e.target.value || 0),
                          }))
                        }
                      />
                    </TableCell>
                    <TableCell className="text-right">
                      <Input
                        className="h-8 text-right"
                        type="number"
                        step="0.01"
                        value={newBomLine.wastagePercent ?? 0}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                          setNewBomLine((prev) => ({
                            ...prev,
                            wastagePercent: Number(e.target.value || 0),
                          }))
                        }
                      />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="icon"
                        variant="ghost"
                        disabled={addBomLineMutation.isPending}
                        onClick={() => addBomLineMutation.mutate()}
                        title="Add material"
                      >
                        {addBomLineMutation.isPending
                          ? <Loader2 className="h-4 w-4 animate-spin" />
                          : <Plus className="h-4 w-4" />
                        }
                      </Button>
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          </div>
        </TabsContent>

        {/* ── COLORS TAB ──────────────────────────────────────────────────── */}
        <TabsContent value="colors">
          <div className="space-y-4 rounded-md border bg-card p-4">
            {style.colorways.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No colorways defined for this style.
              </p>
            ) : (
              <div className="grid gap-4 md:grid-cols-3 lg:grid-cols-4">
                {style.colorways.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-col gap-2 rounded-md border bg-background p-3 text-xs"
                  >
                    <div
                      className="h-20 rounded-md border"
                      style={{
                        backgroundColor:
                          c.colorCode && /^#/.test(c.colorCode) ? c.colorCode : '#ffffff',
                      }}
                    />
                    <div className="space-y-1">
                      <p className="text-sm font-medium">{c.colorName}</p>
                      <p className="text-[11px] text-muted-foreground">
                        Pantone: {c.pantoneCode || '—'}
                      </p>
                      <Badge
                        variant={
                          c.status === 'approved' ? 'default'  :
                          c.status === 'pending'  ? 'outline'  :
                                                    'secondary'
                        }
                        className="w-fit"
                      >
                        {c.status}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </TabsContent>

        {/* ── ORDERS TAB ──────────────────────────────────────────────────── */}
        <TabsContent value="orders">
          <div className="space-y-4 rounded-md border bg-card p-4">
            {ordersQuery.isLoading ? (
              <div className="flex h-24 items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
            ) : ordersQuery.isError ? (
              <p className="text-sm text-red-600">Failed to load orders.</p>
            ) : ordersQuery.data && ordersQuery.data.length > 0 ? (
              <div className="rounded-md border bg-background">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Order No</TableHead>
                      <TableHead>Buyer</TableHead>
                      <TableHead className="text-right">Quantity</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {ordersQuery.data.map((o) => (
                      <TableRow key={o.id}>
                        <TableCell>{o.orderNo}</TableCell>
                        <TableCell>{o.buyerName}</TableCell>
                        <TableCell className="text-right">{o.quantity}</TableCell>
                        <TableCell>{o.status}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                No orders found using this style.
              </p>
            )}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}