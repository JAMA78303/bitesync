import type { Metadata } from "next";
import { DM_Sans, Manrope } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { Analytics } from "@vercel/analytics/next";
import { ThemeSync } from "@/components/shared/ThemeSync";
import { APP_STORE_ID } from "@/lib/appStore";
import { TRIAL_DAYS } from "@/lib/billing/access";
import "./globals.css";

/** Body text. */
const dmSans = DM_Sans({
 variable: "--font-dmsans",
 subsets: ["latin"],
 display: "swap",
});

/** Headings and figures. */
const manrope = Manrope({
 variable: "--font-manrope",
 subsets: ["latin"],
 weight: ["500", "600", "700", "800"],
 display: "swap",
});

export const metadata: Metadata = {
 title: {
 default: "BiteSync — Weekly meal planner that hits your macros",
 template: "%s | BiteSync",
 },
 description:
  `BiteSync is a weekly meal planner that plans your meals to your protein and calorie targets and makes one grocery list. ${TRIAL_DAYS}-day free trial, no card needed.`,
 keywords: [
  "meal planner",
  "macro meal plan",
  "grocery list",
  "nutrition tracker",
  "macro calculator",
  "TDEE calculator",
  "meal planning app",
  "weekly meal plan",
  "protein target",
 ],
 authors: [{ name: "BiteSync" }],
 creator: "BiteSync",
 metadataBase: new URL("https://bitesync.io"),
 openGraph: {
 type: "website",
 locale: "en_GB",
 url: "https://bitesync.io",
 siteName: "BiteSync",
 title: "BiteSync — Weekly meal planner that hits your macros",
 description:
  "A weekly meal planner that plans your meals to your protein and calorie targets and makes one grocery list.",
 images: [
  {
   url: "/opengraph-image",
   width: 1200,
   height: 630,
   alt: "BiteSync — your week of meals, planned to your macros",
  },
 ],
 },
 twitter: {
 card: "summary_large_image",
 title: "BiteSync — Weekly meal planner that hits your macros",
 description:
  "A weekly meal planner that plans your meals to your protein and calorie targets and makes one grocery list.",
 },
 /** File-based icons in `app/` (favicon.ico, icon.png, apple-icon.png). Extra PNG sizes in `public/`. */
 manifest: "/manifest.webmanifest",
 // iPhone Safari shows Apple's own "BiteSync: Open / Get" banner. Safari only:
 // the app itself, X's in-app browser and other browsers ignore it.
 itunes: { appId: APP_STORE_ID },
 // Prove ownership to Google Search Console and Bing Webmaster Tools
 // (property https://bitesync.io/ in both). Public by design and tied to no
 // personal detail; removing one un-verifies the site with that engine.
 verification: {
  google: "zCUBgwSfXoov_Bs0xXTJzJ23mPx3p5mJbj9bRbEKjCc",
  other: { "msvalidate.01": "496338C116C4FD874A25C7B552B664A6" },
 },
};

export default function RootLayout({
 children,
}: Readonly<{
 children: React.ReactNode;
}>) {
 return (
 <html lang="en" suppressHydrationWarning className={`${dmSans.variable} ${manrope.variable} ${dmSans.className} h-full antialiased`}>
 <head>
 <script
 dangerouslySetInnerHTML={{
 __html: `(function() {
 try {
 var storedTheme = localStorage.getItem("theme") || localStorage.getItem("bitesync-theme");
 var theme = storedTheme;
 if (!theme || theme ==="system") {
 theme = window.matchMedia("(prefers-color-scheme: dark)").matches ?"dark" :"light";
 }
 var root = document.documentElement;
 root.classList.remove("light","dark");
 root.classList.add(theme);
 root.setAttribute("data-theme", theme);
 root.style.colorScheme = theme;
 } catch (e) {}
})();`,
 }}
 />
 </head>
 <body className="min-h-full flex flex-col">
 <ThemeProvider
 attribute="data-theme"
 defaultTheme="system"
 enableSystem
 disableTransitionOnChange
 storageKey="theme"
 >
 <ThemeSync />
 {children}
 <Analytics />
 </ThemeProvider>
 </body>
 </html>
 );
}
