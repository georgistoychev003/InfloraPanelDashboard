"use server";
import { revalidatePath } from "next/cache";
import { db } from "../lib/data";
import { sessionClaims } from "../lib/auth";
const OUTCOMES = new Set(["ok", "cancel", "no_answer", "reopen"]);
export async function recordCheck(form: FormData) {
    const claims = await sessionClaims();
    if (!claims)
        throw new Error("Log in first.");
    const id = String(form.get("id") || "");
    const outcome = String(form.get("outcome") || "");
    if (!id.startsWith("gid://shopify/Order/") || !OUTCOMES.has(outcome))
        throw new Error("Bad request.");
    await db.upsert("order_checks", [{
            id,
            name: String(form.get("name") || "").slice(0, 20) || null,
            outcome: outcome === "reopen" ? null : outcome,
            note: String(form.get("note") || "").slice(0, 300) || null,
            at: new Date().toISOString(),
            role: claims.role,
        }], "id");
    revalidatePath("/");
}
