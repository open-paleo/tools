/**
 * Runs every benchmark case and reports topology and label agreement with the gold tree.
 *
 * Each case directory holds case.json ({ "image": path, "gold": path, "names": path }), with
 * paths relative to the case directory. Images live outside git in bench/images/.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import * as url from "node:url";
import * as tesseract from "tesseract.js";

import type { Box, CladeMark, ExtractionDocument, FigureProfile, LayoutKind, OcrEngine, SupportLabelStyle } from "../src/core/types.ts";
import { collectConnected, findTreeRoots, refreshDisconnectedIssues } from "../src/core/tree.ts";
import { findRootOf, joinAtTip } from "../src/core/edit.ts";
import { formatProfile } from "../src/core/profile.ts";
import { extractTree } from "../src/core/pipeline.ts";
import { formatTimings } from "../src/core/quality.ts";
import { formatDocumentAsNewick, formatDocumentTreesAsNewick } from "../src/core/newick.ts";
import type { ParsedNode } from "../src/core/newick.ts";
import { extractFirstTreeFromNexus, parseNewick } from "../src/core/newick.ts";
import { collectLeafLabels, compareTrees } from "../src/core/compare.ts";
import { createTesseractOcr } from "../src/ocr/tesseract.ts";
import { loadImage, writeOverlay } from "../src/cli/image.ts";

/**
 * A tree with the names that were taken as the gold tree's.
 */
type AlignedTree = {
    /**
     * The tree, its leaves renamed where they matched.
     */
    tree: ParsedNode;

    /**
     * What was renamed, as "read -> gold".
     */
    renamed: Array<string>;
};

/**
 * Reduces a name to its letters and digits, in the case it has: "IGM 100/44" and
 * "IGM 100 44" are one name, and so are "Rhabdodon sp" and "Rhabdodon sp.".
 *
 * @param name - A name.
 * @returns Its letters and digits.
 */
function createNameKey(name: string): string
{
    return name.replace(/[^\p{L}\p{N}]+/gu, "");
}

/**
 * Collects the gold tree's names by their letters and digits. A key that two gold names
 * share stands for neither.
 *
 * @param gold - The gold tree.
 * @returns Gold name by key.
 */
function collectNameKeys(gold: ParsedNode): Map<string, string>
{
    const keys = new Map<string, string>();
    const shared = new Set<string>();

    for (const label of collectLeafLabels(gold))
    {
        const key = createNameKey(label);

        if (keys.has(key) && keys.get(key) !== label)
        {
            shared.add(key);
        }

        keys.set(key, label);
    }

    for (const key of shared)
    {
        keys.delete(key);
    }

    return keys;
}

/**
 * Renames the leaves of a tree read that differ from a gold name in spaces or punctuation
 * alone to that name, so that a tip read right is not scored as missing for a full stop.
 * A gold name the tree holds already, letter for letter, is left to that leaf.
 *
 * @param tree - The tree read; changed in place.
 * @param goldKeys - Gold name by key.
 * @returns The tree and what was renamed.
 */
function alignLeafNames(tree: ParsedNode, goldKeys: Map<string, string>): AlignedTree
{
    const held = new Set(collectLeafLabels(tree));
    const renamed = new Array<string>();
    const pending = [tree];

    while (pending.length > 0)
    {
        const node = pending.pop() as ParsedNode;

        pending.push(...node.children);

        if (node.children.length > 0 || node.label === null)
        {
            continue;
        }

        const gold = goldKeys.get(createNameKey(node.label));

        if (gold !== undefined && gold !== node.label && !held.has(gold))
        {
            renamed.push(`${node.label} -> ${gold}`);
            held.add(gold);
            node.label = gold;
        }
    }

    return { tree, renamed };
}

type BenchCase = {
    image: string;
    gold?: string;
    names: string;
    region?: Box;
    exclude?: Array<Box>;
    lift_ground?: boolean;
    join_at?: string;
    license?: string;
    attribution?: string;
    profile?: ExpectedProfile;
};

/**
 * Profile values a case expects; only the keys given are checked.
 */
type ExpectedProfile = {
    orientation?: string;
    layout?: LayoutKind;
    tipsAligned?: boolean;
    supportLabels?: SupportLabelStyle;
    cladeMarks?: Array<CladeMark>;
    italic?: boolean;
    letterSpaced?: boolean;
    bands?: boolean;
    rangeBars?: boolean;
    calibrated?: boolean;
    panels?: number;
};

/**
 * How the measured profile compared with the expected one.
 */
type ProfileCheck = {
    checked: number;
    matched: number;
    mismatches: Array<string>;
    unmeasured: Array<string>;
};

/**
 * Compares a measured profile with a case's expectations.
 *
 * @param expected - Expected values.
 * @param profile - Measured profile.
 * @returns Counts and a description of each mismatch.
 */
function checkProfile(expected: ExpectedProfile, profile: FigureProfile): ProfileCheck
{
    const check: ProfileCheck = { checked: 0, matched: 0, mismatches: [], unmeasured: [] };

    function compare(name: string, want: unknown, got: unknown): void
    {
        if (want === undefined)
        {
            return;
        }

        check.checked++;

        if (JSON.stringify(want) === JSON.stringify(got))
        {
            check.matched++;
        }
        else
        {
            check.mismatches.push(`${name}: expected ${JSON.stringify(want)}, measured ${JSON.stringify(got)}`);
        }
    }

    compare("orientation", expected.orientation, profile.orientation);
    compare("layout", expected.layout, profile.layout);
    compare("tipsAligned", expected.tipsAligned, profile.tipAlignment.aligned);
    compare("supportLabels", expected.supportLabels, profile.supportLabels);
    compare("cladeMarks", expected.cladeMarks === undefined ? undefined : [...expected.cladeMarks].sort(), [...profile.cladeMarks].sort());
    if (profile.font.italic === null && expected.italic !== undefined)
    {
        check.unmeasured.push("italic");
    }
    else
    {
        compare("italic", expected.italic, profile.font.italic);
    }

    compare("letterSpaced", expected.letterSpaced, profile.font.letterSpaced);
    compare("bands", expected.bands, profile.timeScaled.bands);
    compare("rangeBars", expected.rangeBars, profile.timeScaled.rangeBars > 0);
    compare("calibrated", expected.calibrated, profile.timeScaled.calibration !== null);
    compare("panels", expected.panels, profile.panels.length);

    return check;
}

/**
 * Whether a value is a box with four finite numbers.
 *
 * @param value - Value from case.json.
 * @returns True for a box.
 */
function isBox(value: unknown): value is Box
{
    if (typeof value !== "object" || value === null)
    {
        return false;
    }

    const box = value as Record<string, unknown>;

    return ["x0", "y0", "x1", "y1"].every((key) => typeof box[key] === "number" && Number.isFinite(box[key]));
}

/**
 * One line of the cold-run table: a case with no gold tree.
 */
type ColdRow = {
    name: string;
    tips: number;
    inTree: number;
    matched: number;
    names: number;
    warnings: number;
    errors: number;
};

const coldRows = new Array<ColdRow>();

/**
 * Reports a case run without a gold tree: what was found, how many names were matched, and
 * what the quality checks said, so that a reader can judge it before a gold tree exists.
 *
 * @param caseName - Case name.
 * @param document - Extraction document.
 * @param names - The paper's name list.
 */
function reportColdRun(caseName: string, document: ExtractionDocument, names: Array<string>): void
{
    const connected = collectConnected(document);
    let inTree = 0;
    let matched = 0;
    const matchedNames = new Set<string>();

    for (const tip of document.tips)
    {
        if (!connected.has(tip.id))
        {
            continue;
        }

        inTree++;

        if (tip.match !== null && tip.match.accepted)
        {
            matched++;
            matchedNames.add(tip.match.name);
        }
    }

    let warnings = 0;
    let errors = 0;

    for (const issue of document.qc)
    {
        if (issue.severity === "warning")
        {
            warnings++;
        }
        else if (issue.severity === "error")
        {
            errors++;
        }
    }

    coldRows.push({ name: caseName, tips: document.tips.length, inTree, matched, names: names.length, warnings, errors });

    for (const line of formatProfile(document.profile))
    {
        console.log(`profile ${line}`);
    }

    console.log(`cold: ${inTree} tips in the tree (${document.tips.length} found), ${matched} matched names of ${names.length} listed, ${warnings} warning(s), ${errors} error(s)`);
    const unmatchedListed = names.filter((name) => !matchedNames.has(name));

    if (unmatchedListed.length > 0)
    {
        console.log(`  listed names not matched: ${unmatchedListed.join(", ")}`);
    }

    for (const issue of document.qc)
    {
        if (issue.severity !== "info")
        {
            console.log(`  ${issue.severity} ${issue.code}: ${issue.message}`);
        }
    }
}

/**
 * One line of the closing summary table.
 */
type SummaryRow = {
    /**
     * Case name.
     */
    name: string;

    /**
     * Tips found.
     */
    tips: number;

    /**
     * Gold tips.
     */
    goldTips: number;

    /**
     * Tips named correctly.
     */
    named: number;

    /**
     * Gold splits recovered.
     */
    splits: number;

    /**
     * Gold splits in total.
     */
    goldSplits: number;

    /**
     * Extra splits.
     */
    extraSplits: number;

    /**
     * Whether the tree is identical.
     */
    identical: boolean;

    /**
     * Profile features checked and matched, or null when the case expects none.
     */
    profile: ProfileCheck | null;
};

const benchDir = path.dirname(url.fileURLToPath(import.meta.url));
// A run without name lists writes to a folder of its own, so that it stands beside the
// run with them and the two can be compared.
const outDir = process.argv.includes("--no-names") ? path.join(benchDir, "out", "no-names") : path.join(benchDir, "out");
const skipOcr = process.argv.includes("--no-ocr");
// With --steps the time each step takes is printed for every case.
const withSteps = process.argv.includes("--steps");
const strict = process.argv.includes("--strict");

// Cases whose image was there and whose extraction threw.
const failures = new Array<string>();
const withoutNames = process.argv.includes("--no-names");
const expectedIdentical = new Set(JSON.parse(fs.readFileSync(path.join(benchDir, "expectations.json"), "utf8")).identical as Array<string>);
const filter = process.argv.find((argument) => argument.startsWith("--only=")) ?? null;
/**
 * A module that supplies the OCR engine for a run in place of Tesseract.
 */
type OcrModule = {
    /**
     * Creates the engine.
     */
    createOcr(): Promise<OcrEngine>;
};

// Another engine can stand in for a run: a module that exports `createOcr`, named in OCR_MODULE.
const ocrModule = process.env.OCR_MODULE === undefined ? null : (await import(url.pathToFileURL(path.resolve(process.env.OCR_MODULE)).href)) as OcrModule;
const ocr = skipOcr ? null : (ocrModule === null ? await createTesseractOcr(tesseract) : await ocrModule.createOcr());
/**
 * Whether a line of a name list holds a name.
 *
 * @param line - Line of the file.
 * @returns True for a line that is not blank.
 */
function isNonBlankLine(line: string): boolean
{
    return line.trim().length > 0;
}

const knownNamesPath = path.join(benchDir, "..", "names", "known-taxa.txt");
const knownNames = fs.existsSync(knownNamesPath) ? fs.readFileSync(knownNamesPath, "utf8").split(/\r?\n/).filter((line) => line.trim().length > 0) : new Array<string>();
const knownCladesPath = path.join(benchDir, "..", "names", "known-clades.txt");
const knownClades = fs.existsSync(knownCladesPath) ? fs.readFileSync(knownCladesPath, "utf8").split(/\r?\n/).filter(isNonBlankLine) : new Array<string>();
const caseDirs = new Array<string>();

const holdout = process.argv.includes("--holdout");
const overrides: Record<string, unknown> = {};

for (const argument of process.argv)
{
    if (argument.startsWith("--set="))
    {
        const [key, value] = argument.slice("--set=".length).split("=");
        overrides[key] = JSON.parse(value);
    }
}

const roots = holdout ? [path.join(benchDir, "holdout", "cases")] : [path.join(benchDir, "cases"), path.join(benchDir, "generated", "cases")];

// One share of the cases, for a run split over several processes: --shard=2/8 takes every
// eighth case from the third on. `bench/parallel.ts` starts the shares and joins their output.
const shardArgument = process.argv.find((argument) => argument.startsWith("--shard=")) ?? null;
const [shardIndex, shardCount] = shardArgument === null ? [0, 1] : shardArgument.slice("--shard=".length).split("/").map(Number);
let caseNumber = 0;

for (const root of roots)
{
    if (!fs.existsSync(root))
    {
        continue;
    }

    for (const name of fs.readdirSync(root).sort())
    {
        if (filter === null || name.includes(filter.slice("--only=".length)))
        {
            if (caseNumber % shardCount === shardIndex)
            {
                caseDirs.push(path.join(root, name));
            }

            caseNumber++;
        }
    }
}

const summary = new Array<SummaryRow>();

for (const caseDir of caseDirs)
{
    const caseName = path.basename(caseDir);
    const casePath = path.join(caseDir, "case.json");

    if (!fs.existsSync(casePath))
    {
        continue;
    }

    const benchCase = JSON.parse(fs.readFileSync(casePath, "utf8")) as BenchCase;
    const imagePath = path.resolve(caseDir, benchCase.image);

    // A region must be a box; a case that describes the region in words is run whole.
    if (benchCase.region !== undefined && !isBox(benchCase.region))
    {
        console.log(`${caseName}: region is not a box (${JSON.stringify(benchCase.region)}); the whole image is analyzed`);
        benchCase.region = undefined;
    }

    if (!fs.existsSync(imagePath))
    {
        console.log(`${caseName}: image missing at ${imagePath}, skipped`);
        continue;
    }

    // An image kept inside the case directory is committed, so it must carry a license that
    // allows redistribution and the attribution that license requires.
    if (imagePath.startsWith(caseDir) && (benchCase.license === undefined || benchCase.attribution === undefined))
    {
        console.log(`${caseName}: image is inside the case directory but case.json has no license and attribution; skipped`);
        continue;
    }

    const names = new Array<string>();

    // Without the paper's list a figure is matched against the known taxa alone, as it is when
    // someone drops it into the viewer.
    for (const line of withoutNames ? [] : fs.readFileSync(path.resolve(caseDir, benchCase.names), "utf8").split(/\r?\n/))
    {
        if (line.trim().length > 0)
        {
            names.push(line.trim());
        }
    }

    // A case without a gold tree is run cold: its extraction is reported, not scored.
    const goldPath = benchCase.gold === undefined ? null : path.resolve(caseDir, benchCase.gold);
    const goldText = goldPath === null || !fs.existsSync(goldPath) ? null : extractFirstTreeFromNexus(fs.readFileSync(goldPath, "utf8"));

    if (goldPath !== null && goldText === null)
    {
        console.log(`${caseName}: no tree in gold file, skipped`);
        continue;
    }

    let document: ExtractionDocument;
    const stepTimings: Record<string, number> = {};

    try
    {
        document = await extractTree(await loadImage(imagePath), { stepTimings: withSteps ? stepTimings : undefined, ocr, names, knownNames, knownClades, source: benchCase.image, region: benchCase.region ?? null, exclude: benchCase.exclude, liftColoredGround: benchCase.lift_ground === true, parameters: overrides });
    }
    catch (error)
    {
        // One case must not stop the run; a crash is a finding like any other.
        console.log(`== ${caseName}`);
        console.log(`failed: ${error instanceof Error ? error.message : String(error)}`);
        coldRows.push({ name: caseName, tips: 0, inTree: 0, matched: 0, names: names.length, warnings: 0, errors: 1 });
        failures.push(caseName);
        continue;
    }

    // A case whose figure draws one tree in parts is read as a person reads it with the
    // tool: each part is a tree of the reading, and the second is joined to the first at
    // the tip that stands for it, as in the viewer. `join_at` in the case names that tip.
    let joinNote: string | null = null;

    if (benchCase.join_at !== undefined)
    {
        const wanted = benchCase.join_at.toLowerCase();
        const roots = findTreeRoots(document);
        let place: string | null = null;

        for (const tip of document.tips)
        {
            const name = tip.match !== null && tip.match.accepted ? tip.match.name : tip.label;

            if (name !== null && name.toLowerCase() === wanted && tip.parent !== null)
            {
                place = tip.id;
            }
        }

        let other: string | null = null;

        for (const root of roots)
        {
            if (place !== null && other === null && findRootOf(document, place) !== root)
            {
                other = root;
            }
        }

        if (place === null || other === null)
        {
            joinNote = place === null ? `join: no tip named ${benchCase.join_at} was read, so the trees are scored apart` : `join: the reading holds one tree, so nothing was joined at ${benchCase.join_at}`;
        }
        else
        {
            const result = joinAtTip(document, other, place);

            refreshDisconnectedIssues(document);
            joinNote = `join: ${result.message}`;
        }
    }

    const newick = formatDocumentAsNewick(document);
    const caseOut = path.join(outDir, caseName);
    fs.mkdirSync(caseOut, { recursive: true });
    fs.writeFileSync(path.join(caseOut, "document.json"), JSON.stringify(document, null, 2));
    fs.writeFileSync(path.join(caseOut, "tree.nwk"), `${newick === null ? "" : formatDocumentTreesAsNewick(document).join("\n")}\n`);
    await writeOverlay(imagePath, document, path.join(caseOut, "overlay.png"));

    console.log(`== ${caseName}`);
    console.log(`timings: ${formatTimings(document.timings)}`);

    if (joinNote !== null)
    {
        console.log(joinNote);
    }

    if (withSteps)
    {
        const parts = new Array<string>();

        for (const step of Object.keys(stepTimings))
        {
            parts.push(`${step}=${Math.round(stepTimings[step])}`);
        }

        console.log(`steps: ${parts.join("; ")}`);
    }

    if (newick === null)
    {
        console.log("no tree extracted");

        // A figure that gives no tree at all is the worst result, not no result: it stands in
        // the summary with none of its gold tips named.
        if (goldText !== null)
        {
            const gold = parseNewick(goldText);
            const itself = compareTrees(gold, gold);
            summary.push({ name: caseName, tips: document.tips.length, goldTips: itself.sharedLeaves.length, named: 0, splits: 0, goldSplits: 0, extraSplits: 0, identical: false, profile: null });
        }

        continue;
    }

    if (goldText === null)
    {
        reportColdRun(caseName, document, names);
        continue;
    }

    let goldTree;

    try
    {
        goldTree = parseNewick(goldText);
    }
    catch (error)
    {
        console.log(`gold tree does not parse: ${error instanceof Error ? error.message : String(error)}`);
        coldRows.push({ name: caseName, tips: document.tips.length, inTree: 0, matched: 0, names: names.length, warnings: 0, errors: 1 });
        continue;
    }

    // The names read anywhere in the figure, in whichever tree or in none: the score below
    // is of one tree, and a reading that lost a second tree whole can score the same or
    // better (Cau 2018, 118 names read and then 63, with its score up by two).
    let namedAnywhere = 0;

    for (const tip of document.tips)
    {
        namedAnywhere += tip.match !== null && tip.match.accepted ? 1 : 0;
    }

    console.log(`read: ${namedAnywhere} tip(s) with a name over the whole figure, in ${formatDocumentTreesAsNewick(document).length} tree(s)`);

    // A reading may hold several trees, and the gold tree is one of them: the tree scored
    // is the one that shares most names with it, the main tree where none shares more.
    const goldKeys = collectNameKeys(goldTree);
    let aligned = alignLeafNames(parseNewick(newick), goldKeys);
    let comparison = compareTrees(goldTree, aligned.tree);
    const trees = formatDocumentTreesAsNewick(document);

    for (let index = 1; index < trees.length; index++)
    {
        const candidate = alignLeafNames(parseNewick(trees[index]), goldKeys);
        const other = compareTrees(goldTree, candidate.tree);

        if (other.sharedLeaves.length > comparison.sharedLeaves.length)
        {
            comparison = other;
            aligned = candidate;
            console.log(`scored: tree ${index + 1} of ${trees.length}, which shares more names with the gold tree than the main tree`);
        }
    }

    if (aligned.renamed.length > 0)
    {
        console.log(`names taken as the gold tree's, differing in spaces or punctuation alone: ${aligned.renamed.join(", ")}`);
    }

    const profileCheck = benchCase.profile === undefined ? null : checkProfile(benchCase.profile, document.profile);
    summary.push({
        name: caseName,
        tips: document.tips.length,
        goldTips: comparison.sharedLeaves.length + comparison.missingLeaves.length,
        named: comparison.sharedLeaves.length,
        splits: comparison.matchedSplits,
        goldSplits: comparison.referenceSplits,
        extraSplits: comparison.extraSplits.length,
        identical: comparison.identical,
        profile: profileCheck,
    });

    for (const line of formatProfile(document.profile))
    {
        console.log(`profile ${line}`);
    }

    if (profileCheck !== null)
    {
        for (const mismatch of profileCheck.mismatches)
        {
            console.log(`  profile mismatch, ${mismatch}`);
        }

        for (const name of profileCheck.unmeasured)
        {
            console.log(`  profile not measured: ${name}`);
        }
    }

    console.log(`tips: ${document.tips.length} found, ${comparison.sharedLeaves.length} named correctly, ${comparison.missingLeaves.length} gold names missing, ${comparison.extraLeaves.length} extra`);
    console.log(`splits: ${comparison.matchedSplits}/${comparison.referenceSplits} gold splits recovered, ${comparison.extraSplits.length} extra; identical=${comparison.identical}`);

    if (comparison.missingLeaves.length > 0)
    {
        console.log(`  missing names: ${comparison.missingLeaves.join(", ")}`);
    }

    if (comparison.extraLeaves.length > 0)
    {
        console.log(`  extra names: ${comparison.extraLeaves.join(", ")}`);
    }

    for (const split of comparison.missingSplits.slice(0, 10))
    {
        console.log(`  missing split: {${split.join(", ")}}`);
    }

    for (const split of comparison.extraSplits.slice(0, 10))
    {
        console.log(`  extra split: {${split.join(", ")}}`);
    }

    for (const issue of document.qc)
    {
        if (issue.severity !== "info")
        {
            console.log(`  ${issue.severity} ${issue.code}: ${issue.message}`);
        }
    }
}

if (ocr !== null)
{
    await ocr.terminate();
}

if (coldRows.length > 0)
{
    console.log("");
    console.log("cold run (no gold tree)".padEnd(32), "in tree".padStart(9), "found".padStart(7), "matched".padStart(9), "warn".padStart(6), "error".padStart(6));

    for (const row of coldRows)
    {
        console.log(row.name.padEnd(32), `${row.inTree}`.padStart(9), `${row.tips}`.padStart(7), `${row.matched}/${row.names}`.padStart(9), `${row.warnings}`.padStart(6), `${row.errors}`.padStart(6));
    }
}

console.log("");
console.log("case".padEnd(32), "tips".padStart(9), "named".padStart(9), "splits".padStart(11), "extra".padStart(6), "profile".padStart(8), " identical");
const regressions = new Array<string>();

for (const row of summary)
{
    const expected = expectedIdentical.has(row.name);
    let verdict = row.identical ? " yes" : " no";

    if (expected && !row.identical)
    {
        verdict = " no  <-- expected identical";
        regressions.push(row.name);
    }
    else if (!expected && row.identical)
    {
        verdict = " yes (add to expectations.json)";
    }

    console.log(
        row.name.padEnd(32),
        `${row.tips}/${row.goldTips}`.padStart(9),
        `${row.named}/${row.goldTips}`.padStart(9),
        `${row.splits}/${row.goldSplits}`.padStart(11),
        `${row.extraSplits}`.padStart(6),
        (row.profile === null ? "-" : `${row.profile.matched}/${row.profile.checked}`).padStart(8),
        verdict,
    );
}

if (strict && regressions.length > 0)
{
    console.log(`\n${regressions.length} case(s) expected identical are not: ${regressions.join(", ")}`);
    process.exitCode = 1;
}

// A case that could not be run is no pass: with the image library missing every case failed
// this way, and the strict run reported nothing wrong.
if (strict && failures.length > 0)
{
    console.log(`\n${failures.length} case(s) failed to run: ${failures.join(", ")}`);
    process.exitCode = 1;
}
