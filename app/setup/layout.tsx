import type { Metadata } from "next";
import Link from "next/link";
import { SetupLinks } from "./setup-links";

export const metadata: Metadata = {
  title: "RoboSous Setup",
  description: "The restaurant's settings.",
};

// The tablet shell: the sections beside the screen, stacked on narrow
// screens. There is no tab bar, so the nav pads the bottom inset, and each
// screen's `pane` (./shared.ts) does too.
export default function SetupLayout({ children }: LayoutProps<"/setup">) {
  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <nav
        aria-label="Setup sections"
        className="flex shrink-0 flex-col gap-1 border-b bg-card px-3 py-6 md:w-52 md:border-r md:border-b-0 md:pb-[max(1.5rem,env(safe-area-inset-bottom))]"
      >
        <p className="mb-4 ml-3 font-heading text-[26px] leading-8 font-semibold">
          Setup
        </p>
        <SetupLinks />
        <div className="flex-1" />
        <Link
          href="/"
          className="mt-4 flex min-h-11 items-center pl-3 text-[15px] font-semibold text-primary-text hover:text-primary-text-strong"
        >
          ← Back to today
        </Link>
      </nav>
      <main className="flex min-w-0 flex-1 flex-col lg:flex-row">
        {children}
      </main>
    </div>
  );
}
