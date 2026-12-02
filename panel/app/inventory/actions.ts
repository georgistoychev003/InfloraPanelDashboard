"use server";
import { revalidatePath } from "next/cache";
import { db, safeSelect } from "../lib/data";
import { sessionClaims } from "../lib/auth";
import { pendingBoxes } from "../../lib/shared/boxes.mjs";
export async function recordBoxes(form: FormData) {
    if (!(await sessionClaims()))
        throw new Error("Log in first.");
    const kind = form.get("kind") === "count" ? "count" : "receipt";
    const n = (k: string) => Math.max(0, Math.round(Number(form.get(k) || 0)));
    const small = n("small"), large = n("large");
    if (!small && !large && kind === "receipt")
        return;
    const row: Record<string, unknown> = {
        at: new Date().toISOString(), kind, small, large, pending_small: 0, pending_large: 0,
        supplier: String(form.get("supplier") || "").slice(0, 80) || null,
        note: String(form.get("note") || "").slice(0, 200) || null,
    };
    if (kind === "count") {
        const p = pendingBoxes(await safeSelect("orders", { order: "created_at.desc", limit: 5000 })) as {
            small: number;
            large: number;
        };
        row.pending_small = p.small;
        row.pending_large = p.large;
    }
    await db.insert("box_ledger", row);
    revalidatePath("/inventory");
}
