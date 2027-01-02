import { ShoppingCart } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";

export function GroceryEmptyState({ weekStart }: { weekStart: string }) {
 return (
 <EmptyState
 icon={ShoppingCart}
 title="No grocery list yet"
 description="Plan meals for the week, then generate your list from the planner"
 action={{ href: `/planner?week=${weekStart}`, label: "Open planner" }}
 secondaryAction={{ href: "/sample-week", label: "See a sample week" }}
 />
 );
}
