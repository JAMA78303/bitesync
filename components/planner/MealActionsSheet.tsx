"use client";

import { Ban, Trash2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { ModalPortal } from "@/components/ui/ModalPortal";

type Props = {
  mealName: string;
  /** Hidden for quick adds: there's no recipe to stop suggesting. */
  canDontSuggest: boolean;
  onDontSuggest: () => void;
  onRemove: () => void;
  onClose: () => void;
};

/**
 * The less common things to do with a planned meal, behind the card's "More"
 * button: a bottom sheet on a phone, a small dialog on wider screens. Rendered
 * on document.body so the planner grid's scroll box can't clip it.
 */
export function MealActionsSheet({ mealName, canDontSuggest, onDontSuggest, onRemove, onClose }: Props) {
  const firstRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Focus moves into the sheet when it opens and back to the More button when it closes.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    firstRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onCloseRef.current();
    }
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, []);

  const item =
    "flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left hover:bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-action)]";

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[100] flex items-end justify-center bg-black/40 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center sm:p-4"
        onClick={onClose}
        role="presentation"
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="meal-actions-title"
          className="w-full max-w-sm rounded-2xl border border-[var(--border-default)] bg-[var(--surface-card)] p-2 shadow-xl"
          onClick={(e) => e.stopPropagation()}
        >
          <h2
            id="meal-actions-title"
            className="truncate px-3 pb-1 pt-2 text-sm font-semibold text-[var(--text-primary)]"
            title={mealName}
          >
            {mealName}
          </h2>
          {canDontSuggest ? (
            <button ref={firstRef} type="button" className={item} onClick={onDontSuggest}>
              <Ban className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-[var(--text-primary)]">Don&apos;t suggest this again</span>
                <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">
                  Swaps it out from this week on and moves it to Archived recipes. You can restore it from Recipes.
                </span>
              </span>
            </button>
          ) : null}
          <button ref={canDontSuggest ? undefined : firstRef} type="button" className={item} onClick={onRemove}>
            <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden />
            <span className="block text-sm font-medium text-[var(--text-primary)]">Remove from plan</span>
          </button>
          <button
            type="button"
            className="mt-1 w-full rounded-xl px-3 py-3 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-action)]"
            onClick={onClose}
          >
            Cancel
          </button>
        </div>
      </div>
    </ModalPortal>
  );
}
