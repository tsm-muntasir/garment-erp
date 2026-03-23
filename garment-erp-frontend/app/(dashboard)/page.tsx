'use client';

import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import {
  ShoppingBag,
  Scissors,
  Factory,
  Package,
  CheckSquare,
  Ship,
  DollarSign,
  Users,
} from 'lucide-react';

const modules = [
  {
    title: 'Styles',
    description: 'Manage styles, BOM, colorways and tech packs',
    icon: Scissors,
    href: '/styles',
    color: 'bg-violet-100 text-violet-700',
  },
  {
    title: 'Orders',
    description: 'Buyer orders, costing sheets and sample tracking',
    icon: ShoppingBag,
    href: '/orders',
    color: 'bg-blue-100 text-blue-700',
  },
  {
    title: 'Production',
    description: 'Line loading, work orders and WIP tracking',
    icon: Factory,
    href: '/production',
    color: 'bg-orange-100 text-orange-700',
  },
  {
    title: 'Inventory',
    description: 'Fabric rolls, trims and warehouse management',
    icon: Package,
    href: '/inventory',
    color: 'bg-emerald-100 text-emerald-700',
  },
  {
    title: 'Quality Control',
    description: 'AQL inspections, defect tracking and reports',
    icon: CheckSquare,
    href: '/qc',
    color: 'bg-red-100 text-red-700',
  },
  {
    title: 'Shipments',
    description: 'Packing lists, invoices and logistics tracking',
    icon: Ship,
    href: '/shipments',
    color: 'bg-cyan-100 text-cyan-700',
  },
  {
    title: 'Finance',
    description: 'Order P&L, invoicing and accounts receivable',
    icon: DollarSign,
    href: '/finance',
    color: 'bg-yellow-100 text-yellow-700',
  },
  {
    title: 'HR & Payroll',
    description: 'Workers, attendance and monthly payroll',
    icon: Users,
    href: '/hr',
    color: 'bg-pink-100 text-pink-700',
  },
];

export default function DashboardPage() {
  const router = useRouter();

  return (
    <div className="space-y-8">

      {/* Header */}
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">
          Garment ERP
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Select a module below to get started.
        </p>
      </div>

      {/* Status bar */}
      <div className="flex items-center gap-3 rounded-md border bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
        <span className="h-2 w-2 rounded-full bg-emerald-500" />
        System running — frontend connected. Start your backend to load live data.
      </div>

      {/* Module grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {modules.map((mod) => {
          const Icon = mod.icon;
          return (
            <button
              key={mod.href}
              onClick={() => router.push(mod.href)}
              className="flex flex-col items-start gap-3 rounded-lg border bg-card p-5 text-left shadow-sm transition-all hover:border-foreground/20 hover:shadow-md"
            >
              <div className={`rounded-md p-2 ${mod.color}`}>
                <Icon className="h-5 w-5" />
              </div>
              <div>
                <p className="font-medium">{mod.title}</p>
                <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                  {mod.description}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Quick link to styles (only built module so far) */}
      <div className="rounded-md border bg-card p-5">
        <p className="text-sm font-medium mb-3">Ready to use now</p>
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => router.push('/styles')}>
            <Scissors className="mr-2 h-4 w-4" />
            Go to Styles
          </Button>
          <Button variant="outline" onClick={() => router.push('/styles/new')}>
            + New Style
          </Button>
        </div>
      </div>

    </div>
  );
}