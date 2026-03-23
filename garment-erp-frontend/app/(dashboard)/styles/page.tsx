'use client';

import React, { useMemo, useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import { Eye, Pencil, Trash2 } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type StyleStatus = 'active' | 'development' | 'discontinued';

interface Style {
  id: string;
  styleCode: string;
  styleName: string;
  buyerId: string;
  buyerName?: string;
  season: string | null;
  year: number;
  category: 'woven' | 'knit';
  status: StyleStatus;
}

interface StylesResponse {
  styles: Style[];
  total: number;
  page: number;
  totalPages: number;
  limit: number;
}

interface Buyer {
  id: string;
  company_name?: string;
  companyName?: string;
}

const PAGE_SIZE = 20;

// ─── Debounce hook ────────────────────────────────────────────────────────────

function useDebouncedValue<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState<T>(value);
  useEffect(() => {
    const handle = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(handle);
  }, [value, delay]);
  return debounced;
}

// ─── Status badge ─────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: StyleStatus }) {
  const color =
    status === 'active'
      ? 'bg-emerald-100 text-emerald-800'
      : status === 'development'
      ? 'bg-amber-100 text-amber-800'
      : 'bg-slate-200 text-slate-800';
  const label =
    status === 'active'
      ? 'Active'
      : status === 'development'
      ? 'Development'
      : 'Discontinued';
  return <Badge className={color}>{label}</Badge>;
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function StylesPage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [page, setPage]       = useState(1);
  const [search, setSearch]   = useState('');
  const [buyerId, setBuyerId] = useState<string>('all');
  const [season, setSeason]   = useState('');
  const [category, setCategory] = useState<'all' | 'woven' | 'knit'>('all');
  const [status, setStatus]   = useState<'all' | StyleStatus>('all');

  const debouncedSearch = useDebouncedValue(search, 300);

  // ── Fetch buyers ──────────────────────────────────────────────────────────
  const buyersQuery = useQuery<Buyer[]>({
    queryKey: ['buyers'],
    queryFn: async () => {
      // FIX: use apiFetch — sends Authorization: Bearer <token> automatically
      const res  = await apiFetch('/api/buyers');
      const json = await res.json();
      if (!res.ok || !json.success) return [];
      return json.data;
    },
  });

  // ── Fetch styles ──────────────────────────────────────────────────────────
  const stylesQuery = useQuery<StylesResponse>({
    queryKey: ['styles', { page, search: debouncedSearch, buyerId, season, category, status }],
    queryFn: async (): Promise<StylesResponse> => {
      const params = new URLSearchParams();
      params.set('page',  String(page));
      params.set('limit', String(PAGE_SIZE));
      if (debouncedSearch)        params.set('search',   debouncedSearch);
      if (buyerId && buyerId !== 'all') params.set('buyerId', buyerId);
      if (season)                 params.set('season',   season);
      if (category !== 'all')     params.set('category', category);
      if (status   !== 'all')     params.set('status',   status);

      // FIX: use apiFetch — sends Authorization: Bearer <token> automatically
      const res  = await apiFetch(`/api/styles?${params.toString()}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Failed to load styles');
      return json.data as StylesResponse;
    },
    placeholderData: (previousData) => previousData,
  });

  // ── Delete mutation ────────────────────────────────────────────────────────
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      // FIX: use apiFetch — sends Authorization: Bearer <token> automatically
      const res  = await apiFetch(`/api/styles/${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Failed to delete style');
      return json;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['styles'] });
      toast.success('Style deleted');
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to delete style.');
    },
  });

  // ── Derived values ─────────────────────────────────────────────────────────
  const styles     = stylesQuery.data?.styles     ?? [];
  const total      = stylesQuery.data?.total      ?? 0;
  const totalPages = stylesQuery.data?.totalPages ?? 1;
  const start      = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const end        = Math.min(page * PAGE_SIZE, total);
  const isLoading  = stylesQuery.isLoading;
  const isFetching = stylesQuery.isFetching;

  const buyerOptions = useMemo(
    () =>
      (buyersQuery.data || []).map((b) => ({
        id:   b.id,
        name: b.companyName || b.company_name || 'Unknown',
      })),
    [buyersQuery.data],
  );

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Styles</h1>
        <Button onClick={() => router.push('/styles/new')}>+ New Style</Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-4 rounded-md border bg-card p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <Input
            placeholder="Search styles..."
            value={search}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full md:max-w-md"
          />
        </div>

        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <Select
            value={buyerId}
            onValueChange={(v: string) => { setBuyerId(v); setPage(1); }}
          >
            <SelectTrigger className="w-full md:w-56">
              <SelectValue placeholder="Buyer" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Buyers</SelectItem>
              {buyerOptions.map((b) => (
                <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Input
            placeholder="Season (e.g. SS25)"
            value={season}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
              setSeason(e.target.value);
              setPage(1);
            }}
            className="w-full md:w-40"
          />

          <Select
            value={category}
            onValueChange={(v: string) => {
              setCategory(v as 'all' | 'woven' | 'knit');
              setPage(1);
            }}
          >
            <SelectTrigger className="w-full md:w-40">
              <SelectValue placeholder="Category" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Categories</SelectItem>
              <SelectItem value="woven">Woven</SelectItem>
              <SelectItem value="knit">Knit</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={status}
            onValueChange={(v: string) => {
              setStatus(v as 'all' | StyleStatus);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-full md:w-44">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="development">Development</SelectItem>
              <SelectItem value="discontinued">Discontinued</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-md border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Style Code</TableHead>
              <TableHead>Style Name</TableHead>
              <TableHead>Buyer</TableHead>
              <TableHead>Season</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {isLoading || isFetching ? (
              Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={7}>
                    <div className="h-6 animate-pulse rounded bg-muted" />
                  </TableCell>
                </TableRow>
              ))
            ) : styles.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center">
                  <div className="space-y-3">
                    <p className="text-sm text-muted-foreground">
                      No styles found. Create your first style.
                    </p>
                    <Button size="sm" onClick={() => router.push('/styles/new')}>
                      + Create Style
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              styles.map((style) => {
                const buyerName =
                  buyerOptions.find((b) => b.id === style.buyerId)?.name ||
                  style.buyerName ||
                  '—';
                return (
                  <TableRow key={style.id}>
                    <TableCell className="font-mono text-xs">{style.styleCode}</TableCell>
                    <TableCell>{style.styleName}</TableCell>
                    <TableCell>{buyerName}</TableCell>
                    <TableCell>{style.season || '—'}</TableCell>
                    <TableCell className="capitalize">{style.category}</TableCell>
                    <TableCell>
                      <StatusBadge status={style.status} />
                    </TableCell>
                    <TableCell className="flex justify-end gap-2">
                      <Button
                        size="icon" variant="ghost"
                        onClick={() => router.push(`/styles/${style.id}`)}
                        aria-label="View"
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon" variant="ghost"
                        onClick={() => router.push(`/styles/${style.id}`)}
                        aria-label="Edit"
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button size="icon" variant="ghost" aria-label="Delete">
                            <Trash2 className="h-4 w-4 text-red-600" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Delete style?</AlertDialogTitle>
                            <AlertDialogDescription>
                              This will soft delete the style. You can&apos;t use it
                              in new orders after deletion.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() => deleteMutation.mutate(style.id)}
                            >
                              Delete
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t px-4 py-3 text-sm text-muted-foreground">
          <div>
            {total > 0
              ? <>Showing {start}–{end} of {total}</>
              : <>Showing 0 of 0</>
            }
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm" variant="outline"
              disabled={page <= 1 || isFetching}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <span>Page {page} of {totalPages}</span>
            <Button
              size="sm" variant="outline"
              disabled={page >= totalPages || isFetching}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}