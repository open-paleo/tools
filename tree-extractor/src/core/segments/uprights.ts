/**
 * The uprights of the tree: those beside bars, those joined across text, and those too
 * broad to be lines.
 */

import type { Box, Mask } from "../types.ts";
import { findConnectedComponents } from "../raster.ts";
import { compareTopEdges } from "./line-pieces.ts";
import { hasInkCorner } from "./merge.ts";

/**
 * The longest upright run of a mask in one column of a box.
 */
type ColumnRun = {
    /**
     * First row of the run, or -1 when the column is empty.
     */
    y0: number;

    /**
     * Row after the run's last.
     */
    y1: number;
};

/**
 * Finds the longest run of a mask in one column of a box.
 *
 * @param mask - The mask.
 * @param box - The box.
 * @param x - The column.
 * @returns The run.
 */
export function findColumnRun(mask: Mask, box: Box, x: number): ColumnRun
{
    const best: ColumnRun = { y0: -1, y1: -1 };
    let start = -1;

    for (let y = box.y0; y <= box.y1; y++)
    {
        const set = y < box.y1 && mask.data[y * mask.width + x] === 1;

        if (set && start < 0)
        {
            start = y;
        }

        if (!set && start >= 0)
        {
            if (y - start > best.y1 - best.y0)
            {
                best.y0 = start;
                best.y1 = y;
            }

            start = -1;
        }
    }

    return best;
}

/**
 * Finds the uprights that stand against solid bars, in a shape of upright runs too broad to
 * be a line: the short node of two tips whose ranges are bars, drawn at the bars' ends and one
 * piece of ink with them (Novas 2012, a node 24 pixels tall whose lower bar begins on it). Columns whose runs begin and end together are one
 * stretch; a stretch at least twice as tall as broad that stands out by its own breadth or more
 * above or below each stretch beside it is an upright. The rounded end of a bar is shorter
 * than the bar and stands out nowhere.
 *
 * @param mask - Upright runs of the line art.
 * @param box - Box of one connected shape of the mask.
 * @param longRun - Length from which a narrow stretch is a node's line.
 * @returns Boxes of the uprights.
 */
export function findUprightsBesideBars(mask: Mask, box: Box, longRun: number): Array<Box>
{
    const found = new Array<Box>();
    let current: Box | null = null;

    for (let x = box.x0; x < box.x1; x++)
    {
        const run = findColumnRun(mask, box, x);

        if (current !== null && run.y0 >= 0 && Math.abs(run.y0 - current.y0) <= 1 && Math.abs(run.y1 - current.y1) <= 1)
        {
            current.x1 = x + 1;
            continue;
        }

        current = run.y0 < 0 ? null : { x0: x, y0: run.y0, x1: x + 1, y1: run.y1 };

        if (current !== null)
        {
            found.push(current);
        }
    }

    // A column or two between two lines, where their ink runs together, is neither.
    const stretches = new Array<Box>();

    for (const stretch of found)
    {
        if (stretch.x1 - stretch.x0 > 2)
        {
            stretches.push(stretch);
        }
    }

    const uprights = new Array<Box>();
    let barred = false;

    // The shape holds a bar, a stretch twice as long as tall: the outline of a drawing set
    // beside a name has stretches that stand out too.
    for (const stretch of stretches)
    {
        barred = barred || stretch.x1 - stretch.x0 >= 2 * (stretch.y1 - stretch.y0);
    }

    for (let index = 0; index < stretches.length; index++)
    {
        const stretch = stretches[index];
        let stands = stretch.y1 - stretch.y0 >= 2 * (stretch.x1 - stretch.x0);
        let beside = 0;
        // Or it stands against the node line before it, which steps into it (Novas 2012, the
        // node of two tips 5 pixels from its parent's line).
        let lined = false;

        for (const other of [stretches[index - 1], stretches[index + 1]])
        {
            if (other === undefined || (Math.abs(other.x1 - stretch.x0) > 2 && Math.abs(other.x0 - stretch.x1) > 2))
            {
                continue;
            }

            // By its own breadth at least: the end of a bar drawn in outline stands out by
            // the outline's thickness (Sanchez-Fenollosa 2026, 3 pixels).
            const least = Math.max(3, stretch.x1 - stretch.x0);
            const over = stretch.y0 <= other.y0 - least;
            const under = stretch.y1 >= other.y1 + least;

            // Out on one side only: the head of an arrow at a bar's end is out on both.
            beside++;
            stands = stands && over !== under;
            lined = lined || (other.x1 <= stretch.x0 && under && other.y1 - other.y0 >= longRun && other.y1 - other.y0 >= 4 * (other.x1 - other.x0));
        }

        if (stands && beside > 0 && (barred || lined))
        {
            uprights.push(stretch);
        }
    }

    return uprights;
}

/**
 * Joins the two pieces of a vertical cut by a text row printed across it: a clade's name set
 * on its own stem takes the line out of the line art for the height of the row, and the piece
 * below, with everything hanging from it, is left without a parent (Prieto-Marquez 2012's
 * AVIALAE, which detached half the tree). The pieces must be collinear, the gap between them
 * must lie within one row that crosses the line, and both ends at the gap must be loose: no
 * horizontal meets them. Two verticals of different nodes that share a column, with a label
 * lying between them, each end at a branch.
 *
 * @param boxes - Vertical boxes, changed in place.
 * @param textRows - Boxes of text rows.
 * @param horizontals - Horizontal boxes.
 * @param ink - All dark ink, lettering included, for the piece of a vertical that went with a
 *   name; null leaves such verticals as they are.
 * @returns How many pairs were joined.
 */
export function joinVerticalsAcrossText(boxes: Array<Box>, textRows: Array<Box>, horizontals: Array<Box>, ink: Mask | null = null): number
{
    // Counts the ink across a vertical piece on one row: the breadth of its line there, or
    // of its box when the ink is not given or the row is bare.
    function measureStroke(box: Box, y: number): number
    {
        let count = 0;

        if (ink !== null && y >= 0 && y < ink.height)
        {
            for (let x = Math.max(0, box.x0); x < Math.min(ink.width, box.x1); x++)
            {
                count += ink.data[y * ink.width + x];
            }
        }

        return count > 0 ? count : box.x1 - box.x0;
    }

    if (textRows.length === 0)
    {
        return 0;
    }

    let carried = 0;

    // A vertical may stop at a name with nothing of itself left beyond it: the short
    // piece between the name and the branch the vertical turns into is no longer than a
    // letter, and went with the lettering (Sen 2025, 40 pixels of backbone between
    // "Pseudosuchia" and the stem above it). Where a branch ends in the vertical's column
    // within a row and a half's height beyond the name, the vertical is carried on to it.
    for (const box of boxes)
    {
        const x = (box.x0 + box.x1) / 2;
        const reach = 2 * (box.x1 - box.x0) + 2;

        for (const row of textRows)
        {
            const tall = row.y1 - row.y0;
            const slack = Math.max(3, Math.round(0.4 * tall));

            // The name lies across the line, a row's height of it on each side: a tip's label
            // begins beside the vertical it hangs from and does not cross it.
            if (row.x0 > x - tall || row.x1 < x + tall)
            {
                continue;
            }

            const above = box.y0 >= row.y1 - slack && box.y0 <= row.y1 + slack && !hasBranchAtEnd(box, box.y0, horizontals);
            const below = box.y1 <= row.y0 + slack && box.y1 >= row.y0 - slack && !hasBranchAtEnd(box, box.y1, horizontals);

            if (!above && !below)
            {
                continue;
            }

            let target: Box | null = null;

            for (const horizontal of horizontals)
            {
                const middle = (horizontal.y0 + horizontal.y1) / 2;
                const beyond = above ? row.y0 - middle : middle - row.y1;
                const endsHere = Math.abs(horizontal.x0 - x) <= reach || Math.abs(horizontal.x1 - x) <= reach;

                if (endsHere && beyond >= 0 && beyond <= 1.5 * tall && (target === null || beyond < (above ? row.y0 - (target.y0 + target.y1) / 2 : (target.y0 + target.y1) / 2 - row.y1)))
                {
                    target = horizontal;
                }
            }

            // No vertical stands there already: one that does is another node's, or the other
            // piece of this one, which is joined as a pair above or not at all.
            let taken = false;

            for (const other of boxes)
            {
                taken = taken || (other !== box && target !== null && Math.abs((other.x0 + other.x1) / 2 - x) <= reach && other.y0 <= target.y1 + reach && other.y1 >= target.y0 - reach);
            }

            // And the piece that went with the lettering is there to see: ink down the
            // vertical's column for four fifths of the way from the name to the branch.
            let inked = 0;
            let span = 0;

            if (target !== null && ink !== null)
            {
                const from = above ? target.y1 : row.y1;
                const to = above ? row.y0 : target.y0;

                for (let y = Math.max(0, from); y < Math.min(ink.height, to); y++)
                {
                    let dark = false;

                    for (let column = Math.max(0, box.x0); column < Math.min(ink.width, box.x1) && !dark; column++)
                    {
                        dark = ink.data[y * ink.width + column] === 1;
                    }

                    span++;
                    inked += dark ? 1 : 0;
                }
            }

            if (target !== null && !taken && inked >= 0.8 * span)
            {
                if (above)
                {
                    box.y0 = target.y0;
                }
                else
                {
                    box.y1 = target.y1;
                }

                carried++;
                break;
            }
        }
    }

    // That goes first: a backbone under several names is mended as a whole only when a
    // branch leaves its topmost piece, and the branch may be the one just reached.
    boxes.sort(compareTopEdges);
    const uppers = new Array<Box>();
    const lowers = new Array<Box>();

    for (let index = 0; index < boxes.length; index++)
    {
        const first = boxes[index];

        for (let other = index + 1; other < boxes.length; other++)
        {
            const second = boxes[other];
            const gap = second.y0 - first.y1;
            const overlap = Math.min(first.x1, second.x1) - Math.max(first.x0, second.x0);
            const narrower = Math.min(first.x1 - first.x0, second.x1 - second.x0);
            // A riser drawn at a slant has a box as broad as it leans, and its line is far
            // thinner: by the box, the shoulder a riser leaves its node on, a line's breadth
            // above the cut, was a branch at the cut (Averianov 2018, a riser behind a
            // clade's name). The line's breadth is what the ink measures at the cut ends. A
            // dot on a node is still told by the boxes, one twice as broad as the other.
            const thinner = overlap >= 0.5 * narrower ? Math.min(narrower, measureStroke(first, first.y1 - 2), measureStroke(second, second.y0 + 1)) : narrower;

            // Two nodes one above the other, each turning a corner toward the gap in a branch
            // that went with the lettering of its tip's name (Cau 2018).
            const apart = ink !== null && hasInkCorner(ink, first, true) && hasInkCorner(ink, second, false);

            if (gap > 0 && overlap >= 0.5 * narrower && !apart && isGapInsideRow(first, second, textRows, ink) && !hasBranchAtEnd(first, first.y1, horizontals, thinner, first.x1 - first.x0 >= 2 * narrower) && !hasBranchAtEnd(second, second.y0, horizontals, thinner, second.x1 - second.x0 >= 2 * narrower))
            {
                uppers.push(first);
                lowers.push(second);
            }
        }
    }

    // A column cut by labels in several places is a rule drawn across the labels, a boundary
    // or a bracket, and not a branch with a name on it; a column cut once is mended. So is one
    // cut several times when branches leave both its topmost and its lowest piece: the stem
    // of a tree's backbone with the names of its clades set on it one below the other (Bajpai
    // 2023, four names on three columns, which left the tree in three pieces).
    const mended = new Array<boolean>(uppers.length);

    for (let index = 0; index < uppers.length; index++)
    {
        let cuts = 0;
        let top = uppers[index];
        let bottom = lowers[index];

        for (let other = 0; other < uppers.length; other++)
        {
            if (Math.min(uppers[index].x1, uppers[other].x1) > Math.max(uppers[index].x0, uppers[other].x0))
            {
                cuts++;
                top = uppers[other].y0 < top.y0 ? uppers[other] : top;
                bottom = lowers[other].y1 > bottom.y1 ? lowers[other] : bottom;
            }
        }

        mended[index] = cuts === 1 || (hasBranchAlong(top, horizontals) && hasBranchAlong(bottom, horizontals));
    }

    let joined = 0;

    // From the lowest cut up, so that a piece joined from below is whole when the piece above
    // takes it in.
    for (let index = uppers.length - 1; index >= 0; index--)
    {
        if (mended[index])
        {
            uppers[index].x0 = Math.min(uppers[index].x0, lowers[index].x0);
            uppers[index].x1 = Math.max(uppers[index].x1, lowers[index].x1);
            uppers[index].y1 = lowers[index].y1;
            boxes.splice(boxes.indexOf(lowers[index]), 1);
            joined++;
        }
    }

    return joined + carried;
}

/**
 * Whether a horizontal meets a vertical anywhere along it.
 *
 * @param vertical - Vertical box.
 * @param horizontals - Horizontal boxes.
 * @returns True when a branch arrives at or leaves from the vertical.
 */
function hasBranchAlong(vertical: Box, horizontals: Array<Box>): boolean
{
    const reach = 2 * (vertical.x1 - vertical.x0) + 2;

    for (const horizontal of horizontals)
    {
        if (horizontal.x0 <= vertical.x1 + reach && horizontal.x1 >= vertical.x0 - reach && horizontal.y1 >= vertical.y0 - reach && horizontal.y0 <= vertical.y1 + reach)
        {
            return true;
        }
    }

    return false;
}

/**
 * Whether a horizontal meets a vertical at one of its ends.
 *
 * @param vertical - Vertical box.
 * @param endY - The end to look at: the box's top or bottom.
 * @param horizontals - Horizontal boxes.
 * @param breadth - The line's breadth, when the box is broader than its line: a dot on the
 *   node makes the box as broad as the dot.
 * @param leavingOnly - Whether only a branch that leaves to the right counts, and not a stem
 *   arriving from the left.
 * @returns True when a branch arrives at or leaves from that end.
 */
function hasBranchAtEnd(vertical: Box, endY: number, horizontals: Array<Box>, breadth = vertical.x1 - vertical.x0, leavingOnly = false): boolean
{
    // No further than a third of the vertical: of a piece barely longer than it is broad, the
    // branch at its other end is not at this one (Pei 2020, the 19 pixels of the root's
    // vertical above the name printed across it).
    const reach = Math.min(2 * breadth + 2, Math.floor((vertical.y1 - vertical.y0) / 3));

    for (const horizontal of horizontals)
    {
        const touchesColumn = horizontal.x0 <= vertical.x1 + reach && horizontal.x1 >= vertical.x0 - reach;
        // A branch that arrives from the left and goes no further is the node's stem. Where
        // it arrives at a dot on a cut end, the vertical went on past the cut: a stem enters
        // between a node's branches, not at the end of them (Sen 2025, a name printed just
        // under the dot its stem runs to). Only at a dot, which makes the piece twice as
        // broad as its line: two nodes one above the other in a column each have a stem
        // too (Muller 2018, Dai 2022).
        const leaves = horizontal.x1 > vertical.x1 + reach;

        if (touchesColumn && (leaves || !leavingOnly) && horizontal.y0 <= endY + reach && horizontal.y1 >= endY - reach)
        {
            return true;
        }
    }

    return false;
}

/**
 * Whether the gap between two collinear vertical boxes lies within one text row that crosses
 * their line.
 *
 * @param first - Upper box.
 * @param second - Lower box.
 * @param textRows - Boxes of text rows.
 * @param ink - All dark ink, for the sliver of line between two names; null leaves a gap under
 *   two names unmended.
 * @returns True when a row accounts for the gap.
 */
function isGapInsideRow(first: Box, second: Box, textRows: Array<Box>, ink: Mask | null = null): boolean
{
    const x = (Math.max(first.x0, second.x0) + Math.min(first.x1, second.x1)) / 2;
    let endsBefore = false;
    let startsAfter = false;

    for (const row of textRows)
    {
        // The line art stops a few pixels short of the letters on each side. Further where
        // the name is set in a cleared strip, up to half the row's height and a little
        // (Prieto-Marquez 2010, a strip cleared 15 pixels above capitals 30 tall, which left
        // sixteen tips at the tree's base in a piece of their own). That only for a name
        // lying well across the line, a row's height of it on each side, since a tip's label
        // that begins at the line has the next node's vertical just above it (Fonseca 2024);
        // and only where both pieces stop clear of the letters, as a strip leaves them: a
        // piece that runs in among the letters is cut by something else (Arbour 2015).
        const tall = row.y1 - row.y0;
        const cleared = row.x0 <= x - tall && row.x1 >= x + tall && first.y1 <= row.y0 && second.y0 >= row.y1;
        const slack = Math.max(3, Math.round((cleared ? 0.55 : 0.4) * tall));
        const level = first.y1 >= row.y0 - slack && second.y0 <= row.y1 + slack;

        if (row.x0 <= x && row.x1 >= x && level)
        {
            return true;
        }

        // A name printed across a thick line can come out as two rows, one on each side of
        // it, where the letters on the line itself went with the line (Pei 2020,
        // "Deinonychosauria" across the root's vertical).
        const near = row.y1 - row.y0;
        endsBefore = endsBefore || (level && row.x1 < x && row.x1 >= x - near);
        startsAfter = startsAfter || (level && row.x0 > x && row.x0 <= x + near);
    }

    if (endsBefore && startsAfter)
    {
        return true;
    }

    // Or two names stand one under the other across the line, a clade's and the next one's,
    // with a sliver of the line between them that is shorter than a letter and went with the
    // lettering (Sen 2025, "Dinosauromorpha" over "Silesauridae"). The rows that cross the
    // line then cover the gap between them, no further apart than one is tall.
    const crossing = new Array<Box>();

    for (const row of textRows)
    {
        const tall = row.y1 - row.y0;

        // Lying across the line, a row's height of it on each side: the labels of two tips
        // one under the other begin beside the vertical between them (Fonseca 2024).
        if (row.x0 <= x - tall && row.x1 >= x + tall && row.y1 > first.y1 - tall && row.y0 < second.y0 + tall)
        {
            crossing.push(row);
        }
    }

    if (ink === null || crossing.length < 2 || crossing.length > 3)
    {
        return false;
    }

    crossing.sort(compareTopEdges);
    const topRow = crossing[0];
    const bottomRow = crossing[crossing.length - 1];
    const broader = Math.max(first.x1 - first.x0, second.x1 - second.x0);
    const narrower = Math.min(first.x1 - first.x0, second.x1 - second.x0);

    // Both pieces are lines of one breadth that go on a row's height past the names: the
    // strokes of letters in a block of text stand in a column too (Wu 2015, a key).
    if (first.y0 > topRow.y0 - (topRow.y1 - topRow.y0) || second.y1 < bottomRow.y1 + (bottomRow.y1 - bottomRow.y0) || broader > 2 * narrower)
    {
        return false;
    }

    let reached = first.y1;

    for (const row of crossing)
    {
        const slack = Math.max(3, Math.round(0.4 * (row.y1 - row.y0)));
        const near = reached === first.y1 ? slack : row.y1 - row.y0;

        if (row.y0 > reached + near)
        {
            return false;
        }

        // And the sliver between two names is there: ink down the column all the way.
        if (reached !== first.y1)
        {
            for (let y = reached; y < row.y0; y++)
            {
                let dark = false;

                for (let column = Math.max(first.x0, second.x0); column < Math.min(first.x1, second.x1) && !dark; column++)
                {
                    dark = ink.data[y * ink.width + column] === 1;
                }

                if (!dark)
                {
                    return false;
                }
            }
        }

        reached = Math.max(reached, row.y1);
    }

    const last = crossing[crossing.length - 1];

    return second.y0 <= reached + Math.max(3, Math.round(0.4 * (last.y1 - last.y0)));
}

/**
 * Tells whether a box lies entirely inside any of a set of boxes.
 *
 * @param box - Box to test.
 * @param containers - Candidate containing boxes.
 * @returns True when some container holds the box.
 */
export function isInsideAny(box: Box, containers: Array<Box>): boolean
{
    for (const container of containers)
    {
        if (box.x0 >= container.x0 && box.x1 <= container.x1 && box.y0 >= container.y0 && box.y1 <= container.y1)
        {
            return true;
        }
    }

    return false;
}

/**
 * Takes out of the horizontal runs those that are only the breadth of a thick vertical: short
 * runs lying wholly on ink that stands several times taller than they are long. Two verticals
 * a few pixels apart close into one broad line, each row of which is a horizontal run, and
 * through them every branch that meets the line joins into one piece (Sanchez-Fenollosa 2025,
 * where the branch to Stegosauridae went into a piece 133 pixels tall and was lost).
 *
 * @param horizontalMask - Pixels in horizontal runs of the least length.
 * @param lineArt - Line ink.
 * @param shortest - The least length of a horizontal run.
 * @returns The mask without those runs, in the pieces they had joined.
 */
export function dropVerticalBreadth(horizontalMask: Mask, lineArt: Mask, shortest: number): Mask
{
    const { width, height } = lineArt;
    const standing = new Uint32Array(width * height);

    // The height of the vertical run of ink through each pixel.
    for (let x = 0; x < width; x++)
    {
        let start = -1;

        for (let y = 0; y <= height; y++)
        {
            const on = y < height && lineArt.data[y * width + x] === 1;

            if (on && start < 0)
            {
                start = y;
            }
            else if (!on && start >= 0)
            {
                for (let row = start; row < y; row++)
                {
                    standing[row * width + x] = y - start;
                }

                start = -1;
            }
        }
    }

    // Only where the breadth has joined branches into a piece no line could be: a broad
    // vertical on its own is left as it is, since the ink across a node drawn as a narrow
    // box is what joins its two sides (Otero 2015).
    const labeling = findConnectedComponents(horizontalMask);
    const joined = new Uint8Array(labeling.components.length + 1);

    for (let index = 0; index < labeling.components.length; index++)
    {
        const { box } = labeling.components[index];
        joined[index + 1] = box.y1 - box.y0 > 4 * shortest && box.x1 - box.x0 >= 3 * shortest ? 1 : 0;
    }

    const data = new Uint8Array(horizontalMask.data);

    for (let y = 0; y < height; y++)
    {
        let start = -1;

        for (let x = 0; x <= width; x++)
        {
            const on = x < width && horizontalMask.data[y * width + x] === 1;

            if (on && start < 0)
            {
                start = x;
            }
            else if (!on && start >= 0)
            {
                const length = x - start;
                let tall = 0;

                for (let column = start; column < x && length < 3 * shortest; column++)
                {
                    tall += standing[y * width + column] >= 3 * length ? 1 : 0;
                }

                if (length < 3 * shortest && tall >= 0.9 * length && joined[labeling.labels[y * width + start]] === 1)
                {
                    data.fill(0, y * width + start, y * width + x);
                }

                start = -1;
            }
        }
    }

    return { width, height, data };
}
