/**
 * Segments where they meet lettering: joined under the letters that broke them, and
 * clipped where they ran into a row of text.
 */

import type { Box, Mask } from "../types.ts";
import { hasLineAcross, fitToInkRows, measureMaskShare, compareLeftEdges } from "./line-pieces.ts";

/**
 * Joins the pieces of one run that were parted where a letter touches the line: a digit of a
 * value printed on a stem stands on it, the run is as tall there as the digit and the line
 * together, and the stem comes out as scraps between the digits (Sen 2025). Two pieces no
 * more than a glyph apart are one when the line art runs unbroken under the gap, no thicker
 * than a line.
 *
 * @param pieces - Pieces of one run, in order.
 * @param run - Box of the run the pieces were cut from.
 * @param lineArt - Line ink, without glyphs.
 * @param ink - All dark ink, lettering included.
 * @param reach - Greatest gap to join across: a digit's width, seven tenths of a glyph's height.
 * @param limit - Greatest thickness of a line.
 * @returns The pieces, those joined given as one.
 */
export function joinUnderLetters(pieces: Array<Box>, run: Box, lineArt: Mask, ink: Mask, reach: number, limit: number): Array<Box>
{
    // Whether a letter stands in a column of the run: ink that is not line art, and no
    // taller than a letter. A rule of the time scale drawn faint or in dots is such ink too,
    // and runs on far above and below the run (Gonzalez Riga 2018).
    function hasLetterAt(x: number): boolean
    {
        for (let y = run.y0; y < run.y1; y++)
        {
            if (ink.data[y * ink.width + x] !== 1 || lineArt.data[y * ink.width + x] === 1)
            {
                continue;
            }

            let top = y;
            let bottom = y;

            while (top > 0 && y - top <= 3 * reach && ink.data[(top - 1) * ink.width + x] === 1)
            {
                top--;
            }

            while (bottom < ink.height - 1 && bottom - y <= 3 * reach && ink.data[(bottom + 1) * ink.width + x] === 1)
            {
                bottom++;
            }

            if (bottom - top <= 3 * reach)
            {
                return true;
            }
        }

        return false;
    }

    // Whether the line runs on under lettering from one column to another: the line art has
    // unbroken rows over the whole stretch no thicker than a line, nothing of the tree crosses
    // in the gap (a vertical or a tick there is the tree's own, Perez-Pueyo 2019), and
    // lettering, ink that is not line art, stands in half the gap's columns.
    function runsUnder(x0: number, x1: number, gapFrom: number, gapTo: number): boolean
    {
        const whole = fitToInkRows(lineArt, { x0, y0: run.y0, x1, y1: run.y1 });

        if (whole === null || whole.y1 - whole.y0 > limit)
        {
            return false;
        }

        let lettered = 0;

        for (let x = gapFrom; x < gapTo; x++)
        {
            let top = whole.y0;
            let bottom = whole.y1;

            while (top > 0 && whole.y0 - top <= limit && lineArt.data[(top - 1) * lineArt.width + x] === 1)
            {
                top--;
            }

            while (bottom < lineArt.height && bottom - whole.y1 <= limit && lineArt.data[bottom * lineArt.width + x] === 1)
            {
                bottom++;
            }

            if (bottom - top > limit)
            {
                return false;
            }

            lettered += hasLetterAt(x) ? 1 : 0;
        }

        return 2 * lettered >= gapTo - gapFrom;
    }

    // Whether two pieces that touch are one line: the line art has unbroken rows over both,
    // no thicker than a line, and nothing of the tree stands at the seam. Pieces are parted
    // where a vertical meets the branch, and those stay apart.
    function isThinOver(x0: number, x1: number, seam: number): boolean
    {
        const whole = fitToInkRows(lineArt, { x0, y0: run.y0, x1, y1: run.y1 });

        if (whole === null || whole.y1 - whole.y0 > limit)
        {
            return false;
        }

        for (let x = Math.max(0, seam - 2); x < Math.min(lineArt.width, seam + 2); x++)
        {
            let top = whole.y0;
            let bottom = whole.y1;

            while (top > 0 && whole.y0 - top <= limit && lineArt.data[(top - 1) * lineArt.width + x] === 1)
            {
                top--;
            }

            while (bottom < lineArt.height && bottom - whole.y1 <= limit && lineArt.data[bottom * lineArt.width + x] === 1)
            {
                bottom++;
            }

            if (bottom - top > limit)
            {
                return false;
            }
        }

        // And a letter stands at the seam, within half a digit's width: a bar parted where
        // a rule of the time scale crosses it has none there (Gonzalez Riga 2018).
        let lettered = 0;

        for (let x = Math.max(run.x0, seam - Math.round(reach / 2)); x < Math.min(run.x1, seam + Math.round(reach / 2)); x++)
        {
            lettered += hasLetterAt(x) ? 1 : 0;
        }

        return lettered >= 2;
    }

    // How many columns of the run hold lettering: ink that is not line art.
    let letteredColumns = 0;

    for (let x = run.x0; x < run.x1; x++)
    {
        letteredColumns += hasLetterAt(x) ? 1 : 0;
    }

    const joined = new Array<Box>();

    // Nothing is joined in a run that no letter touches: its pieces were parted by the
    // tree's own shapes, a bar or a dot, and are told apart for good reason.
    if (2 * letteredColumns < reach)
    {
        return pieces;
    }

    // The run is no taller than a letter standing on a line: the rule of a stage chart with
    // its dividers is a run as tall as the chart (Perez-Pueyo 2019).
    if (run.y1 - run.y0 > 3 * reach)
    {
        return pieces;
    }

    for (const piece of [...pieces].sort(compareLeftEdges))
    {
        const last = joined.length > 0 ? joined[joined.length - 1] : null;
        const gap = last === null ? -1 : piece.x0 - last.x1;

        if (last !== null && gap >= 0 && gap <= reach && (gap === 0 ? isThinOver(last.x0, piece.x1, piece.x0) : runsUnder(last.x0, piece.x1, last.x1, piece.x0)))
        {
            last.x1 = piece.x1;
            last.y0 = Math.min(last.y0, piece.y0);
            last.y1 = Math.max(last.y1, piece.y1);
            continue;
        }

        joined.push({ x0: piece.x0, y0: piece.y0, x1: piece.x1, y1: piece.y1 });
    }

    // A letter may stand on the very end of the line, where it turns into its vertical: the
    // first or the last piece then starts a digit's width inside the run.
    if (joined.length > 0)
    {
        const first = joined[0];
        const last = joined[joined.length - 1];

        if (first.x0 > run.x0 && first.x0 - run.x0 <= reach && runsUnder(run.x0, first.x1, run.x0, first.x0))
        {
            first.x0 = run.x0;
        }

        if (last.x1 < run.x1 && run.x1 - last.x1 <= reach && runsUnder(last.x0, run.x1, last.x1, run.x1))
        {
            last.x1 = run.x1;
        }
    }

    return joined;
}

/**
 * Removes from a horizontal piece every stretch that lies under a text row, keeping the parts
 * outside. A label that touches its branch continues the branch's ink; this is where it stops.
 *
 * @param box - Horizontal piece.
 * @param textRows - Boxes of text rows.
 * @param minRun - Shortest part worth keeping.
 * @param lineArt - Line ink, without glyphs.
 * @param reachRows - For each text row, the box of its letters widened by a glyph; a piece
 *   in the row's margin that starts or ends beyond it reaches the row from outside.
 * @param knownLines - Ink known for line by its color, which a row does not clip; or null.
 * @param uprights - Boxes of the uprights found, to tell a branch that leaves a node's line.
 * @param margin - How far each row was widened past its letters, in pixels; 0 for not at all.
 * @returns Parts of the piece outside every text row.
 */
export function clipToTextRows(box: Box, textRows: Array<Box>, minRun: number, lineArt: Mask, reachRows: Array<Box> | null, knownLines: Mask | null, uprights: Array<Box> = [], margin = 0, ink: Mask | null = null): Array<Box>
{
    const height = box.y1 - box.y0;
    const blocked = new Array<Box>();
    // Whether the piece begins on an upright, a branch that leaves a node's line, and where
    // that upright ends: a disc on the node makes it broad.
    let leaves = false;
    let lineEnd = box.x0;

    for (const upright of uprights)
    {
        // A disc on the node stands between the line and the piece: half a glyph of it.
        if (upright.x0 <= box.x0 + 2 && upright.x1 >= box.x0 - 2 - margin / 2 && upright.y0 <= box.y0 + 2 && upright.y1 >= box.y1 - 2)
        {
            leaves = true;
            lineEnd = Math.max(lineEnd, upright.x1);
        }
    }

    // Whether the piece runs from one upright to another, each taller than any letter, a
    // glyph and a half, and each a line of the piece's own thickness: the stem of a node,
    // whatever lettering it lies among. A disc on a node is far broader than the line that
    // leaves it (Sen 2025), and a hairline is not told from a letter's stroke by this.
    const thick = box.y1 - box.y0;
    let from = -1;
    let to = -1;

    for (const upright of uprights)
    {
        const broad = upright.x1 - upright.x0;
        const line = 2 * (upright.y1 - upright.y0) >= 3 * margin && upright.y0 <= box.y0 + 2 && upright.y1 >= box.y1 - 2 && 2 * broad >= thick && 2 * broad <= 3 * thick;

        if (line && upright.x0 <= box.x0 + 2 && upright.x1 >= box.x0 - 2)
        {
            from = Math.max(from, upright.x1);
        }

        if (line && upright.x0 <= box.x1 + 2 && upright.x1 >= box.x1 && upright.x0 > box.x0)
        {
            to = to < 0 ? upright.x0 : Math.min(to, upright.x0);
        }
    }

    // The stem of a pair of tips whose own upright and branch went with the lettering of a
    // name, in a row that began at the support value before the stem (Cau 2018, one pair of tips,
    // on lines 8 pixels thick). A glyph of it at the least stands clear between the two
    // uprights, and no more than two: a long line between two nodes may have a clade's name
    // set in it, where it is cut.
    // Only on lines a third as thick as the type is tall, which is where a branch is taken
    // for a letter: on thinner ones the kept piece cost a name (Poropat 2023, Tortosa 2014).
    if (margin > 0 && 3 * thick >= margin && from >= 0 && to - from >= margin && to - from <= 2 * margin)
    {
        return [box];
    }

    for (let index = 0; index < textRows.length; index++)
    {
        const row = textRows[index];
        const reach = reachRows === null ? row : reachRows[index];
        const overlap = Math.min(row.y1, box.y1) - Math.max(row.y0, box.y0);

        // A stretch known for line by its color is no part of the row's lettering: the row
        // is a number printed on the branch (Cau 2018, an age on the step at every node).
        if (knownLines !== null && overlap > 0 && row.x1 > box.x0 && row.x0 < box.x1 && measureMaskShare(knownLines, { x0: Math.max(box.x0, row.x0), y0: box.y0, x1: Math.min(box.x1, row.x1), y1: box.y1 }) >= 0.6)
        {
            continue;
        }

        // A line that runs on unbroken along the edge of the row, and past it on both sides,
        // is a branch with a name printed just above or below it, not a label continuing its
        // branch's ink, and is left whole (Fonseca 2024's "Marginocephalia" sits on its own
        // stem). A name set in the line, level with it, is where the branch stops (the same
        // figure's "Cerapoda", before its connector).
        // The rows come widened by two pixels above and below; a line whose middle lies in
        // that margin runs along the edge of the text, under or over it, not through it.
        const middle = (box.y0 + box.y1) / 2;
        // The edge is that of the row's letters: a rough row that took in the label's range
        // bar and its stub stands taller than its text, and the branch of the tip above
        // would run through it (Rauhut 2019's Suchomimus, over Baryonyx).
        // Or along the edge of the lettering it passes: a rough row that took a clade's
        // name under the branch together with the tip's name after the branch's end is as
        // tall as the two, and the branch runs through it, over the first and level with
        // the second (Fonseca 2024, the name of the pterosaur line under its branch).
        const alongEdge = middle > reach.y1 - 2 || middle < reach.y0 + 2 || (ink !== null && margin > 0 && isBesideLettering(ink, box, row, margin));

        // Or it reaches the row from outside its letters, starting a glyph before the first or
        // ending a glyph after the last: the branch above a label that stands a pixel or two
        // under it (Alarcon-Munoz 2023's Rhinorex). A stroke lying within the letters' width
        // is part of the text, an underline or a serif.
        // A pixel or two of grace: a piece is cut where it leaves the vertical it starts at.
        const fromOutside = box.x0 <= reach.x0 + 2 || box.x1 >= reach.x1 - 2;

        // A row is widened by a glyph past its letters, and that margin clips no branch
        // that begins in it on a node's line: a clade's name set left of a node ends at the
        // node's line, and where the type is large its margin covered the whole of a short
        // tip's branch on the other side (Sen 2025, two sisters on branches a letter and a
        // half long, letters 39 pixels tall).
        // The branch is a glyph long at the least and twice as long as tall: a dot on the
        // node's line or the stub of a mark is a piece that begins there too (Fonseca 2024).
        // Its height is that of its own rows of ink: cut from a run that holds a disc, the
        // piece has the disc's height for its box (Sen 2025, a branch 7 thick in a box of 31).
        const own = leaves && margin > 0 ? fitToInkRows(lineArt, box) : null;
        const tall = own === null ? height : own.y1 - own.y0;
        const branch = leaves && margin > 0 && box.x1 - box.x0 >= margin && box.x1 - box.x0 >= 2 * tall;

        if (branch && lineEnd >= row.x1 - margin - 2)
        {
            continue;
        }

        if (overlap >= 0.5 * height && row.x1 > box.x0 && row.x0 < box.x1 && !(alongEdge && (fromOutside || hasLineAcross(lineArt, box, row, minRun))))
        {
            blocked.push(row);
        }
    }

    if (blocked.length === 0)
    {
        return [box];
    }

    blocked.sort(compareLeftEdges);
    const parts = new Array<Box>();
    let cursor = box.x0;

    for (const row of blocked)
    {
        const start = Math.max(box.x0, row.x0);

        if (start - cursor >= minRun)
        {
            parts.push({ x0: cursor, y0: box.y0, x1: start, y1: box.y1 });
        }

        cursor = Math.max(cursor, Math.min(box.x1, row.x1));
    }

    if (box.x1 - cursor >= minRun)
    {
        parts.push({ x0: cursor, y0: box.y0, x1: box.x1, y1: box.y1 });
    }

    return parts;
}

/**
 * Whether all the lettering a line passes within a row lies on one side of it, with a clear
 * strip between: the line then runs over or under that lettering, not through it.
 *
 * @param ink - Every mark of ink, lettering with the lines.
 * @param box - The line.
 * @param row - The row of text it enters.
 * @param glyph - Letter height.
 * @returns True when the lettering is all above or all below, and there is enough of it.
 */
function isBesideLettering(ink: Mask, box: Box, row: Box, glyph: number): boolean
{
    const x0 = Math.max(box.x0, row.x0);
    const x1 = Math.min(box.x1, row.x1);
    let above = 0;
    let below = 0;

    // Two glyphs of the row at the least: less is the start of a name set in the line.
    // And a row of two lines' height: in a row of one, a line level with the letters'
    // edge is at the row's own edge, which is looked at before this.
    if (x1 - x0 < 2 * glyph || row.y1 - row.y0 < 1.8 * glyph)
    {
        return false;
    }

    for (let x = x0; x < x1; x++)
    {
        for (let y = Math.max(0, row.y0); y < box.y0 - 1; y++)
        {
            above += ink.data[y * ink.width + x];
        }

        for (let y = box.y1 + 1; y < Math.min(ink.height, row.y1); y++)
        {
            below += ink.data[y * ink.width + x];
        }
    }

    // Lettering, and not a speck: half a letter's square of ink at the least (Ramirez-Velasco
    // 2021, range bars as thick as the type with a few pixels of a name's edge beside them).
    return (above === 0 || below === 0) && above + below >= 0.5 * glyph * glyph;
}
