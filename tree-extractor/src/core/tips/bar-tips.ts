/**
 * Tips whose branch ends in the bar of a range: a colored bar between the branch and
 * the name, or a bar with a rounded end.
 */

import type { ExtractionDocument, QcIssue, RgbaImage, TextLine, Tip } from "../types.ts";
import { createId } from "../edit.ts";
import { barContrast, stubDarkest } from "./tones.ts";

/**
 * Carries a tip through a colored bar to the name beyond it. From the end of each branch
 * that has no name, or whose name's row begins on the branch's end, the image is followed
 * to the right for as long as the row of pixels at the branch's height differs in color from
 * the rows above and below: a bar. The name that begins where the bar ends is the tip's, and
 * a row that took the bar in with its letters is cut back to the letters.
 *
 * @param document - Extraction document, after labels were assigned; changed in place.
 * @param image - The figure in the document's frame, in color.
 * @returns A note when tips were carried.
 */
export function carryTipsThroughBars(document: ExtractionDocument, image: RgbaImage): Array<QcIssue>
{
    const { width, height, data } = image;
    const glyph = document.glyphHeight;
    const apart = Math.max(4, Math.round(0.6 * glyph));
    let carried = 0;

    function differ(x: number, y: number, otherY: number): boolean
    {
        const first = 4 * (y * width + x);
        const second = 4 * (otherY * width + x);

        return Math.abs(data[first] - data[second]) + Math.abs(data[first + 1] - data[second + 1]) + Math.abs(data[first + 2] - data[second + 2]) >= barContrast;
    }

    // Where the bar that begins at a point ends, or the point itself with no bar there. A
    // bar is of one color from end to end; lettering differs from the ground too, but
    // changes from letter to gap.
    function findBarEnd(x: number, y: number): number
    {
        let end = x;
        let misses = 0;
        let first = -1;
        let last = -1;

        if (y - apart < 0 || y + apart >= height)
        {
            return x;
        }

        // A bar may be shaded: white at the branch's end, darkening to black and fading to
        // white again before the name (Herne 2019, four tips whose names stand past such
        // bars). It is then of no one color, but changes little from one pixel to the
        // next, where lettering changes at once; and it begins a little way past the
        // branch's end, where its shade first tells from the ground.
        for (let column = x + 2; column < width && misses <= (first < 0 ? apart : 2); column++)
        {
            const offset = 4 * (y * width + column);
            const steady = first < 0 || Math.abs(data[offset] - data[last]) + Math.abs(data[offset + 1] - data[last + 1]) + Math.abs(data[offset + 2] - data[last + 2]) < barContrast;

            if (steady && differ(column, y, y - apart) && differ(column, y, y + apart))
            {
                first = first < 0 ? offset : first;
                last = offset;
                end = column;
                misses = 0;
            }
            else
            {
                misses++;
            }
        }

        return end;
    }

    for (const tip of document.tips)
    {
        if (tip.parent === null)
        {
            continue;
        }

        let own: TextLine | null = null;

        for (const row of document.textLines)
        {
            own = row.id === tip.textLine ? row : own;
        }

        // A tip with a name a little way off is as it should be: only a row that begins on
        // the branch's very end may have taken a bar in (Otero 2015, where a row beginning
        // a letter's breadth off was cut and a split was lost).
        if (own !== null && own.box.x0 > tip.x + 3)
        {
            continue;
        }

        // The bar may sit a pixel or two off the branch's middle.
        let end = Math.round(tip.x);
        const level = Math.round(tip.y);

        for (let offset = -2; offset <= 2; offset++)
        {
            end = Math.max(end, findBarEnd(Math.round(tip.x), level + offset));
        }

        if (end - tip.x < 2 * glyph)
        {
            continue;
        }

        if (own !== null)
        {
            // The row took the bar in: it is cut back to what stands past the bar.
            if (own.box.x1 - end >= 3 * glyph && end > own.box.x0)
            {
                own.box = { ...own.box, x0: end + 1 };
                tip.x = end;
                carried++;
            }

            continue;
        }

        let best: TextLine | null = null;

        for (const row of document.textLines)
        {
            const middle = (row.box.y0 + row.box.y1) / 2;
            const gap = row.box.x0 - end;

            if (row.role === "unassigned" && row.frame === undefined && row.glyphCount >= 3 && Math.abs(middle - tip.y) <= 0.6 * glyph && gap >= -glyph && gap <= 1.5 * glyph && (best === null || row.box.x0 < best.box.x0))
            {
                best = row;
            }
        }

        if (best !== null)
        {
            tip.textLine = best.id;
            tip.x = end;
            best.role = "tip";
            carried++;
        }
    }

    if (carried === 0)
    {
        return [];
    }

    return [{ severity: "info", code: "tips-carried-through-bars", message: `${carried} tip(s) were carried through a colored bar, too pale to be ink, to the name at its end`, subject: null }];
}

/**
 * Gives a tip to a name at the rounded end of a node's line: the line stops, turns through
 * a quarter circle and runs a glyph or so to the name, and the turn and the stub, the size
 * of a letter, are taken for lettering with the name (Zhou 2026, the first and the last
 * tip of two nodes).
 *
 * The name's row has no tip and begins within a glyph of a node's line. Its middle lies
 * past the line's end, by no more than six tenths of a glyph, and no tip of the node ends
 * that far out already. Ink runs on from the line's end, column by column, to a stub at
 * the row's middle half a glyph long or more.
 *
 * @param document - Extraction document, after labels were assigned; changed in place.
 * @param image - The figure in the document's frame.
 * @returns A note when tips were made.
 */
export function recoverRoundedEndTips(document: ExtractionDocument, image: RgbaImage): Array<QcIssue>
{
    const { width, height, data } = image;
    const glyph = document.glyphHeight;
    const reach = Math.round(0.6 * glyph);
    const thickness = Math.max(1, Math.round(document.profile.lineThickness));
    let made = 0;

    function isInk(x: number, y: number): boolean
    {
        const offset = 4 * (y * width + x);

        return x >= 0 && y >= 0 && x < width && y < height && 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2] < stubDarkest;
    }

    // Whether a column holds ink between two heights.
    function isInkedBetween(x: number, from: number, to: number): boolean
    {
        for (let y = Math.min(from, to) - 2; y <= Math.max(from, to) + 2; y++)
        {
            if (isInk(x, y))
            {
                return true;
            }
        }

        return false;
    }

    // Where the level run of ink that begins at a column ends.
    function findRunEnd(column: number, y: number): number
    {
        let end = column;

        while (end < width && (isInk(end, y) || isInk(end, y - 1) || isInk(end, y + 1)))
        {
            end++;
        }

        return end;
    }

    for (const row of document.textLines)
    {
        if (row.role !== "unassigned" || row.glyphCount < 4 || row.frame !== undefined)
        {
            continue;
        }

        const middle = Math.round((row.box.y0 + row.box.y1) / 2);

        for (const node of document.nodes)
        {
            const above = node.y0 - middle;
            const below = middle - node.y1;
            const past = Math.max(above, below);
            const end = above > below ? Math.round(node.y0) : Math.round(node.y1);
            const column = Math.round(node.x);

            if (row.role !== "unassigned" || node.parent === null || Math.abs(row.box.x0 - node.x) > glyph || past < 2 || past > reach || node.children.length < 2)
            {
                continue;
            }

            // The stub, at the height of the row's middle or up to a third of a glyph
            // nearer the line: the middle lies low where letters go below the line.
            let stubStart = -1;
            let stubEnd = -1;
            let level = middle;

            for (let shift = 0; shift <= glyph / 3 && stubStart < 0; shift++)
            {
                const y = above > below ? middle + shift : middle - shift;

                for (let x = column; x <= column + reach + 2 && stubStart < 0; x++)
                {
                    const runEnd = isInk(x, y) ? findRunEnd(x, y) : x;

                    if (runEnd - x >= 0.5 * glyph)
                    {
                        stubStart = x;
                        stubEnd = runEnd;
                        level = y;
                    }
                }
            }

            let joined = stubStart >= 0 && stubEnd - stubStart <= 3 * glyph;

            // From the line's far edge: the turn leaves the line's middle a few rows early.
            for (let x = column + thickness; joined && x < stubStart; x++)
            {
                joined = isInkedBetween(x, end, level);
            }

            // Nothing of the node ends out here already.
            for (const tip of document.tips)
            {
                joined = joined && !(node.children.includes(tip.id) && Math.abs(tip.y - level) <= glyph / 2);
            }

            if (!joined)
            {
                continue;
            }

            const tip: Tip = { id: createId(document, "t"), x: stubEnd, y: level, parent: node.id, textLine: row.id, label: null, match: null, source: "traced", age: null };

            if (above > below)
            {
                node.children.unshift(tip.id);
                node.y0 = level;
            }
            else
            {
                node.children.push(tip.id);
                node.y1 = level;
            }

            document.tips.push(tip);
            row.role = "tip";
            made++;
        }
    }

    return made === 0 ? [] : [{ severity: "info", code: "rounded-end-tips-recovered", message: `${made} tip(s) added for a name at the rounded end of a node's line`, subject: null }];
}
