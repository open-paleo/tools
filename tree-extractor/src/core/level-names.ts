/**
 * Names printed level over the tips of a tree drawn upward. The figure is turned so that its
 * root is on the left, and such names then stand on their side at the branch ends, each a
 * column of letter-sized scraps to the text pass. They are found again in a frame turned
 * back, where they read level, and given to the tips they stand over.
 */

import type { Box, ExtractionDocument, GrayImage, Mask, QcIssue, TextLine, Tip } from "./types.ts";
import { createRotatedFrame, mapPointToFrame } from "./geometry.ts";
import { cropAndScale, findConnectedComponents } from "./raster.ts";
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

/**
 * A column of stacked letters.
 */
type LetterColumn = {
    /**
     * The letters' boxes, top to bottom.
     */
    letters: Array<Box>;

    /**
     * Middle of the column.
     */
    x: number;
};

/**
 * Orders boxes left to right by their middles.
 *
 * @param first - A box.
 * @param second - Another.
 * @returns Negative, zero or positive.
 */
function compareBoxMiddles(first: Box, second: Box): number
{
    return first.x0 + first.x1 - second.x0 - second.x1;
}

/**
 * Orders boxes top to bottom.
 *
 * @param first - A box.
 * @param second - Another.
 * @returns Negative, zero or positive.
 */
function compareBoxTops(first: Box, second: Box): number
{
    return first.y0 - second.y0;
}

/**
 * Pairs the tips of a turned figure with names written over them in stacked letters: each
 * letter upright, one under another, the last just over the tip (Norman 2020, five clade
 * names over five tips). In the frame turned back a name is a column of letter-sized pieces
 * on one middle line, no more than a glyph and a half apart; the dot of an i goes with its
 * stem.
 *
 * Nothing is done unless the figure was turned a quarter and three tips at the least, six
 * in ten of them, have such a column of four letters or more.
 *
 * @param document - Extraction document, after labels were assigned; changed in place.
 * @param textInk - Text ink in the document's frame.
 * @param lineArt - Ink known for line, kept out of the letters.
 * @returns A note when names were paired.
 */
export function pairStackedNames(document: ExtractionDocument, textInk: Mask, lineArt: Mask): Array<QcIssue>
{
    const turns = document.image.quarterTurns;

    if ((turns !== 1 && turns !== 3) || document.tips.length < 3)
    {
        return [];
    }

    const zone: Box = { x0: 0, y0: 0, x1: textInk.width, y1: textInk.height };
    const frame = createRotatedFrame(zone, turns === 1 ? Math.PI / 2 : -Math.PI / 2);
    const ink = rotateMaskToFrame(textInk, zone, frame);
    const lines = rotateMaskToFrame(lineArt, zone, frame);
    const glyph = document.glyphHeight;
    const pieces = new Array<Box>();

    for (const component of findConnectedComponents(ink).components)
    {
        const { box } = component;
        let lined = 0;

        for (let y = box.y0; y < box.y1; y++)
        {
            for (let x = box.x0; x < box.x1; x++)
            {
                lined += ink.data[y * ink.width + x] === 1 ? lines.data[y * ink.width + x] : 0;
            }
        }

        if (box.x1 - box.x0 <= 2 * glyph && box.y1 - box.y0 <= 2.5 * glyph && 2 * lined < component.area)
        {
            pieces.push(box);
        }
    }

    pieces.sort(compareBoxMiddles);

    // Pieces on one middle line, then cut where two stand more than a glyph and a half
    // apart down the column.
    const columns = new Array<LetterColumn>();
    let start = 0;

    for (let index = 1; index <= pieces.length; index++)
    {
        if (index < pieces.length && pieces[index].x0 + pieces[index].x1 - pieces[index - 1].x0 - pieces[index - 1].x1 <= 1.2 * glyph)
        {
            continue;
        }

        const lined = pieces.slice(start, index).sort(compareBoxTops);
        let letters = new Array<Box>();

        for (let at = 0; at <= lined.length; at++)
        {
            const previous = letters.length === 0 ? null : letters[letters.length - 1];

            if (at < lined.length && previous !== null && lined[at].y0 - previous.y1 <= Math.max(2, 0.3 * glyph))
            {
                // The dot of an i, or two pieces of one letter.
                letters[letters.length - 1] = { x0: Math.min(previous.x0, lined[at].x0), y0: previous.y0, x1: Math.max(previous.x1, lined[at].x1), y1: Math.max(previous.y1, lined[at].y1) };
                continue;
            }

            if (at < lined.length && (previous === null || lined[at].y0 - previous.y1 <= 1.5 * glyph))
            {
                letters.push(lined[at]);
                continue;
            }

            if (letters.length >= 4)
            {
                let sum = 0;

                for (const letter of letters)
                {
                    sum += (letter.x0 + letter.x1) / 2;
                }

                columns.push({ letters, x: sum / letters.length });
            }

            letters = at < lined.length ? [lined[at]] : [];
        }

        start = index;
    }

    const named = new Array<[Tip, LetterColumn]>();
    const used = new Set<LetterColumn>();
    let tips = 0;

    for (const tip of document.tips)
    {
        if (tip.parent === null)
        {
            continue;
        }

        tips++;

        const point = mapPointToFrame(frame, tip.x, tip.y);
        let nearest: LetterColumn | null = null;

        for (const column of columns)
        {
            const foot = column.letters[column.letters.length - 1].y1;
            const over = point.y - foot;

            if (!used.has(column) && over >= -0.5 * glyph && over <= 3 * glyph && Math.abs(point.x - column.x) <= 1.5 * glyph && (nearest === null || foot > nearest.letters[nearest.letters.length - 1].y1))
            {
                nearest = column;
            }
        }

        if (nearest !== null)
        {
            used.add(nearest);
            named.push([tip, nearest]);
        }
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

    for (const [tip, column] of named)
    {
        const box: Box = { x0: Infinity, y0: Infinity, x1: 0, y1: 0 };

        for (const letter of column.letters)
        {
            box.x0 = Math.min(box.x0, letter.x0);
            box.y0 = Math.min(box.y0, letter.y0);
            box.x1 = Math.max(box.x1, letter.x1);
            box.y1 = Math.max(box.y1, letter.y1);
        }

        for (const line of document.textLines)
        {
            if (line.id === tip.textLine)
            {
                line.role = "unassigned";
            }
        }

        highest++;
        document.textLines.push({ id: `l${highest}`, box, glyphCount: column.letters.length, role: "tip", ocr: null, frame, stack: column.letters });
        tip.textLine = `l${highest}`;
    }

    return [{ severity: "info", code: "stacked-names-paired", message: `${named.length} tip(s) were given names written over them in stacked letters`, subject: null }];
}

/**
 * Sets the letters of a stacked name side by side, as one line for the reader. Each letter
 * is cropped and enlarged; the letters stand on one baseline, a letter whose ink lies in
 * its upper half being a descender (p, g, y) and hung from the top of the small letters.
 *
 * @param source - Image in the row's frame.
 * @param letters - The letters' boxes, first letter first.
 * @param scale - Enlargement.
 * @returns The line.
 */
export function composeStackedName(source: GrayImage, letters: Array<Box>, scale: number): GrayImage
{
    const crops = new Array<GrayImage>();
    const heights = new Array<number>();

    for (const letter of letters)
    {
        const crop = cropAndScale(source, letter, 0, scale);

        crops.push(crop);
        heights.push(crop.height);
    }

    heights.sort(compareNumbers);

    // The small letters' height: the commonest, taken as the lower quartile.
    const small = heights[Math.floor(heights.length / 4)];
    const tallest = heights[heights.length - 1];
    const gap = Math.max(2, Math.round(0.18 * small));
    const margin = Math.round(0.6 * small);
    const baseline = margin + tallest;
    let width = margin;

    for (const crop of crops)
    {
        width += crop.width + gap;
    }

    width += margin;

    const height = baseline + tallest + margin;
    const data = new Uint8ClampedArray(width * height).fill(255);
    let left = margin;

    for (const crop of crops)
    {
        // Where the letter's ink lies: its middle row by weight of darkness.
        let weight = 0;
        let moment = 0;

        for (let y = 0; y < crop.height; y++)
        {
            for (let x = 0; x < crop.width; x++)
            {
                const dark = 255 - crop.data[y * crop.width + x];

                weight += dark;
                moment += dark * y;
            }
        }

        const descends = crop.height > 1.25 * small && weight > 0 && moment / weight < 0.42 * crop.height;
        const top = descends ? baseline - small : baseline - crop.height;

        for (let y = 0; y < crop.height; y++)
        {
            for (let x = 0; x < crop.width; x++)
            {
                data[(top + y) * width + left + x] = crop.data[y * crop.width + x];
            }
        }

        left += crop.width + gap;
    }

    return { width, height, data };
}

/**
 * Orders numbers ascending.
 *
 * @param first - A number.
 * @param second - Another.
 * @returns Negative, zero or positive.
 */
function compareNumbers(first: number, second: number): number
{
    return first - second;
}
