import { db } from "./direct";
import { GUIDE, VENDORS, seedDemo } from "./demo";

const seeded = await db.transaction(seedDemo);
const { nights, orderDays } = seeded.data;

console.log(
  seeded.bistro
    ? `Seeded Demo Bistro with ${nights.length} nights, ${nights[0].date} to ${nights.at(-1)!.date}.`
    : "A restaurant already exists; the bistro wasn't seeded.",
);
console.log(
  seeded.orders
    ? `Seeded the order guide (${GUIDE.length} items, ${VENDORS.length} vendors) and ${orderDays.length} counted days, ${orderDays[0].date} to ${orderDays.at(-1)!.date}.`
    : "The restaurant already has order data; the order guide and history weren't seeded.",
);
await db.$client.end();
