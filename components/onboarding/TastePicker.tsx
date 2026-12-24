"use client";

import type { TasteGroup, TasteId } from "@/lib/onboarding/tastes";

type Props = {
  groups: TasteGroup[];
  selected: TasteId[];
  onChange: (next: TasteId[]) => void;
  disabled?: boolean;
};

/** Tap-to-choose foods and dishes for the first planned week. All optional. */
export function TastePicker({ groups, selected, onChange, disabled = false }: Props) {
  function toggle(id: TasteId) {
    onChange(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);
  }

  return (
    <div className="space-y-5">
      {groups.map((group) => (
        <div key={group.key} role="group" aria-labelledby={`taste-${group.key}`}>
          <p id={`taste-${group.key}`} className="mb-2 text-sm font-medium text-[var(--text-secondary)]">
            {group.title}
          </p>
          <div className="flex flex-wrap gap-2">
            {group.options.map((option) => {
              const isSelected = selected.includes(option.id);
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={isSelected}
                  disabled={disabled}
                  onClick={() => toggle(option.id)}
                  className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium transition-colors ${
                    isSelected
                      ? "border-[var(--btn-primary-bg)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]"
                      : "border-[var(--border-default)] bg-[var(--surface-input)] text-[var(--text-secondary)] hover:border-[var(--brand-action)]"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          {group.hint ? <p className="mt-2 text-xs text-[var(--text-muted)]">{group.hint}</p> : null}
        </div>
      ))}
    </div>
  );
}
