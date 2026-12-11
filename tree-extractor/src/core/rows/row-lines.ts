/**
 * Rows of text parted where a line of the tree runs through them, and trimmed to their
 * letters.
 */

import type { Box, Mask, TextLine } from "../types.ts";

/**
 * Finds the first or last row of a rough text row that holds letters, from a column on.
 *
 * @param box - Box of the rough row.
 * @param from - First column of the letters.
 * @param glyphMask - Glyph pixels of the rough text pass.
 * @param lineInk - Line ink.
 * @param fromTop - Whether to look for the first row; otherwise the last.
 * @returns The row.
 */
function findLetterEdge(box: Box, from: number, glyphMask: Mask, lineInk: Mask, fromTop: boolean): number
{
    for (let step = 0; step < box.y1 - box.y0; step++)
    {
        const y = fromTop ? box.y0 + step : box.y1 - 1 - step;
        let letters = 0;

        for (let x = from; x < box.x1; x++)
        {
            const index = y * glyphMask.width + x;
            letters += glyphMask.data[index] === 1 && lineInk.data[index] === 0 ? 1 : 0;
        }

        if (letters >= 2)
        {
            return y;
        }
    }

    return fromTop ? box.y0 : box.y1 - 1;
}

/**
 * A rough text row, or a part of one.
 */
type RowPart = {
    /**
     * Bounding box.
     */
    box: Box;

    /**
     * Glyphs in it.
     */
    glyphCount: number;
};

/**
 * Cuts a row back to a line of the tree that crosses it near its start. On a ladder of
 * nodes a few pixels apart, the stem from one node to the next, the stub of a tip and the
 * tip's marker stand on one level before the tip's name, and the row takes them all in: the
 * stem is then lettering that no branch may be, its node's line ends on nothing, and the
 * name goes to that end, at the wrong node (Qiu 2025, Compsognathus).
 *
 * The line is line ink from a glyph over the row to a glyph under it, within two glyphs of
 * the row's start, with six glyphs of row left after it.
 *
 * @param box - The row.
 * @param lineInk - Ink known for line.
 * @param glyphHeight - Glyph height in pixels.
 * @returns The row, cut back where such a line crosses it.
 */
export function cutRowAtUpright(box: Box, lineInk: Mask, glyphHeight: number): Box
{
    const top = Math.max(0, box.y0 - glyphHeight);
    const bottom = Math.min(lineInk.height, box.y1 + glyphHeight);
    let cut = -1;

    for (let x = box.x0 + 1; x <= Math.min(lineInk.width - 1, box.x0 + 2 * glyphHeight); x++)
    {
        let inked = 0;

        for (let y = top; y < bottom; y++)
        {
            inked += lineInk.data[y * lineInk.width + x];
        }

        if (inked === bottom - top && box.x1 - x >= 6 * glyphHeight)
        {
            cut = x;
        }
    }

    // And what is cut off holds a stem: a level run of line ink nearly from the row's
    // start to the line. The lines drawn for a pie stand before a name with nothing level
    // between, and cut there the name's tip was lost (Poole 2022, Dakotadon).
    let stemmed = false;

    for (let y = box.y0; y < box.y1 && cut >= 0 && !stemmed; y++)
    {
        let inked = 0;

        for (let x = box.x0; x < cut; x++)
        {
            inked += lineInk.data[y * lineInk.width + x];
        }

        stemmed = cut - box.x0 >= 4 && 5 * inked >= 4 * (cut - box.x0);
    }

    // And the stem leaves the end of a line: just before the row's start a line of the
    // tree comes down to the row, or up to it, and stops there, the corner where one node
    // hands on to the next. A line that runs on past the row both ways has the row's
    // first piece as a branch of its own, short as it is, and what follows is that
    // branch's tip (Boyd 2015, Notohypsilophodon on a stub of eight pixels; Wang 2024,
    // where no line stands at the row's start at all).
    let over = 0;
    let under = 0;

    for (let offset = 1; offset <= glyphHeight && cut >= 0; offset++)
    {
        let above = 0;
        let below = 0;

        for (let x = Math.max(0, box.x0 - 6); x <= box.x0; x++)
        {
            above = Math.max(above, box.y0 - offset >= 0 ? lineInk.data[(box.y0 - offset) * lineInk.width + x] : 0);
            below = Math.max(below, box.y1 - 1 + offset < lineInk.height ? lineInk.data[(box.y1 - 1 + offset) * lineInk.width + x] : 0);
        }

        over += above;
        under += below;
    }

    const cornered = (5 * over >= 4 * glyphHeight && 5 * under <= glyphHeight) || (5 * under >= 4 * glyphHeight && 5 * over <= glyphHeight);

    return cut < 0 || !stemmed || !cornered ? box : { x0: cut + 2, y0: box.y0, x1: box.x1, y1: box.y1 };
}

/**
 * Parts the rough rows that a line runs through the middle of: a number, a branch's stub and
 * the label after it, all on one level and close together, come out of the rough pass as one
 * row, and the stub between them is then lettering that no branch may pass (Cau 2018, the
 * age of a node, the stub of its upper tip and the tip's name). A stretch of a row at least
 * a glyph long that holds line ink and no letter parts it.
 *
 * @param rows - Rough rows.
 * @param glyphMask - Glyph pixels of the rough pass.
 * @param lineInk - Ink known for line.
 * @param glyphHeight - Glyph height in pixels.
 * @param onlyLeading - Whether to part a row only after a short piece at its start: a
 *   support value or the short riser of a fork, then the tip's stub, then its name, where
 *   the riser is the size of a letter and the row begins with it (Averianov 2018). The
 *   stub must then be a glyph and a half long and line all the way.
 * @returns The rows, those parted given as their parts.
 */
export function splitRowsAtLines(rows: Array<TextLine>, glyphMask: Mask, lineInk: Mask, glyphHeight: number, onlyLeading = false): Array<RowPart>
{
    const parts = new Array<RowPart>();

    for (const row of rows)
    {
        const { box } = row;
        const cuts = new Array<number>();
        let lineStart = -1;
        let lined = 0;
        let seenLetters = false;
        let lettered = 0;
        let letteredBefore = 0;
        let crossed = false;

        for (let x = box.x0; x < box.x1; x++)
        {
            let letters = 0;
            let line = 0;

            for (let y = box.y0; y < box.y1; y++)
            {
                const index = y * glyphMask.width + x;
                line += lineInk.data[index];
                letters += glyphMask.data[index] === 1 && lineInk.data[index] === 0 ? 1 : 0;
            }

            if (letters < 3)
            {
                const above = box.y0 - 3;
                const below = box.y1 + 2;
                const atEdge = (above >= 0 && lineInk.data[above * glyphMask.width + x] === 1 && lineInk.data[box.y0 * glyphMask.width + x] === 1) || (below < glyphMask.height && lineInk.data[below * glyphMask.width + x] === 1 && lineInk.data[(box.y1 - 1) * glyphMask.width + x] === 1);
                crossed = (lineStart < 0 ? false : crossed) || (atEdge && 2 * line >= box.y1 - box.y0);
                letteredBefore = lineStart < 0 ? lettered : letteredBefore;
                lineStart = lineStart < 0 ? x : lineStart;
                lined += line > 0 ? 1 : 0;
                continue;
            }

            // A stretch without letters between two with them, mostly under a line; with two
            // glyphs of row before it and after it, since a single letter cut off by a mark
            // is still part of its word.
            const before = lineStart - (cuts.length === 0 ? box.x0 : cuts[cuts.length - 1]);

            const stretch = x - lineStart;
            const parted = !onlyLeading && stretch >= glyphHeight && lined >= 0.75 * stretch && before >= 2 * glyphHeight;
            // The piece at the start is strokes, a digit and a riser, and not a solid block:
            // a range bar before its branch and its name is a block (Wang 2025).
            const sparse = 10 * letteredBefore <= 4 * Math.max(1, before) * (box.y1 - box.y0);
            // And it ends in a riser: a stroke that climbs or falls to the stub's height
            // over the glyph before the stub. A node's age or a bar's end before a branch is
            // level, and the row there is left whole (two synthetic strict cases).
            const riserFrom = Math.max(box.x0, lineStart - glyphHeight);
            const rises = lineStart - riserFrom >= 6 && climbsAcross(glyphMask, { x0: riserFrom, y0: box.y0, x1: lineStart, y1: box.y1 }, 0.25);
            const led = cuts.length === 0 && before < 2.5 * glyphHeight && stretch >= 1.5 * glyphHeight && lined >= 0.9 * stretch && sparse && rises;

            // A row that begins with a value and goes on, past a node's upright and the tip's
            // stub, to the tip's name: a support value printed left of a short node, level
            // with its lower tip (Poole 2022, seven tips lost so; Moore 2020, Cau 2018). The
            // upright stands in the stretch without letters and runs on past the row, to the
            // sister tip: the end of a bar the name is printed on does not (Wang 2025), nor a
            // stroke between two words (Delcourt 2020). The piece before it is half a letter
            // wide at least, from the last upright before it: the risers of a staircase a few
            // pixels apart leave less (Zheng 2018, Fonseca 2024).
            // The value is measured from the last upright before it, where the row took in
            // more: the end of the parent node's own value and that node's line, on a ladder
            // of short nodes each with its value to the left (Cau 2018, nine such rows, each
            // left whole because its first piece held an upright; ten splits came back with
            // them). Between the risers of a staircase a few pixels apart the piece is under
            // half a glyph, and the row is left as before.
            let valueStart = box.x0;

            for (let column = box.x0; lineStart >= 0 && column < lineStart; column++)
            {
                let line = 0;

                for (let y = box.y0; y < box.y1; y++)
                {
                    line += lineInk.data[y * glyphMask.width + column];
                }

                valueStart = 2 * line >= box.y1 - box.y0 ? column + 1 : valueStart;
            }

            const value = lineStart - valueStart;
            const fenced = crossed && stretch >= glyphHeight && cuts.length === 0 && value >= 0.5 * glyphHeight && value < 2.5 * glyphHeight && sparse && lined >= 0.4 * stretch;

            if (lineStart >= 0 && seenLetters && (parted || led || fenced) && box.x1 - x >= 2 * glyphHeight)
            {
                cuts.push(lineStart, x);
            }

            seenLetters = true;
            lettered += letters;
            lineStart = -1;
            lined = 0;
        }

        if (cuts.length === 0)
        {
            parts.push({ box, glyphCount: row.glyphCount });
            continue;
        }

        let start = box.x0;

        for (let index = 0; index <= cuts.length; index += 2)
        {
            const end = index < cuts.length ? cuts[index] : box.x1;
            parts.push({ box: { x0: start, y0: box.y0, x1: end, y1: box.y1 }, glyphCount: Math.max(1, Math.round(row.glyphCount * (end - start) / (box.x1 - box.x0))) });
            start = index + 1 < cuts.length ? cuts[index + 1] : box.x1;
        }
    }

    return parts;
}

/**
 * Moves the start of a rough text row's box up to its first letter, past whatever line art
 * the rough pass took for part of the label: the glyph pixels there that proved to be line
 * ink. Only the start moves, and with it the top and bottom, and only by a modest share of the row: bold letters hold long
 * strokes that pass for line ink too, and a row cut down to what is left of them no longer
 * covers its label (Poropat 2014).
 *
 * @param box - Box of the rough row.
 * @param glyphMask - Glyph pixels of the rough text pass.
 * @param lineInk - Line ink, which holds whatever of those pixels proved to be line art.
 * @returns The box, starting at its first letter.
 */
export function shrinkToLetters(box: Box, glyphMask: Mask, lineInk: Mask): Box
{
    const farthest = box.x0 + Math.round(0.35 * (box.x1 - box.x0));

    for (let x = box.x0; x < farthest; x++)
    {
        let letters = 0;

        for (let y = box.y0; y < box.y1; y++)
        {
            const index = y * glyphMask.width + x;

            if (glyphMask.data[index] === 1 && lineInk.data[index] === 0)
            {
                letters++;
            }
        }

        // A pixel or two is the end of a stroke left over from a line, not a letter.
        if (letters >= 3)
        {
            // Line art before the letters may stand above or below them too, and make the
            // row taller than its text: the rows are those the letters reach.
            const y0 = x === box.x0 ? box.y0 : findLetterEdge(box, x, glyphMask, lineInk, true);
            const y1 = x === box.x0 ? box.y1 : findLetterEdge(box, x, glyphMask, lineInk, false) + 1;

            return { x0: x, y0, x1: box.x1, y1 };
        }
    }

    return box;
}

/**
 * Whether the ink in a box stands at one height in its left quarter and at another, half
 * the box's height away or more, in its right quarter: a slanted stroke and not a level one.
 *
 * @param mask - Ink.
 * @param box - Box of the piece.
 * @param share - Share of the box's height the ink must climb by.
 * @returns Whether the piece climbs.
 */
export function climbsAcross(mask: Mask, box: Box, share = 0.5): boolean
{
    const quarter = Math.max(1, Math.round((box.x1 - box.x0) / 4));

    function measureMeanRow(x0: number, x1: number): number
    {
        let sum = 0;
        let count = 0;

        for (let y = box.y0; y < box.y1; y++)
        {
            for (let x = x0; x < x1; x++)
            {
                if (mask.data[y * mask.width + x] === 1)
                {
                    sum += y;
                    count++;
                }
            }
        }

        return count === 0 ? (box.y0 + box.y1) / 2 : sum / count;
    }

    return Math.abs(measureMeanRow(box.x0, box.x0 + quarter) - measureMeanRow(box.x1 - quarter, box.x1)) >= share * (box.y1 - box.y0);
}
