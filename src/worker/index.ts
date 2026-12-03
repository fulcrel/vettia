import { ensureSeeded } from "../lib/seed";
import { runPendingJobsOnce } from "../lib/processor";

async function main() {
  ensureSeeded();
  console.log("[ai-interview worker] started, polling SQLite job queue...");
  while (true) {
    try {
      const count = await runPendingJobsOnce();
      if (count > 0) {
        console.log(`[ai-interview worker] processed ${count} job(s)`);
      }
    } catch (err) {
      console.error("[ai-interview worker] poll error:", err);
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
