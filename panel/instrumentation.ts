export async function register() {
    if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.SCHEDULER !== "1" || !process.env.INGEST_KEY)
        return;
    const { startScheduler } = await import("./app/lib/scheduler");
    startScheduler();
}
