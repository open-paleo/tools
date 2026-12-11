/**
 * Notes on a finished reading: quality checks, how the figure was turned, and the time
 * each step took.
 */

import type { ExtractionDocument, QcIssue } from "./types.ts";
import type { OrientationFind } from "./orientation.ts";
import { getTipDisplayName } from "./newick.ts";

/**
 * Adds quality-control findings about labels and overall shape.
 *
 * @param document - Document whose qc list is extended.
 */
export function runQualityChecks(document: ExtractionDocument): void
{
    for (const tip of document.tips)
    {
        if (tip.match !== null && tip.match.accepted && tip.match.source === "known")
        {
            // A name the known taxa only confirmed, letter for letter, needs no remark; one
            // they changed does, and so does a species they could not vouch for.
            const read = (tip.label ?? "").trim();

            if (tip.match.speciesAsRead === true)
            {
                document.qc.push({
                    severity: "info",
                    code: "species-as-read",
                    message: `tip ${tip.id}: the known taxa have the genus of "${tip.match.name}" but not this species, which is kept as read`,
                    subject: tip.id,
                });
            }
            else if (read.toLowerCase() !== tip.match.name.toLowerCase())
            {
                document.qc.push({
                    severity: "warning",
                    code: "known-name-used",
                    message: `tip ${tip.id} read as "${read}" is named "${tip.match.name}" from the known taxa, not from a supplied name list`,
                    subject: tip.id,
                });
            }
        }
    }

    const issues = new Array<QcIssue>();
    const seen = new Map<string, string>();

    for (const tip of document.tips)
    {
        if (tip.textLine === null)
        {
            issues.push({ severity: "warning", code: "tip-unlabelled", message: `tip ${tip.id} has no label text nearby`, subject: tip.id });
        }
        else if (tip.match !== null && !tip.match.accepted)
        {
            issues.push({
                severity: "warning",
                code: "label-unmatched",
                message: `tip ${tip.id} read as "${tip.label ?? ""}" matches nothing in the name list (best ${tip.match.name}, ${tip.match.similarity.toFixed(2)})`,
                subject: tip.id,
            });
        }

        // Within one tree: a figure of two trees over the same taxa has every name twice,
        // once in each, and each tree is read on its own (Arbour 2014, Isasmendi 2024).
        const name = getTipDisplayName(document, tip.id);
        let piece = tip.parent ?? tip.id;
        let climbing = true;

        while (climbing)
        {
            climbing = false;

            for (const node of document.nodes)
            {
                if (node.id === piece && node.parent !== null)
                {
                    piece = node.parent;
                    climbing = true;
                }
            }
        }

        const key = `${piece}\n${name}`;
        const earlier = seen.get(key);

        if (earlier !== undefined)
        {
            issues.push({ severity: "error", code: "duplicate-name", message: `tips ${earlier} and ${tip.id} both resolve to "${name}"`, subject: tip.id });
        }
        else
        {
            seen.set(key, tip.id);
        }
    }

    issues.push({
        severity: "info",
        code: "summary",
        message: `${document.tips.length} tip(s), ${document.nodes.length} node(s), ${document.textLines.length} text line(s)`,
        subject: null,
    });

    document.qc.push(...issues);
}

/**
 * Formats stage timings for display.
 *
 * @param timings - Milliseconds per stage.
 * @returns Comma-separated summary.
 */
export function formatTimings(timings: Record<string, number>): string
{
    const parts = new Array<string>();

    for (const stage of Object.keys(timings))
    {
        parts.push(`${stage} ${timings[stage]} ms`);
    }

    return parts.join(", ");
}

/**
 * Records how the figure's orientation was decided, when it was turned or could not be
 * decided.
 *
 * @param find - The detector's decision and evidence, or null when detection was off.
 * @param quarterTurns - Clockwise quarter turns applied.
 * @returns At most one informational issue.
 */
export function describeOrientation(find: OrientationFind | null, quarterTurns: number): Array<QcIssue>
{
    if (find === null || find.orientation === "root-left")
    {
        return [];
    }

    const evidence = `${find.rightEnds} branch end(s) with a label to the right, ${find.topEnds} with one above, ${find.bottomEnds} with one below; ${find.uprightGlyphs} glyph(s) level, ${find.sidewaysGlyphs} on their side`;

    if (find.orientation === "unknown")
    {
        return [{ severity: "info", code: "orientation-undecided", message: `the figure's orientation could not be decided (${evidence}; ${Math.round(100 * find.runCoverage)}% of the line art in straight runs), so it was taken as drawn`, subject: null }];
    }

    return [{ severity: "info", code: "figure-turned", message: `the figure was turned ${quarterTurns === 1 ? "clockwise" : "counterclockwise"} to put the root on the left (${evidence})`, subject: null }];
}
