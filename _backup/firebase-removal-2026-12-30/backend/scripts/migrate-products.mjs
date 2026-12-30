// Applies the corrections in reports/product-data/migration-plan.json to the products in Firestore.
// Without --apply it is a dry run: it reads, compares and reports, and writes nothing.
//
//   node scripts/migrate-products.mjs [--plan <file>] [--groups variants,channel]
//   node scripts/migrate-products.mjs --apply --groups variants,channel --project <projectId> --backup <folder>
//
// Applying needs all of this:
//   - the groups by name (there is no "everything" switch), so only what was approved is changed
//   - the project id, repeated on the command line
//   - a backup folder made with backup.js, with every product exactly as it is now
//   - for the live project, also ALLOW_PRODUCTION_MIGRATION=yes
// A product whose values are no longer the ones in the plan was edited since: it is skipped and reported.
// No product is created or deleted. To undo: backup.js import <folder> --collections products.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { fileURLToPath } from "node:url";

const PRODUCTION = "idealpack-store";
const DEFAULT_PLAN = fileURLToPath(
  new URL("../../reports/product-data/migration-plan.json", import.meta.url),
);
const plain = (value) => JSON.parse(JSON.stringify(value ?? null));
const read = (record, field) =>
  plain(field.split(".").reduce((value, key) => value?.[key], record));

/** 'ready', 'done' (already has the new values), 'changed' (edited since the plan) or 'missing'. */
export function changeState(record, change) {
  if (!record) return "missing";
  const matches = (values) =>
    Object.entries(values).every(([field, value]) => {
      const current = read(record, field);
      // An empty list and a field that was never set mean the same.
      return (
        isDeepStrictEqual(current, plain(value)) ||
        (value === null && Array.isArray(current) && !current.length)
      );
    });
  if (matches(change.after)) return "done";
  return matches(change.before) ? "ready" : "changed";
}

/** Stops unless the backup holds every current product, unchanged. */
export function checkBackup(folder, projectId, current) {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(folder, "manifest.json"), "utf8"),
  );
  const text = fs.readFileSync(path.join(folder, "products.json"), "utf8");
  if (manifest.project !== projectId)
    throw new Error(
      `The backup is of "${manifest.project}", not "${projectId}".`,
    );
  if (
    createHash("sha256").update(text).digest("hex") !==
    manifest.collections?.products?.sha256
  )
    throw new Error(
      "products.json does not match its checksum: the backup is damaged or was edited.",
    );
  const saved = new Map(JSON.parse(text).map(({ id, data }) => [id, data]));
  const missing = [...current]
    .filter(([id, data]) => !isDeepStrictEqual(saved.get(id), plain(data)))
    .map(([id]) => id);
  if (missing.length)
    throw new Error(
      `The backup is out of date for ${missing.length} products (for example ${missing[0]}). Take a new one first.`,
    );
}

/** Applies the changes one product at a time, each checked again inside its transaction. */
export async function applyChanges(
  db,
  changes,
  { at = new Date().toISOString() } = {},
) {
  const results = [];
  for (const change of changes) {
    const ref = db.collection("products").doc(change.handle);
    const state = await db.runTransaction(async (tx) => {
      const found = changeState((await tx.get(ref)).data(), change);
      if (found === "ready") tx.update(ref, { ...change.after, updatedAt: at });
      return found;
    });
    results.push({
      handle: change.handle,
      group: change.group,
      result: state === "ready" ? "applied" : state,
    });
  }
  const applied = results.filter(({ result }) => result === "applied");
  if (applied.length) {
    await db
      .collection("auditLogs")
      .add({
        at,
        uid: null,
        email: "migrate-products script",
        role: null,
        ip: null,
        action: "product.migration",
        target: `${applied.length} changes`,
        details: { groups: [...new Set(applied.map(({ group }) => group))] },
      });
  }
  return results;
}

const tally = (list, key) =>
  Object.entries(
    list.reduce(
      (sum, item) => ({ ...sum, [item[key]]: (sum[item[key]] ?? 0) + 1 }),
      {},
    ),
  )
    .map(([name, count]) => `${name}: ${count}`)
    .join(", ") || "none";

async function main() {
  const args = process.argv.slice(2);
  const option = (name) =>
    args.includes(`--${name}`)
      ? args[args.indexOf(`--${name}`) + 1]
      : undefined;
  const plan = JSON.parse(
    fs.readFileSync(option("plan") ?? DEFAULT_PLAN, "utf8"),
  );
  const groups = option("groups")
    ?.split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  const unknown = (groups ?? []).filter(
    (name) => !plan.changes.some((change) => change.group === name),
  );
  if (unknown.length)
    throw new Error(
      `Not in the plan: ${unknown.join(", ")}. Groups: ${Object.keys(plan.groups).join(", ")}.`,
    );
  const changes = plan.changes.filter(
    (change) => !groups || groups.includes(change.group),
  );
  const apply = args.includes("--apply");

  const { admin, hasCredentials, projectId } =
    await import("../firebaseConfig.js");
  if (!hasCredentials) {
    if (apply)
      throw new Error(
        "This needs server credentials (backend/serviceAccountKey.json or GOOGLE_APPLICATION_CREDENTIALS), or the Firestore emulator.",
      );
    console.log(
      `Dry run from the plan only: no credentials, so the database was not read. ${changes.length} changes (${tally(changes, "group")}).`,
    );
    return;
  }
  const db = admin.firestore();
  const current = new Map(
    (await db.collection("products").get()).docs.map((doc) => [
      doc.id,
      doc.data(),
    ]),
  );
  const states = changes.map((change) => ({
    ...change,
    state: changeState(current.get(change.handle), change),
  }));
  console.log(
    `${projectId}: ${current.size} products, ${changes.length} changes (${tally(states, "state")}).`,
  );
  states
    .filter(({ state }) => state === "changed" || state === "missing")
    .forEach(({ handle, group, state }) =>
      console.log(
        `  skipped, ${state === "missing" ? "not found" : "edited since the plan"}: ${handle} (${group})`,
      ),
    );
  if (!apply) {
    console.log("Dry run: nothing was written.");
    return;
  }
  if (!groups?.length)
    throw new Error("Name the approved groups with --groups.");
  if (option("project") !== projectId)
    throw new Error(
      `To change "${projectId}", repeat its id: --project ${projectId}`,
    );
  if (!option("backup"))
    throw new Error(
      "Give the folder of a fresh backup with --backup (made with backup.js export).",
    );
  if (
    projectId === PRODUCTION &&
    !process.env.FIRESTORE_EMULATOR_HOST &&
    process.env.ALLOW_PRODUCTION_MIGRATION !== "yes"
  )
    throw new Error(
      "Changing the live store also needs ALLOW_PRODUCTION_MIGRATION=yes.",
    );
  checkBackup(option("backup"), projectId, current);
  const results = await applyChanges(db, changes);
  fs.writeFileSync(
    path.join(option("backup"), `migration-result-${Date.now()}.json`),
    JSON.stringify(results, null, 2),
  );
  console.log(`Done. ${tally(results, "result")}.`);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().then(
    () => process.exit(0),
    (error) => {
      console.error(error.message);
      process.exit(1);
    },
  );
}
