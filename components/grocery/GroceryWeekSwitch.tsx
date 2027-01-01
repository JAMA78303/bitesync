import Link from "next/link";

type Props = {
  /** Mondays, YYYY-MM-DD. */
  thisWeek: string;
  nextWeek: string;
  current: "this" | "next";
};

/** This week's list or next week's: late in the week there is one of each. */
export function GroceryWeekSwitch({ thisWeek, nextWeek, current }: Props) {
  const items = [
    { key: "this", href: `/grocery?week=${thisWeek}`, label: "This week" },
    { key: "next", href: `/grocery?week=${nextWeek}`, label: "Next week" },
  ] as const;
  return (
    <nav aria-label="Which week" className="mt-3 flex gap-5">
      {items.map((item) =>
        item.key === current ? (
          <span
            key={item.key}
            aria-current="page"
            className="inline-flex min-h-11 items-center border-b-2 border-[var(--accent-lime)] text-sm font-semibold text-[var(--text-on-header)]"
          >
            {item.label}
          </span>
        ) : (
          <Link
            key={item.key}
            href={item.href}
            className="inline-flex min-h-11 items-center border-b-2 border-transparent text-sm font-semibold text-[var(--text-on-header-muted)] transition-colors hover:text-[var(--text-on-header)]"
          >
            {item.label}
          </Link>
        ),
      )}
    </nav>
  );
}
