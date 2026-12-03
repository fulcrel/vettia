import { seedDemoSessions } from "../src/lib/demo-seed";

async function main() {
  const res = await seedDemoSessions();
  console.log(
    `Demo seed complete. Created: ${res.created.length} (${res.created.join(", ") || "none"}), Existing: ${res.existing.length}`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
