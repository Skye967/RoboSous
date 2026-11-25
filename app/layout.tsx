import type { Metadata, Viewport } from "next";
import { DM_Sans, Fraunces } from "next/font/google";
import "./globals.css";

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
  axes: ["opsz"],
});

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  axes: ["opsz"],
});

export const metadata: Metadata = {
  title: "RoboSous",
  description: "Tonight's covers and what to prep.",
};

export const viewport: Viewport = {
  // Mirrors `--background` in app/globals.css; a meta tag can't read CSS.
  themeColor: "#faf7f2",
  // Lets the page reach under the status bar, notch and home indicator, so
  // `env(safe-area-inset-*)` can be non-zero: the body pads the top and side
  // insets, and the tab bar, or Setup's nav and each screen's `pane`, the
  // bottom one. In landscape
  // the bar stops at the side padding.
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${dmSans.variable} ${fraunces.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]">
        {children}
      </body>
    </html>
  );
}
