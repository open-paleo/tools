/**
 * Rows of text cut or parted where they took in more than a tip's name.
 */

import type { ExtractionDocument, Mask, QcIssue, TextLine, Tip, TreeNode } from "../types.ts";

/**
 * Cuts a row of text back past a solid block at its start: the bar of a tip's range set
 * hard against its name, dark as ink and as tall as a letter, which the text pass took for
 * the name's first glyph. The row then begins before the branch's end, the tip at the bar's
 * far side stands inside it, and the name goes to no tip (Gonzalez Riga 2018, two names on
 * dark bars).
 *
 * A block is a stretch at the row's start where ink fills seven tenths of the row's height
 * at every column, eight tenths of a glyph long or more. No letter is that: the stem of a
 * bold capital is a fifth as long. Three glyphs of row must be left after it.
 *
 * @param document - Extraction document, before labels are assigned; changed in place.
 * @param textInk - Text ink, the bars with it.
 * @returns A note when rows were cut.
 */
export function cutRowsPastBlocks(document: ExtractionDocument, textInk: Mask): Array<QcIssue>
{
    const glyph = document.glyphHeight;
    let cut = 0;

    for (const row of document.textLines)
    {
        const { box } = row;
        const tall = box.y1 - box.y0;

        if (row.frame !== undefined || tall < 0.6 * glyph || box.x1 - box.x0 < 4 * glyph)
        {
            continue;
        }

        let end = box.x0;
        let started = -1;

        for (let x = box.x0; x < box.x1; x++)
        {
            let inked = 0;

            for (let y = box.y0; y < box.y1; y++)
            {
                inked += textInk.data[y * textInk.width + x];
            }

            if (10 * inked >= 7 * tall)
            {
                started = started < 0 ? x : started;
                end = x + 1;
            }
            else if (started >= 0 || x - box.x0 > 0.5 * glyph)
            {
                break;
            }
        }

        if (started < 0 || end - started < 0.8 * glyph || box.x1 - end < 3 * glyph)
        {
            continue;
        }

        row.box = { x0: end + 1, y0: box.y0, x1: box.x1, y1: box.y1 };
        cut++;
    }

    return cut === 0 ? [] : [{ severity: "info", code: "rows-cut-past-bars", message: `${cut} row(s) of text that began with the solid bar of a range were cut back to their letters`, subject: null }];
}

/**
 * Gives a tip with no name the part of a tall row it stands in. A clade's name in capitals
 * may be set level with the gap between two tips, an arrow before it, and is found as one
 * row with the name of the tip over it: two lines deep, and no tip's row (Cau 2018, a
 * genus, a bracket's arrow and its family's name, with an age under the genus).
 *
 * A tip with no row stands in the first four glyphs of an unassigned row 1.8 glyphs tall
 * or more. On the tip's own level, six tenths of a glyph over and under it, lettering
 * begins within two glyphs and a half after the tip and runs to a gap a glyph wide or to
 * an upright that crosses the level, a glyph and a half tall. Three glyphs of it or more
 * are made a row of the tip's own, where they are lettering with spaces in it and four
 * glyphs or more of the row lie beyond; the tall row is left as it was.
 *
 * @param document - Extraction document, before labels are read; changed in place.
 * @param textInk - Text ink, the lines with it.
 * @returns A note when rows were made.
 */
export function partTallRowsAtTips(document: ExtractionDocument, textInk: Mask): Array<QcIssue>
{
    const glyph = document.glyphHeight;
    const made = new Array<TextLine>();
    let highest = 0;

    for (const row of document.textLines)
    {
        highest = Math.max(highest, Number(row.id.slice(1)) || 0);
    }

    // Whether a column holds ink between two heights.
    function hasInk(x: number, y0: number, y1: number): boolean
    {
        for (let y = y0; y < y1; y++)
        {
            if (textInk.data[y * textInk.width + x] === 1)
            {
                return true;
            }
        }

        return false;
    }

    // The first upright after a column that crosses a level, or the image's width.
    function findUprightAfter(x: number, level: number): number
    {
        let first = textInk.width;

        for (const vertical of document.verticals)
        {
            const { box } = vertical;

            if (box.x0 > x && box.x0 < first && box.y0 <= level && box.y1 >= level && box.y1 - box.y0 >= 1.5 * glyph)
            {
                first = box.x0;
            }
        }

        return first;
    }

    for (const tip of document.tips)
    {
        if (tip.textLine !== null || tip.parent === null)
        {
            continue;
        }

        for (const row of document.textLines)
        {
            const { box } = row;

            if (row.role !== "unassigned" || row.frame !== undefined || row.glyphCount < 12 || box.y1 - box.y0 < 1.8 * glyph || tip.x < box.x0 || tip.x > box.x0 + 4 * glyph || tip.y < box.y0 || tip.y > box.y1)
            {
                continue;
            }

            const top = Math.max(box.y0, Math.round(tip.y - 0.6 * glyph));
            const bottom = Math.min(box.y1, Math.round(tip.y + 0.6 * glyph));
            const stop = Math.min(box.x1, findUprightAfter(Math.round(tip.x), Math.round(tip.y)) - 1);
            let start = Math.round(tip.x) + 2;

            while (start < stop && start <= tip.x + 2.5 * glyph && !hasInk(start, top, bottom))
            {
                start++;
            }

            let end = start;
            let blank = 0;
            let letters = 0;

            for (let x = start; x < stop && blank < glyph; x++)
            {
                letters += blank > 0 && hasInk(x, top, bottom) ? 1 : 0;
                blank = hasInk(x, top, bottom) ? 0 : blank + 1;
                end = blank === 0 ? x + 1 : end;
            }

            // Lettering, with the spaces between its letters, and more of the row after
            // it: the bar of a range is one piece, and a name alone in its row needs no
            // parting (Hendrickx 2024, the lines of range boxes given rows of their own).
            if (start > tip.x + 2.5 * glyph || end - start < 3 * glyph || letters < 4 || box.x1 - end < 4 * glyph)
            {
                continue;
            }

            highest++;

            const own: TextLine = { id: `l${highest}`, box: { x0: start, y0: top, x1: end, y1: bottom }, glyphCount: Math.max(4, Math.round((end - start) / (0.6 * glyph))), role: "tip", ocr: null };

            made.push(own);
            tip.textLine = own.id;

            break;
        }
    }

    document.textLines.push(...made);

    return made.length === 0 ? [] : [{ severity: "info", code: "tall-rows-parted", message: `${made.length} tip(s) with no name were given the part of a tall row on their own level`, subject: null }];
}

/**
 * Cuts a row of text back to where its own tip stands. On a ladder of short nodes with
 * large type, a support value, the node's line, the branch of a tip and the tip's name
 * stand on one level a few pixels apart and are found as one row: the tip then stands
 * inside the row that names it, and is paired with nothing (Sen 2025).
 *
 * A tip with no name stands inside a row, its node's line inside the row as well, with
 * nothing but the branch between the two, ink far lower than a letter, and letters
 * beginning within two glyphs and a half after the tip: a branch is cut a glyph short of
 * its name where it was found. The row is cut to begin after the tip. Three glyphs of
 * row must be left.
 *
 * @param document - Extraction document, before labels are assigned; changed in place.
 * @param textInk - Text ink, the lines with it.
 * @returns A note when rows were cut.
 */
export function cutRowsAtOwnBranches(document: ExtractionDocument, textInk: Mask): Array<QcIssue>
{
    const glyph = document.glyphHeight;
    const nodes = new Map<string, TreeNode>();
    let cut = 0;

    for (const node of document.nodes)
    {
        nodes.set(node.id, node);
    }

    // How tall the ink of a column stands within a row.
    function measureInk(x: number, y0: number, y1: number): number
    {
        let inked = 0;

        for (let y = y0; y < y1; y++)
        {
            inked += textInk.data[y * textInk.width + x];
        }

        return inked;
    }

    // How tall the stroke through one level stands at a column, within a row.
    function measureStroke(x: number, level: number, y0: number, y1: number): number
    {
        let top = level;
        let bottom = level;

        if (level < y0 || level >= y1 || textInk.data[level * textInk.width + x] === 0)
        {
            return 0;
        }

        while (top - 1 >= y0 && textInk.data[(top - 1) * textInk.width + x] === 1)
        {
            top--;
        }

        while (bottom + 1 < y1 && textInk.data[(bottom + 1) * textInk.width + x] === 1)
        {
            bottom++;
        }

        return bottom - top + 1;
    }

    // Whether a tip's node holds another tip within two glyphs of it: the two arms of a
    // pair's bracket.
    function hasSisterTip(tip: Tip, parent: TreeNode): boolean
    {
        for (const other of document.tips)
        {
            if (other !== tip && parent.children.includes(other.id) && Math.abs(other.y - tip.y) <= 2 * glyph)
            {
                return true;
            }
        }

        return false;
    }

    for (const row of document.textLines)
    {
        const { box } = row;

        if (row.frame !== undefined || row.role !== "unassigned")
        {
            continue;
        }

        for (const tip of document.tips)
        {
            const parent = tip.parent === null ? undefined : nodes.get(tip.parent);
            let end = Math.round(tip.x);

            if (tip.textLine !== null || parent === undefined || tip.y < box.y0 || tip.y > box.y1 || parent.x <= box.x0)
            {
                continue;
            }

            // A tip set on the node's line itself, for a name glued to it, has its branch
            // still in the row: the low ink that runs on from the line (Wang 2024,
            // a tip on a branch of 19 pixels, in a row that began at the support
            // value before the node).
            const glued = end <= parent.x + 0.3 * glyph;

            if (glued)
            {
                end = Math.round(parent.x) + 1;

                while (end < box.x1 && 10 * measureInk(end, box.y0, box.y1) >= 6 * (box.y1 - box.y0))
                {
                    end++;
                }

                let inked = end < box.x1 ? measureInk(end, box.y0, box.y1) : 0;

                while (end < box.x1 && inked > 0 && 10 * inked < 4 * (box.y1 - box.y0))
                {
                    end++;
                    inked = end < box.x1 ? measureInk(end, box.y0, box.y1) : 0;
                }
            }

            if (end <= parent.x + 0.3 * glyph || box.x1 - end < 3 * glyph)
            {
                continue;
            }

            // The branch alone between the node's line and the tip: ink under four tenths
            // of the row's height at nine columns in ten. A letter is taller, and the first
            // of the name may lean over the branch's end.
            // From past the node's own line, which a disc may make broad: the columns that
            // are ink for most of the row's height just after it are the line's.
            let from = Math.round(parent.x) + 1;

            while (from < end - 2 && 10 * measureInk(from, box.y0, box.y1) >= 6 * (box.y1 - box.y0))
            {
                from++;
            }

            let low = 0;

            for (let x = from; x < end - 2; x++)
            {
                const inked = measureInk(x, box.y0, box.y1);

                low += inked > 0 && 10 * inked < 4 * (box.y1 - box.y0) ? 1 : 0;
            }

            // Inside the bracket of a pair of tips the node's age is printed between the
            // arms, under this branch and in the row with it: the branch alone is then
            // the stroke through the tip's own level (Cau 2018, an age between the arms
            // of a pair, the upper tip dropped with no name).
            if (!glued && 10 * low < 9 * (end - 2 - from) && hasSisterTip(tip, parent))
            {
                low = 0;

                for (let x = from; x < end - 2; x++)
                {
                    const stroke = measureStroke(x, Math.round(tip.y), box.y0, box.y1);

                    low += stroke > 0 && 10 * stroke < 4 * (box.y1 - box.y0) ? 1 : 0;
                }
            }

            const thin = end - 2 - from >= 4 && 10 * low >= 9 * (end - 2 - from);

            // Letters soon after it: a column of ink a quarter of the row tall, which the
            // leaning stroke of an italic capital is and the rest of the branch is not.
            let lettered = false;

            for (let x = end + 1; !lettered && x <= end + 2.5 * glyph && x < box.x1; x++)
            {
                lettered = 4 * measureInk(x, box.y0, box.y1) >= box.y1 - box.y0;
            }

            if (thin && lettered)
            {
                tip.x = glued ? end : tip.x;
                row.box = { x0: end + 1, y0: box.y0, x1: box.x1, y1: box.y1 };
                cut++;

                break;
            }
        }
    }

    return cut === 0 ? [] : [{ severity: "info", code: "rows-cut-at-branches", message: `${cut} row(s) of text that took in their tip's node and branch were cut back to the name`, subject: null }];
}
