import { TabBar } from "@/components/tab-bar";

export default function TabsLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      {/* flex-1 fills the body's column, which holds the tab bar at the bottom of a short screen. */}
      <main className="flex flex-1 flex-col px-4 pt-7 pb-4 print:p-0">
        {children}
      </main>
      <TabBar tool="prep" />
    </>
  );
}
