'use client';

import { useParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';
import CostingSheet from '@/components/costing/CostingSheet';
import { Button } from '@/components/ui/button';
import { ArrowLeft } from 'lucide-react';

export default function CostingPage() {
  const params  = useParams<{ id: string }>();
  const router  = useRouter();
  const orderId = params.id;

  const { data, isLoading } = useQuery({
    queryKey: ['order', orderId],
    queryFn: async () => {
      // FIX: use apiFetch — sends Authorization: Bearer <token> automatically
      const res  = await apiFetch(`/api/orders/${orderId}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error('Failed to load order');
      return json.data;
    },
  });

  const lines = data?.lines ?? [];

  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Costing Sheet</h1>
          <p className="text-sm text-muted-foreground">
            Order: {data?.orderNo ?? orderId}
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="flex h-40 items-center justify-center">
          <p className="text-sm text-muted-foreground">Loading order...</p>
        </div>
      ) : lines.length === 0 ? (
        <div className="rounded-md border bg-card p-12 text-center">
          <p className="text-sm text-muted-foreground">
            No order lines found. Add styles to this order first.
          </p>
          <Button
            className="mt-4"
            variant="outline"
            onClick={() => router.back()}
          >
            Go Back
          </Button>
        </div>
      ) : (
        <div className="space-y-8">
          {lines.map((line: any, index: number) => (
            <div key={line.id} className="rounded-md border bg-card p-6">
              {/* Line header */}
              <div className="mb-4 pb-4 border-b">
                <p className="text-xs font-mono text-muted-foreground">
                  Line {index + 1}
                </p>
                <h2 className="text-base font-semibold">
                  {line.styleCode} — {line.styleName}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {line.colorName} · {line.totalQuantity?.toLocaleString()} pcs
                  {line.unitPrice ? ` · ${data?.currency ?? 'USD'} ${line.unitPrice}` : ''}
                </p>
              </div>

              {/* Costing sheet component */}
              <CostingSheet
                orderId={orderId}
                lineId={line.id}
                currency={data?.currency ?? 'USD'}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}