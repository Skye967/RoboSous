import type { Metadata } from "next";
import { TabBar } from "@/components/tab-bar";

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
