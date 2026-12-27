"use server";
import { revalidatePath } from "next/cache";
import { db } from "../lib/data";
import { sessionClaims } from "../lib/auth";
import { taskPatch, withDoneAt } from "../../lib/shared/tasks.mjs";
async function who() {
    const c = await sessionClaims();
    if (!c)
        throw new Error("Log in first.");
    if (c.role !== "exec")
        throw new Error("Founders only.");
    return `panel:${c.role}`;
}
const log = (actor: string, action: string, detail: Record<string, unknown>) => db.insert("audit_log", { at: new Date().toISOString(), actor, action, target: "tasks", detail }).catch(() => { });
const field = (form: FormData, k: string) => (form.has(k) ? String(form.get(k) ?? "") : undefined);
const fromForm = (form: FormData) => {
    const o: Record<string, string> = {};
    for (const k of ["title", "note", "owner", "area", "due", "status"]) {
        const v = field(form, k);
        if (v !== undefined)
            o[k] = v;
    }
    return o;
};
export async function addTask(form: FormData) {
    const actor = await who();
    const row = { ...taskPatch(fromForm(form), { creating: true }), created_by: actor, updated_at: new Date().toISOString() };
    const [saved] = await db.insert("tasks", row);
    await log(actor, "task_add", { id: saved?.id, title: row.title });
    revalidatePath("/tasks");
}
export async function updateTask(form: FormData) {
    const actor = await who();
    const id = Number(form.get("id"));
    if (!Number.isInteger(id) || id < 1)
        throw new Error("Bad task id.");
    const [prev] = await db.select("tasks", { eq: { id } });
    if (!prev)
        throw new Error(`No task ${id}.`);
    const patch = withDoneAt(prev, taskPatch(fromForm(form)));
    await db.update("tasks", { id }, { ...patch, updated_at: new Date().toISOString() });
    await log(actor, "task_update", { id, fields: Object.keys(patch), status: patch.status });
    revalidatePath("/tasks");
}
