"use client";

import type { ReactNode } from "react";
import { GroceryPantrySwitch } from "@/components/grocery/GroceryPantrySwitch";
import { useGroceryCounts } from "@/components/grocery/GroceryTicks";
import { ds } from "@/lib/ui/classes";

type Props = {
 subtitle: string;
 /** The server's counts. Above a list, the ticks made on the page replace them. */
 total: number;
 checked: number;
 actions?: ReactNode;
 /** This week or next week, when there is a list for both. */
 weekSwitch?: ReactNode;
};

export function GroceryHeader({ subtitle, actions, weekSwitch, ...counts }: Props) {
 const { checked, total } = useGroceryCounts(counts);
 const pct = total > 0 ? (checked / total) * 100 : 0;

 return (
 <header className={ds.gradientHeader}>
 <div className="mb-1 flex items-start justify-between gap-3">
 <div className="min-w-0">
 <span className={ds.kicker}>SHOP ONCE</span>
 <h1 className={`mb-1.5 ${ds.pageTitle}`}>Grocery List</h1>
 <p className={ds.pageSubtitle}>{subtitle}</p>
 </div>
 <div className={`${ds.headerStatCard} shrink-0 text-center`}>
 <p className={ds.headerStatValue}>
 {checked}/{total}
 </p>
 <p className={ds.headerStatLabel}>ticked</p>
 </div>
 </div>

 <GroceryPantrySwitch current="list" />
 {weekSwitch}

 <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/15">
 <div
 className="h-full rounded-full bg-[var(--accent-lime)] transition-all duration-500"
 style={{ width: `${pct}%` }}
 />
 </div>

 {actions ? <div className="mt-4">{actions}</div> : null}

 <p className={`mt-3 text-2xs ${ds.headerStatLabel}`}>
 Quantities use shopping units (slices → loaf, cloves → bulb). Pantry items are left off new lists.
 </p>
 </header>
 );
}
