import Image from "next/image";

/**
 * Apple's own "Download on the App Store" badge, unmodified, for links to the
 * iPhone app. Apple's rules don't allow its logo on a button we design
 * (developer.apple.com/app-store/marketing/guidelines): use this artwork at
 * 40px high or more, with a clear gap of a quarter of its height around it,
 * once per layout, and never recolour or animate it.
 */
export function AppStoreBadge({ height = 44 }: { height?: number }) {
  return (
    <Image
      src="/app-store-badge.svg"
      alt="Download on the App Store"
      width={Math.round(height * (119.66407 / 40))}
      height={height}
      // Not the "block" class: the homepage's own .block adds section padding.
      style={{ display: "block", maxWidth: "none" }}
    />
  );
}
