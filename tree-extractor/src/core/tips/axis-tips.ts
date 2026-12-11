/**
 * Tips that belong to a time axis or stand behind a line across the figure.
 */

import type { ExtractionDocument, QcIssue, TextLine, Tip, TreeNode } from "../types.ts";
import { compareNumbers } from "../raster.ts";
import { mapPointFromFrame } from "../geometry.ts";
import { deleteTip } from "../edit.ts";

/**
 * On a slanted figure whose tips end on one line, drops unlabelled tips that end well behind
 * it: pieces of a bracket or a letter that touched the tree and were read as stubs.
 *
 * @param document - Document with its profile measured and labels paired.
 * @param glyphHeight - Glyph height in pixels.
 * @returns One informational issue per tip dropped.
 */
export function dropTipsBehindLine(document: ExtractionDocument, glyphHeight: number): Array<QcIssue>
{
    const issues = new Array<QcIssue>();
    const xs = new Array<number>();

    for (const tip of document.tips)
    {
        if (tip.parent !== null)
        {
            xs.push(tip.x);
        }
    }

    if (xs.length < 4)
    {
        return issues;
    }

    // The tip line of a slanted figure is looser than a rectangular one's, since stubs and
    // markers end at slightly different columns: the median, with most tips within a glyph.
    xs.sort(compareNumbers);
    const line = xs[Math.floor(xs.length / 2)];
    let near = 0;

    for (const x of xs)
    {
        near += Math.abs(x - line) <= glyphHeight ? 1 : 0;
    }

    if (near < 0.6 * xs.length)
    {
        return issues;
    }

    const behind = new Array<string>();

    for (const tip of document.tips)
    {
        // Two glyphs behind or more: a spur left at a node's dot ended exactly two behind
        // (Hill 2003).
        if (tip.textLine === null && tip.x <= line - 2 * glyphHeight)
        {
            behind.push(tip.id);
        }
    }

    // A tip that ends behind the line may be a branch that broke off short, a hairline too
    // pale to follow to its end (Gauthier 1986, the first of its eight tips). Where the branch, run on
    // from its node through the tip, comes to the start of a slanted name that no tip has,
    // at the tip line, the tip is set there and takes the name.
    const nodes = new Map<string, TreeNode>();

    for (const node of document.nodes)
    {
        nodes.set(node.id, node);
    }

    for (const id of behind)
    {
        let tip: Tip | null = null;

        for (const candidate of document.tips)
        {
            tip = candidate.id === id ? candidate : tip;
        }

        const parent = tip === null || tip.parent === null ? undefined : nodes.get(tip.parent);
        let kept = false;

        if (tip !== null && parent !== undefined)
        {
            // A node of a slanted tree is a point.
            const nodeY = (parent.y0 + parent.y1) / 2;
            const length = Math.hypot(tip.x - parent.x, tip.y - nodeY);
            let best: TextLine | null = null;
            let bestAhead = Infinity;

            for (const row of document.textLines)
            {
                if (row.frame === undefined || row.role !== "unassigned" || row.glyphCount < 4 || length < glyphHeight)
                {
                    continue;
                }

                const start = mapPointFromFrame(row.frame, row.box.x0, (row.box.y0 + row.box.y1) / 2);
                const ahead = ((start.x - parent.x) * (tip.x - parent.x) + (start.y - nodeY) * (tip.y - nodeY)) / length;
                const aside = Math.abs((start.x - parent.x) * (tip.y - nodeY) - (start.y - nodeY) * (tip.x - parent.x)) / length;

                if (ahead > length && aside <= 1.5 * glyphHeight && Math.abs(start.x - line) <= 2 * glyphHeight && ahead < bestAhead)
                {
                    best = row;
                    bestAhead = ahead;
                }
            }

            if (best !== null)
            {
                tip.x = Math.round(parent.x + ((tip.x - parent.x) * bestAhead) / length);
                tip.y = Math.round(nodeY + ((tip.y - nodeY) * bestAhead) / length);
                tip.textLine = best.id;
                best.role = "tip";
                kept = true;
                issues.push({ severity: "info", code: "tip-carried-to-name", message: `tip ${id} ended short of the tip line; its branch run on meets a name no tip had, and the tip was set there`, subject: id });
            }
        }

        if (kept)
        {
            continue;
        }

        deleteTip(document, id);
        issues.push({ severity: "info", code: "tip-behind-line", message: `tip ${id} ended well behind the tip line with no label and was dropped`, subject: null });
    }

    return issues;
}

/**
 * Drops tips that lie on the time axis: the axis line traces as a branch when a tick or a
 * frame line connects it to the tree, and its ends then read the legend or the axis labels.
 *
 * @param document - Document with its profile measured.
 * @param glyphHeight - Glyph height in pixels.
 * @returns One informational issue per tip dropped.
 */
export function dropAxisTips(document: ExtractionDocument, glyphHeight: number): Array<QcIssue>
{
    const axis = document.profile.timeScaled.axis;
    const issues = new Array<QcIssue>();

    if (axis === null)
    {
        return issues;
    }

    const onAxis = new Array<string>();
    // The column most tips end on, where half of them or more end on one: a tip that ends
    // there with a row of its own beside it is a tip of the tree, and the line taken for
    // an axis is the long branch to its node (Poole 2022z, Agilisaurus and Hexinlusaurus,
    // sisters on a short node at the end of a branch 600 pixels long, crossed by six
    // others).
    const columns = new Map<number, number>();
    let column = -1;
    let most = 0;

    for (const tip of document.tips)
    {
        const key = Math.round(tip.x / 4);
        const count = (columns.get(key) ?? 0) + 1;

        columns.set(key, count);

        if (count > most)
        {
            most = count;
            column = key;
        }
    }

    for (const tip of document.tips)
    {
        const aligned = 2 * most >= document.tips.length && Math.abs(Math.round(tip.x / 4) - column) <= 1 && tip.textLine !== null;
        // A tip with a row of its own that ends over or under the line, clear of it, ends
        // on a branch beside the axis and not on the axis (Novas 2012, a tip on a short
        // bracket beside its sister's long bar, which was taken for the axis).
        const clear = tip.textLine !== null && (tip.y < axis.y0 - glyphHeight / 2 || tip.y > axis.y1 + glyphHeight / 2);

        if (!aligned && !clear && tip.y >= axis.y0 - glyphHeight && tip.y <= axis.y1 + glyphHeight && tip.x >= axis.x0 - 2 * glyphHeight && tip.x <= axis.x1 + 2 * glyphHeight)
        {
            onAxis.push(tip.id);
        }
    }

    for (const id of onAxis)
    {
        deleteTip(document, id);
        issues.push({ severity: "info", code: "axis-tip-dropped", message: `tip ${id} lay on the time axis and was dropped`, subject: null });
    }

    return issues;
}
