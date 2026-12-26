"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { PLAN_MY_WEEK_CTA } from "@/components/calculator/cta";
import { convertRawCooked, MAX_GRAMS, RAW_COOKED_FOODS, type WeighedAs } from "@/lib/calculator/rawCooked";
import { ds } from "@/lib/ui/classes";

const grams = (n: number) => `${n.toLocaleString("en-GB")} g`;

/**
 * Starts on the question people search most ("300g cooked rice raw weight"),
 * so the page already shows an answer before anyone types.
 */
export function RawCookedConverter() {
  const id = useId();
  const [foodId, setFoodId] = useState<string>(RAW_COOKED_FOODS[0].id);
  const [amount, setAmount] = useState("300");
  const [weighedAs, setWeighedAs] = useState<WeighedAs>("cooked");

  const food = RAW_COOKED_FOODS.find((f) => f.id === foodId) ?? RAW_COOKED_FOODS[0];
  const typed = amount.trim() === "" ? null : Number(amount);
  const result = typed === null ? null : convertRawCooked(food, typed, weighedAs);
  const uncookedLabel = food.uncooked === "dry" ? "Dry" : "Raw";

  return (
    <section aria-labelledby={`${id}-title`} className={`${ds.formCard} mt-6`}>
      <h2 id={`${id}-title`} className="font-display text-lg font-bold text-[var(--text-primary)]">
        Convert a weight
      </h2>

      <div className="space-y-1.5">
        <label htmlFor={`${id}-food`} className={ds.label}>
          Food
        </label>
        <select id={`${id}-food`} className={ds.input} value={foodId} onChange={(e) => setFoodId(e.target.value)}>
          {RAW_COOKED_FOODS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor={`${id}-grams`} className={ds.label}>
            Weight in grams
          </label>
          <input
            id={`${id}-grams`}
            className={ds.input}
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
          />
        </div>
        <div className="space-y-1.5">
          <span id={`${id}-state`} className={ds.label}>
            I weighed it
          </span>
          <div role="group" aria-labelledby={`${id}-state`} className="flex gap-2">
            {(
              [
                { value: "uncooked", label: uncookedLabel },
                { value: "cooked", label: "Cooked" },
              ] as const
            ).map((o) => {
              const on = weighedAs === o.value;
              return (
                <button
                  key={o.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setWeighedAs(o.value)}
                  className={`min-h-12 flex-1 rounded-xl border px-3 text-sm font-semibold transition-colors ${
                    on
                      ? "border-[var(--btn-primary-bg)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]"
                      : "border-[var(--border-default)] bg-[var(--surface-input)] text-[var(--text-secondary)] hover:border-[var(--brand-action)]"
                  }`}
                >
                  {o.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div aria-live="polite" className="rounded-2xl bg-[var(--surface-muted)] p-4">
        {result ? (
          <>
            <p className="text-sm text-[var(--text-secondary)]">
              {weighedAs === "cooked"
                ? `${grams(result.cookedGrams)} of cooked ${food.name} started as about`
                : `${grams(result.uncookedGrams)} of ${food.uncooked} ${food.name} becomes about`}
            </p>
            <p className="font-display text-4xl font-extrabold tabular-nums tracking-[-0.03em] text-[var(--text-primary)]">
              {grams(weighedAs === "cooked" ? result.uncookedGrams : result.cookedGrams)}{" "}
              <span className="text-lg font-semibold tracking-normal text-[var(--text-muted)]">
                {weighedAs === "cooked" ? food.uncooked : "cooked"}
              </span>
            </p>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              Either way it&apos;s about{" "}
              <strong className="font-semibold text-[var(--text-primary)]">
                {result.kcal.toLocaleString("en-GB")} kcal
              </strong>
              
              {result.carbs > 0
                ? `, ${result.protein} g protein and ${result.carbs} g carbs.`
                : ` and ${result.protein} g protein.`}
            </p>
          </>
        ) : (
          <p className="text-sm text-[var(--text-secondary)]">
            {typed !== null && typed > MAX_GRAMS
              ? `Enter ${grams(MAX_GRAMS)} or less.`
              : "Enter a weight in grams to see the answer."}
          </p>
        )}
      </div>

      <p className="text-sm text-[var(--text-secondary)]">
        BiteSync does this for you: it plans your week using the weights you buy, with the calories and protein already
        worked out.{" "}
        <Link href="/signup" className="font-medium text-[var(--text-link)] underline underline-offset-2">
          {PLAN_MY_WEEK_CTA}
        </Link>
      </p>
    </section>
  );
}
