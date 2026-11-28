import { RestaurantLinks } from "./restaurant-links";

// The sections' pills above the screen. The wrapper below stacks the screen
// and turns into a row from lg (1024px wide), putting Dishes' and Recipes'
// `list` (./shared.ts) beside their pane; its gap spaces them either way.
export default function RestaurantLayout({
  children,
}: LayoutProps<"/restaurant">) {
  return (
    <div className="flex flex-1 flex-col gap-5">
      <nav aria-label="Restaurant sections" className="flex flex-col gap-3">
        {/* A <p>, not a heading: each section's screen has its own h1. */}
        <p className="font-heading text-[26px] leading-8 font-semibold">
          Restaurant
        </p>
        <div className="flex gap-1.5">
          <RestaurantLinks />
        </div>
      </nav>
      <div className="flex min-w-0 flex-1 flex-col gap-4 lg:flex-row lg:gap-7">
        {children}
      </div>
    </div>
  );
}
