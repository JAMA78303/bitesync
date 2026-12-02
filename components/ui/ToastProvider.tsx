"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type ToastVariant = "default" | "destructive";

export type ToastInput = {
  title: string;
  description?: string;
  variant?: ToastVariant;
  durationMs?: number;
  /** One button beside Close, such as Undo. Pressing it also closes the toast. */
  action?: { label: string; onClick: () => void };
  /**
   * A toast with the same key replaces the one showing, so pressing Swap
   * twice leaves one toast whose Undo steps back once, not two Undos.
   */
  key?: string;
};

type ToastRecord = ToastInput & { id: string };

type ToastContextValue = {
  toast: (input: ToastInput) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

const DEFAULT_DURATION_MS = 6000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = useCallback((id: string) => {
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    (input: ToastInput) => {
      const id = input.key
        ? `key:${input.key}`
        : typeof globalThis.crypto !== "undefined" && "randomUUID" in globalThis.crypto
          ? globalThis.crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const previous = timers.current.get(id);
      if (previous) clearTimeout(previous);
      const record: ToastRecord = { ...input, id };
      setToasts((prev) => [...prev.filter((t) => t.id !== id).slice(-4), record]);
      const duration = input.durationMs ?? DEFAULT_DURATION_MS;
      const timer = setTimeout(() => dismiss(id), duration);
      timers.current.set(id, timer);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[max(5.5rem,calc(env(safe-area-inset-bottom)+4.5rem))] z-[80] flex flex-col items-center gap-2 px-4 md:bottom-6"
      >
        {toasts.map((t) => {
          const destructive = t.variant === "destructive";
          return (
            <div
              key={t.id}
              role={destructive ? "alert" : "status"}
              className={`pointer-events-auto w-full max-w-md rounded-2xl border px-4 py-3 shadow-2xl ${
                destructive
                  ? "border-[var(--semantic-error-border)] bg-[var(--semantic-error-bg)] text-[var(--semantic-error-text)]"
                  : "border-[var(--border-default)] bg-[var(--surface-elevated)] text-[var(--text-primary)]"
              }`}
            >
              {/* With an action the buttons sit on their own row, so the text
                  keeps the toast's full width on a phone. */}
              <div className={t.action ? "flex flex-col gap-2" : "flex items-start gap-3"}>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{t.title}</p>
                  {t.description ? (
                    <p
                      className={`mt-1 text-sm ${
                        destructive
                          ? "text-[var(--semantic-error-text)]/90"
                          : "text-[var(--text-secondary)]"
                      }`}
                    >
                      {t.description}
                    </p>
                  ) : null}
                </div>
                <div className={t.action ? "-mr-2 -mb-1 flex justify-end gap-1" : "contents"}>
                {t.action ? (
                  <button
                    type="button"
                    onClick={() => {
                      dismiss(t.id);
                      t.action?.onClick();
                    }}
                    className="flex-shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold text-[var(--brand-primary)] hover:bg-[var(--surface-brand-subtle)]"
                  >
                    {t.action.label}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => dismiss(t.id)}
                  className={`flex-shrink-0 rounded-lg font-semibold ${
                    t.action ? "px-3 py-1.5 text-sm" : "px-2 py-1 text-xs"
                  } ${
                    destructive
                      ? "text-[var(--semantic-error-text)] hover:bg-[var(--semantic-error-border)]/30"
                      : "text-[var(--brand-primary)] hover:bg-[var(--surface-brand-subtle)]"
                  }`}
                >
                  Close
                </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

const NOOP_TOAST: ToastContextValue = { toast: () => {} };

export function useToastContext(): ToastContextValue {
  return useContext(ToastContext) ?? NOOP_TOAST;
}
