import type { Metadata } from "next";
import { TabBar } from "@/components/tab-bar";

// Also the time limit of each order screen's Server Actions, so readSheet and
// readGuide can wait on the model; a sheet read that runs past it fails and
// the chef sees Try again, while readGuide stops itself first (GUIDE_TIME in
// app/order/guide/actions.ts). Set here rather than on Count and Import, as a
// read sent while the chef moves to another order screen is posted from that
// one. Change it with the client's options in app/order/claude.ts and with
// GUIDE_TIME.
export const maxDuration = 300;

export const metadata: Metadata = {
  title: "RoboSous Order",
  description: "Turns the nightly inventory count into an order list.",
};

export default function OrderLayout({ children }: LayoutProps<"/order">) {
  return (
    <>
      {/* flex-1 fills the body's column, which holds the tab bar at the bottom of a short screen. */}
      <main className="flex flex-1 flex-col px-4 pt-7 pb-4">{children}</main>
      <TabBar tool="order" />
    </>
  );
}
