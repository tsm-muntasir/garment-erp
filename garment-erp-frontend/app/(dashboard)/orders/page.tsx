"use client";

import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface Order {
  id: string;
  orderNo: string;
  buyerName: string;
  poNumber: string;
  shipDate: string;
  status: string;
  totalQuantity: number;
  totalValue: number;
  currency: string;
}

function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = {
    draft: "bg-slate-100 text-slate-700",
    confirmed: "bg-blue-100 text-blue-700",
    in_production: "bg-amber-100 text-amber-700",
    shipped: "bg-violet-100 text-violet-700",
    closed: "bg-emerald-100 text-emerald-700",
    cancelled: "bg-red-100 text-red-700",
  };
  return (
    <Badge className={colors[status] ?? "bg-slate-100 text-slate-700"}>
      {status.replace("_", " ")}
    </Badge>
  );
}

export default function OrdersPage() {
  const router = useRouter();

  const { data, isLoading } = useQuery({
    queryKey: ["orders"],
    queryFn: async () => {
      const res = await fetch("/api/orders?limit=20", {
        credentials: "include",
      });
      const json = await res.json();
      if (!res.ok || !json.success) return { orders: [] };
      return json.data;
    },
  });

  const orders: Order[] = data?.orders ?? [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Orders</h1>
        <Button onClick={() => router.push("/orders/new")}>+ New Order</Button>
      </div>

      <div className="rounded-md border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Order No</TableHead>
              <TableHead>Buyer</TableHead>
              <TableHead>PO Number</TableHead>
              <TableHead>Ship Date</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Qty</TableHead>
              <TableHead className="text-right">Value</TableHead>
              {/* ← NEW COLUMN HEADER */}
              <TableHead className="text-center">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  {/* ← updated colSpan from 7 to 8 to match new column */}
                  <TableCell colSpan={8}>
                    <div className="h-6 animate-pulse rounded bg-muted" />
                  </TableCell>
                </TableRow>
              ))
            ) : orders.length === 0 ? (
              <TableRow>
                {/* ← updated colSpan from 7 to 8 */}
                <TableCell colSpan={8} className="py-12 text-center">
                  <p className="text-sm text-muted-foreground mb-3">
                    No orders yet. Create your first order.
                  </p>
                  <Button size="sm" onClick={() => router.push("/orders/new")}>
                    + New Order
                  </Button>
                </TableCell>
              </TableRow>
            ) : (
              orders.map((order) => (
                <TableRow
                  key={order.id}
                  className="cursor-pointer hover:bg-muted/50"
                  onClick={() => router.push(`/orders/${order.id}`)}
                >
                  <TableCell className="font-mono text-xs font-semibold">
                    {order.orderNo}
                  </TableCell>
                  <TableCell>{order.buyerName || "—"}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {order.poNumber || "—"}
                  </TableCell>
                  <TableCell>{order.shipDate?.split("T")[0] ?? "—"}</TableCell>
                  <TableCell>
                    <StatusBadge status={order.status} />
                  </TableCell>
                  <TableCell className="text-right font-mono">
                    {order.totalQuantity?.toLocaleString()}
                  </TableCell>
                  <TableCell className="text-right font-mono">
                    {order.currency}{" "}
                    {order.totalValue?.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </TableCell>

                  {/* ← NEW COSTING BUTTON CELL */}
                  <TableCell
                    className="text-center"
                    onClick={(e) => e.stopPropagation()} // prevents row click navigating to order detail
                  >
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => router.push(`/orders/${order.id}/costing`)}
                    >
                      Costing
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={(e) => {
                        e.stopPropagation();
                        router.push(`/orders/${order.id}/samples`);
                      }}
                    >
                      Samples
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
