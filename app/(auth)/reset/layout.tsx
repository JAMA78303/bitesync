import type { Metadata } from "next";

// Password reset (and its /reset/confirm step) has nothing for search results
// or answer engines to quote. Bing had indexed /reset, taking a result slot.
export const metadata: Metadata = {
  title: "Reset your password",
  robots: { index: false, follow: true },
};

export default function ResetLayout({ children }: { children: React.ReactNode }) {
  return children;
}
