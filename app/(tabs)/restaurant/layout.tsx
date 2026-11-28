import { RestaurantLinks } from "./restaurant-links";

// The sections' pills above the screen. The wrapper below stacks the screen,
// on a tablet as on a phone, and its gap spaces Dishes' and Recipes' `list`
// (./shared.ts) above their pane, which takes the full width.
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
      <div className="flex flex-1 flex-col gap-4">{children}</div>
    </div>
  );
}
