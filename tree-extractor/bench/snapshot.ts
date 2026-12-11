/**
 * Checks that a change to the code left every reading as it was: compares the documents the
 * last benchmark runs wrote to bench/out with a snapshot taken before the change. The scores
 * are too coarse for that; a tip moved by a pixel changes no score.
 *
 *   npm run bench && npm run bench:holdout && npm run bench:snapshot -- --save
 *   (change the code, run the two benchmarks again)
 *   npm run bench:snapshot
 *
 * The time each step took is left out of the comparison.
 */

import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import * as url from "node:url";

/**
 * The digest of each part of one figure's document.
 */
type CaseDigest = Record<string, string>;

/**
 * The digests of every figure, by case name.
 */
type Snapshot = Record<string, CaseDigest>;

const benchDir = path.dirname(url.fileURLToPath(import.meta.url));
const outDir = path.join(benchDir, "out");
const snapshotPath = path.join(outDir, "snapshot.json");

/**
 * Digests one value.
 *
 * @param value - Any part of a document.
 * @returns Its SHA-256, in hexadecimal, shortened to sixteen characters.
 */
function digestValue(value: unknown): string
{
    return crypto.createHash("sha256").update(JSON.stringify(value) ?? "").digest("hex").slice(0, 16);
}

/**
 * Reads the documents in bench/out and digests each of their parts but the timings.
 *
 * @returns The digests by case name.
 */
function readSnapshot(): Snapshot
{
    const snapshot: Snapshot = {};

    for (const name of fs.readdirSync(outDir).sort())
    {
        const documentPath = path.join(outDir, name, "document.json");

        if (!fs.existsSync(documentPath))
        {
            continue;
        }

        const document = JSON.parse(fs.readFileSync(documentPath, "utf8")) as Record<string, unknown>;
        const digest: CaseDigest = {};

        for (const key of Object.keys(document).sort())
        {
            if (key !== "timings")
            {
                digest[key] = digestValue(document[key]);
            }
        }

        snapshot[name.normalize("NFC")] = digest;
    }

    return snapshot;
}

/**
 * Names the parts of a document that differ between two digests.
 *
 * @param before - The digest in the snapshot.
 * @param after - The digest now.
 * @returns The names of the parts, in order.
 */
function findChangedParts(before: CaseDigest, after: CaseDigest): Array<string>
{
    const changed = new Array<string>();

    for (const key of Object.keys({ ...before, ...after }).sort())
    {
        if (before[key] !== after[key])
        {
            changed.push(key);
        }
    }

    return changed;
}

const current = readSnapshot();

if (process.argv.includes("--save"))
{
    fs.writeFileSync(snapshotPath, `${JSON.stringify(current, null, 1)}\n`);
    console.log(`snapshot of ${Object.keys(current).length} document(s) saved`);
}
else if (!fs.existsSync(snapshotPath))
{
    console.log("no snapshot: run with --save first");
    process.exitCode = 1;
}
else
{
    const saved = JSON.parse(fs.readFileSync(snapshotPath, "utf8")) as Snapshot;
    let different = 0;

    for (const name of Object.keys({ ...saved, ...current }).sort())
    {
        if (saved[name] === undefined || current[name] === undefined)
        {
            console.log(`${name}: ${saved[name] === undefined ? "new" : "gone"}`);
            different++;

            continue;
        }

        const changed = findChangedParts(saved[name], current[name]);

        if (changed.length > 0)
        {
            console.log(`${name}: ${changed.join(", ")}`);
            different++;
        }
    }

    console.log(`${Object.keys(current).length} document(s), ${different} different from the snapshot`);
    process.exitCode = different > 0 ? 1 : 0;
}
