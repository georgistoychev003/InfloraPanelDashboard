import { safeSelect } from "../lib/data";
import { SubmitButton } from "../components/SubmitButton";
import { addTask, updateTask } from "./actions";
import { AREAS, sortTasks, isOpen, isOverdue } from "../../lib/shared/tasks.mjs";
import { peopleList, personName } from "../../lib/shared/people.mjs";
export const dynamic = "force-dynamic";
type Task = {
    id: number;
    title: string;
    note?: string | null;
    owner?: string | null;
    area?: string | null;
    status: string;
    due?: string | null;
    done_at?: string | null;
    created_at?: string;
    updated_at?: string | null;
};
const sofiaDay = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Sofia" });
const shortDay = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
function OwnerSelect({ people, value }: {
    people: {
        key: string;
        name: string;
    }[];
    value?: string | null;
}) {
    return (<select name="owner" defaultValue={value || ""} aria-label="Who">
      <option value="">Anyone</option>
      {people.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
      {value && !people.some((p) => p.key === value) && <option value={value}>{personName(value)}</option>}
    </select>);
}
function AreaSelect({ value }: {
    value?: string | null;
}) {
    return (<select name="area" defaultValue={value || ""} aria-label="Area">
      <option value="">No area</option>
      {(AREAS as string[]).map((a) => <option key={a} value={a}>{a}</option>)}
    </select>);
}
function TaskRow({ t, today, people }: {
    t: Task;
    today: string;
    people: {
        key: string;
        name: string;
    }[];
}) {
    const done = t.status === "done";
    const late = isOverdue(t, today);
    return (<div className={`task ${done ? "is-done" : ""}`}>
      <form action={updateTask} className="task-check">
        <input type="hidden" name="id" value={t.id}/>
        <SubmitButton name="status" value={done ? "todo" : "done"} className={`task-box ${done ? "on" : ""}`}>
          <span aria-label={done ? "Reopen" : "Mark done"} title={done ? "Reopen" : "Mark done"}>{done ? "✓" : ""}</span>
        </SubmitButton>
      </form>
      <div className="task-body">
        <div className="task-title">{t.title}</div>
        <div className="task-meta">
          {t.status === "doing" && <span className="pill stage warn">Doing</span>}
          {t.area && <span className="pill">{t.area}</span>}
          <span>{t.owner ? personName(t.owner) : "Anyone"}</span>
          {t.due && <span className={late ? "bad" : undefined}>{late ? "Overdue · " : "Due "}{shortDay(t.due)}</span>}
          {done && t.done_at && <span>Done {shortDay(t.done_at)}</span>}
        </div>
        {t.note && <p className="task-note">{t.note}</p>}
        <details className="task-edit">
          <summary>Edit</summary>
          
          <form key={`${t.updated_at}`} action={updateTask} className="task-form">
            <input type="hidden" name="id" value={t.id}/>
            <input name="title" defaultValue={t.title} required maxLength={200} aria-label="Task" className="task-grow"/>
            <AreaSelect value={t.area}/>
            <OwnerSelect people={people} value={t.owner}/>
            <input type="date" name="due" defaultValue={t.due || ""} aria-label="Due"/>
            <textarea name="note" defaultValue={t.note || ""} maxLength={2000} placeholder="Notes, links, next step" className="task-full"/>
            <div className="task-full task-actions">
              <SubmitButton>Save</SubmitButton>
              {!done && <SubmitButton name="status" value={t.status === "doing" ? "todo" : "doing"} className="ghost">{t.status === "doing" ? "Back to To do" : "Start (Doing)"}</SubmitButton>}
              <SubmitButton name="status" value="dropped" className="ghost">Remove</SubmitButton>
            </div>
          </form>
        </details>
      </div>
    </div>);
}
export default async function Tasks() {
    const all: Task[] = sortTasks(await safeSelect("tasks"));
    const today = sofiaDay(new Date());
    const people = peopleList() as {
        key: string;
        name: string;
    }[];
    const open = all.filter(isOpen);
    const done = all.filter((t) => t.status === "done");
    const late = open.filter((t) => isOverdue(t, today)).length;
    const doing = open.filter((t) => t.status === "doing").length;
    return (<main className="page">
      <div className="page-head">
        <h1>Tasks</h1>
        <span className="sub">
          {open.length ? <><strong>{open.length}</strong> open{doing ? ` · ${doing} in progress` : ""}{late ? <> · <span className="bad">{late} overdue</span></> : ""}</> : "Nothing open."}
          {done.length ? ` · ${done.length} done` : ""}
        </span>
      </div>

      <form action={addTask} className="card task-form task-add">
        <input name="title" required maxLength={200} placeholder="New task…" aria-label="New task" className="task-grow"/>
        <AreaSelect />
        <OwnerSelect people={people}/>
        <input type="date" name="due" aria-label="Due"/>
        <SubmitButton>Add</SubmitButton>
      </form>

      <section className="card task-list">
        {open.length ? open.map((t) => <TaskRow key={t.id} t={t} today={today} people={people}/>) : <p className="muted">All done. Add the next one above.</p>}
      </section>

      {done.length > 0 && (<details className="more">
          <summary>Done<span className="hint">{done.length} · tap the tick to reopen</span></summary>
          <div className="body task-list">{done.map((t) => <TaskRow key={t.id} t={t} today={today} people={people}/>)}</div>
        </details>)}
    </main>);
}
