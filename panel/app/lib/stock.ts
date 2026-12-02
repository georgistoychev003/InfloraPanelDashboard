import "server-only";
import { safeSelect } from "./data";
import { currentStock, dailyJars } from "../../lib/shared/batch-plan.mjs";
export async function loadStock() {
    const [inv, orders, batches] = await Promise.all([
        safeSelect("inventory_snapshots", { order: "taken_at.desc", limit: 200 }),
        safeSelect("orders", { order: "created_at.desc", limit: 5000 }),
        safeSelect("production_batches"),
    ]);
    const { stock, takenAt } = currentStock(inv, batches, orders) as {
        stock: number;
        takenAt: string | null;
    };
    const daily: number[] = dailyJars(orders, new Date(), 8).slice(0, 7);
    const pace = daily.reduce((a, b) => a + b, 0) / 7;
    return { stock, takenAt, pace, daysLeft: pace > 0 ? stock / pace : null, orders, batches };
}
