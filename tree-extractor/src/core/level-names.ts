/**
 * Names printed level over the tips of a tree drawn upward. The figure is turned so that its
 * root is on the left, and such names then stand on their side at the branch ends, each a
 * column of letter-sized scraps to the text pass. They are found again in a frame turned
 * back, where they read level, and given to the tips they stand over.
 */

import type { Box, ExtractionDocument, Mask, QcIssue, TextLine, Tip } from "./types.ts";
import { createRotatedFrame, mapPointToFrame } from "./geometry.ts";
import { rotateMaskToFrame } from "./slant.ts";
import { detectTextLines } from "./text-lines.ts";

/**
 * A tip with the rows found over it.
 */
type NamedTip = {
    /**
     * The tip.
     */
    tip: Tip;

    /**
     * The rows of its name in the turned frame, first line first.
     */
    rows: Array<TextLine>;
};

/**
 * Pairs the tips of a turned figure with names that were printed level over them. In the
 * frame turned back the tree runs upward, and a tip's name is the row that ends just over
 * the tip and spans it, with any rows stacked close over that one: a name set in two lines
 * (Knoll 2019, six names over six tips, three of them in two lines).
 *
 * Nothing is done unless the figure was turned a quarter and three tips at the least, six
 * in ten of them, have such a row: a tree whose names run along its branches has none.
 *
 * @param document - Extraction document, after labels were assigned; changed in place.
 * @param textInk - Text ink in the document's frame.
 * @param lineArt - Ink known for line, kept out of the rows.
 * @returns A note when names were paired.
 */
export function pairLevelNames(document: ExtractionDocument, textInk: Mask, lineArt: Mask): Array<QcIssue>
{
    const turns = document.image.quarterTurns;

    if ((turns !== 1 && turns !== 3) || document.tips.length < 3)
    {
        return [];
    }

    const zone: Box = { x0: 0, y0: 0, x1: textInk.width, y1: textInk.height };
    const frame = createRotatedFrame(zone, turns === 1 ? Math.PI / 2 : -Math.PI / 2);
    const found = detectTextLines(rotateMaskToFrame(textInk, zone, frame), { lineArtMask: rotateMaskToFrame(lineArt, zone, frame), minY: 0 });
    const glyph = found.glyphHeight;
    const named = new Array<NamedTip>();
    const used = new Set<string>();

    for (const tip of document.tips)
    {
        if (tip.parent === null)
        {
            continue;
        }

        const point = mapPointToFrame(frame, tip.x, tip.y);
        let nearest: TextLine | null = null;

        for (const row of found.lines)
        {
            const over = point.y - row.box.y1;

            if (used.has(row.id) || row.glyphCount < 3 || over < -0.5 * glyph || over > 2 * glyph || point.x < row.box.x0 - glyph || point.x > row.box.x1 + glyph)
            {
                continue;
            }

            if (nearest === null || row.box.y1 > nearest.box.y1)
            {
                nearest = row;
            }
        }

        if (nearest === null)
        {
            continue;
        }

        // The lines stacked over it: each close over the last, and over the same columns.
        const rows = [nearest];
        let climbing = true;

        used.add(nearest.id);

        while (climbing && rows.length < 4)
        {
            const top = rows[0];

            climbing = false;

            for (const row of found.lines)
            {
                const gap = top.box.y0 - row.box.y1;
                const shared = Math.min(top.box.x1, row.box.x1) - Math.max(top.box.x0, row.box.x0);
                const narrower = Math.min(top.box.x1 - top.box.x0, row.box.x1 - row.box.x0);

                if (!used.has(row.id) && !climbing && row.glyphCount >= 2 && gap >= -0.2 * glyph && gap <= 1.2 * glyph && 2 * shared >= narrower)
                {
                    rows.unshift(row);
                    used.add(row.id);
                    climbing = true;
                }
            }
        }

        named.push({ tip, rows });
    }

    let tips = 0;

    for (const tip of document.tips)
    {
        tips += tip.parent === null ? 0 : 1;
    }

    if (named.length < 3 || 10 * named.length < 6 * tips)
    {
        return [];
    }

    let highest = 0;

    for (const line of document.textLines)
    {
        highest = Math.max(highest, Number(line.id.slice(1)) || 0);
    }

    for (const { tip, rows } of named)
    {
        const box: Box = { x0: Infinity, y0: Infinity, x1: 0, y1: 0 };
        const lines = new Array<Box>();
        let glyphs = 0;

        for (const row of rows)
        {
            box.x0 = Math.min(box.x0, row.box.x0);
            box.y0 = Math.min(box.y0, row.box.y0);
            box.x1 = Math.max(box.x1, row.box.x1);
            box.y1 = Math.max(box.y1, row.box.y1);
            glyphs += row.glyphCount;
            lines.push(row.box);
        }

        // The row the tip had, a scrap of the name on its side, is free again.
        for (const line of document.textLines)
        {
            if (line.id === tip.textLine)
            {
                line.role = "unassigned";
            }
        }

        highest++;

        const line: TextLine = { id: `l${highest}`, box, glyphCount: glyphs, role: "tip", ocr: null, frame };

        if (lines.length > 1)
        {
            line.lines = lines;
        }

        document.textLines.push(line);
        tip.textLine = line.id;
    }

    return [{ severity: "info", code: "level-names-paired", message: `${named.length} tip(s) were given names printed level over them, read in a frame turned back`, subject: null }];
}
