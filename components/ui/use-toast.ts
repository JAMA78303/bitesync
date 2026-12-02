"use client";

import { useToastContext } from "@/components/ui/ToastProvider";

type ToastArgs = {
  title: string;
  description?: string;
  variant?: "destructive" | "default";
  durationMs?: number;
  action?: { label: string; onClick: () => void };
  key?: string;
};

export function useToast() {
  const { toast } = useToastContext();
  return { toast };
}

export type { ToastArgs };
