/**
 * Boxes of one line that came apart, merged into one segment.
 */

import type { Box, Mask, Point } from "../types.ts";
import { measureMaskShare, compareLeftEdges, compareTopEdges } from "./line-pieces.ts";

/**
 * Whether dark pixels fill most of the gap between two collinear boxes, within a window across
 * the line. A label box that cut a branch leaves its glyphs along the whole gap; a line
 * crossing the gap, or nothing at all, means the two pieces were never one line.
 *
 * @param ink - All dark pixels of the image.
 * @param first - The earlier box along the axis.
 * @param second - The later box.
 * @param alongX - Whether the boxes run along x.
 * @param window - Extra rows (or columns) to include on each side of the boxes.
 * @param share - Share of the gap's columns (or rows) that must hold ink.
 * @returns True when enough of the gap holds ink.
 */
function hasInkBetween(ink: Mask, first: Box, second: Box, alongX: boolean, window: number, share: number): boolean
{
    const x0 = alongX ? first.x1 : Math.max(0, Math.min(first.x0, second.x0) - window);
    const x1 = alongX ? second.x0 : Math.min(ink.width, Math.max(first.x1, second.x1) + window);
    const y0 = alongX ? Math.max(0, Math.min(first.y0, second.y0) - window) : first.y1;
    const y1 = alongX ? Math.min(ink.height, Math.max(first.y1, second.y1) + window) : second.y0;
    const steps = alongX ? x1 - x0 : y1 - y0;
    let inked = 0;

    for (let step = 0; step < steps; step++)
    {
        let found = false;

        if (alongX)
        {
            for (let y = y0; y < y1 && !found; y++)
            {
                found = ink.data[y * ink.width + x0 + step] === 1;
            }
        }
        else
        {
            for (let x = x0; x < x1 && !found; x++)
            {
                found = ink.data[(y0 + step) * ink.width + x] === 1;
            }
        }

        if (found)
        {
            inked++;
        }
    }

    return steps > 0 && inked >= share * steps;
}

/**
 * Finds the branch that turns a corner at one end of a vertical: a horizontal that begins at
 * the vertical's column and reaches that end's last rows. A stem ends at the column, and a
 * node's circle begins before it and lies past the end.
 *
 * @param vertical - The vertical's box.
 * @param atBottom - Whether the bottom end is meant; otherwise the top.
 * @param horizontals - Horizontal boxes.
 * @returns The horizontal that begins there, or null.
 */
function findCorner(vertical: Box, atBottom: boolean, horizontals: Array<Box>): Box | null
{
    const end = atBottom ? vertical.y1 : vertical.y0;

    for (const horizontal of horizontals)
    {
        const reach = Math.max(3, horizontal.y1 - horizontal.y0);
        const reachesEnd = atBottom
            ? horizontal.y0 <= end && horizontal.y1 >= end - reach
            : horizontal.y1 >= end && horizontal.y0 <= end + reach;

        // A scrap no longer than the vertical is broad is the vertical's own end, not a branch,
        // and neither is a hairline beside a line several pixels thick.
        const leaves = horizontal.x1 > vertical.x1 + 2 * reach && 2 * (horizontal.y1 - horizontal.y0) >= vertical.x1 - vertical.x0;

        if (reachesEnd && leaves && horizontal.x0 >= vertical.x0 - reach && horizontal.x0 <= vertical.x1 + reach)
        {
            return horizontal;
        }
    }

    return null;
}

/**
 * Whether a level piece ends, on its right, at a point known to be the end of a tip's branch.
 *
 * @param piece - The piece.
 * @param tipEnds - The known ends.
 * @returns Whether it ends at one.
 */
function endsAtTipEnd(piece: Box, tipEnds: Array<Point>): boolean
{
    for (const end of tipEnds)
    {
        if (Math.abs(end.x - piece.x1) <= 3 && end.y >= piece.y0 - 2 && end.y < piece.y1 + 2)
        {
            return true;
        }
    }

    return false;
}

/**
 * Whether the ink turns a corner at one end of a vertical: a solid band as thick as the
 * vertical is broad runs on from its column for twice that breadth, in the end's last rows.
 * A tip's branch a letter or two long is clipped away by the margin of its own name and is
 * not among the horizontals, and its ink is still there (Cau 2018, pairs of tips one under
 * the other on lines 8 pixels thick, their verticals 14 pixels apart).
 *
 * @param ink - All dark pixels of the image.
 * @param vertical - The vertical's box.
 * @param atBottom - Whether the bottom end is meant; otherwise the top.
 * @returns True when a band of ink leaves the end to the right.
 */
export function hasInkCorner(ink: Mask, vertical: Box, atBottom: boolean): boolean
{
    const breadth = vertical.x1 - vertical.x0;
    const y0 = atBottom ? vertical.y1 - breadth : vertical.y0;
    const x1 = vertical.x1 + 2 * breadth;

    // A hairline's corner is a pixel or two of ink, which a letter beside it is too.
    if (breadth < 4 || y0 < 0 || y0 + breadth > ink.height || x1 > ink.width || vertical.y1 - vertical.y0 < 2 * breadth)
    {
        return false;
    }

    let solid = 0;

    for (let y = y0; y < y0 + breadth; y++)
    {
        let filled = true;

        for (let x = vertical.x1; x < x1 && filled; x++)
        {
            filled = ink.data[y * ink.width + x] === 1;
        }

        if (filled)
        {
            solid++;
        }
    }

    return 4 * solid >= 3 * breadth;
}

/**
 * Whether two verticals in one column are two nodes, one above the other: each turns a corner
 * into a branch of its own at the end facing the other, and some row of the column between
 * them is blank. A stem that joins one vertical halfway also cuts it in two, but fills the
 * gap; a label's box blanks the gap, but leaves no corners.
 *
 * @param ink - All dark pixels of the image.
 * @param upper - The upper vertical's box.
 * @param lower - The lower vertical's box.
 * @param horizontals - Horizontal boxes.
 * @returns True when the two were drawn apart.
 */
function standApart(ink: Mask, upper: Box, lower: Box, horizontals: Array<Box>): boolean
{
    const above = findCorner(upper, true, horizontals);
    const below = findCorner(lower, false, horizontals);

    if (above !== null && above === below)
    {
        return false;
    }

    if ((above === null && !hasInkCorner(ink, upper, true)) || (below === null && !hasInkCorner(ink, lower, false)))
    {
        return false;
    }

    const x0 = Math.max(upper.x0, lower.x0);
    const x1 = Math.min(upper.x1, lower.x1);

    for (let y = upper.y1; y < lower.y0; y++)
    {
        let blank = true;

        for (let x = x0; x < x1 && blank; x++)
        {
            blank = ink.data[y * ink.width + x] !== 1;
        }

        if (blank)
        {
            return true;
        }
    }

    return false;
}

/**
 * Joins collinear segments separated by a small gap, such as a branch cut by the white
 * background box of a support label. Two segments join when their cross-axis extents overlap
 * by at least half of the thinner one and the along-axis gap is at most maxGap.
 *
 * Something must have cut the line: when the ink is given, a gap with no ink in it is a real
 * gap, such as the space between a node's parent branch and the branch of a child two steps
 * to the right in a staircase layout.
 *
 * @param boxes - Segment boxes of one orientation.
 * @param alongX - Whether the segments run along x (horizontal).
 * @param maxGap - Largest gap to bridge, in pixels.
 * @param ink - All dark pixels of the image, or null to bridge any gap.
 * @param window - How far across the line to look for the ink that cut it.
 * @param gapInkShare - Share of a gap that must hold ink for the pieces to join.
 * @param letterRows - Boxes of the rows' letters alone, inside which a vertical is a letter's
 *   stroke and is dropped; the text rows serve when these are not given.
 * @param reachRows - For each text row, the box of its letters widened by a glyph.
 * @param corners - Horizontal boxes, for verticals: two verticals that each turn a corner at
 *   the end facing the other are two nodes one above the other in a column, and the ink in
 *   the gap is their own branches (Rauhut 2019); null joins them all the same.
 * @param crossing - Vertical boxes, for horizontals: a vertical that crosses the gap keeps the
 *   two pieces apart; null joins them all the same.
 * @param knownLines - Ink known for line, which a crossing vertical must be made of.
 * @param tipEnds - Points known to be the ends of tips' branches, for horizontals: a piece
 *   that ends on one is joined to nothing past it.
 * @returns Merged boxes and the number of gaps bridged.
 */
export function mergeCollinearBoxes(boxes: Array<Box>, alongX: boolean, maxGap: number, ink: Mask | null, window: number, gapInkShare: number, corners: Array<Box> | null = null, crossing: Array<Box> | null = null, knownLines: Mask | null = null, tipEnds: Array<Point> = []): MergeResult
{
    // Whether a vertical stands in the gap between two level pieces and runs on a glyph's
    // half past them above and below. The gap is a glyph wider than the vertical: a branch
    // that a rule of the time scale crosses is cut for the rule's own width and no more
    // (Hartman 2019).
    function isCrossed(first: Box, second: Box): boolean
    {
        const top = Math.min(first.y0, second.y0);
        const bottom = Math.max(first.y1, second.y1);
        const gap = second.x0 - first.x1;

        for (const vertical of crossing ?? [])
        {
            const crosses = gap > vertical.x1 - vertical.x0 + 2 * window && vertical.x0 >= first.x1 - 1 && vertical.x1 <= second.x0 + 1 && vertical.y0 <= top - window && vertical.y1 >= bottom + window;

            // And it is a branch by its ink, not a rule of the time scale under a label.
            if (crosses && (knownLines === null || measureMaskShare(knownLines, { x0: vertical.x0, y0: top - window, x1: vertical.x1, y1: bottom + window }) >= 0.6))
            {
                return true;
            }
        }

        return false;
    }

    const merged = new Array<Box>();
    let bridged = 0;

    for (const box of boxes)
    {
        merged.push({ x0: box.x0, y0: box.y0, x1: box.x1, y1: box.y1 });
    }

    let changed = true;

    while (changed)
    {
        changed = false;
        merged.sort(alongX ? compareLeftEdges : compareTopEdges);

        for (let index = 0; index < merged.length && !changed; index++)
        {
            const first = merged[index];

            for (let other = index + 1; other < merged.length; other++)
            {
                const second = merged[other];
                const gap = alongX ? second.x0 - first.x1 : second.y0 - first.y1;

                if (gap > maxGap)
                {
                    break;
                }

                const overlap = alongX
                    ? Math.min(first.y1, second.y1) - Math.max(first.y0, second.y0)
                    : Math.min(first.x1, second.x1) - Math.max(first.x0, second.x0);
                const thinner = alongX
                    ? Math.min(first.y1 - first.y0, second.y1 - second.y0)
                    : Math.min(first.x1 - first.x0, second.x1 - second.x0);

                if (overlap >= 0.5 * thinner && corners !== null && ink !== null && gap > 2 && standApart(ink, first, second, corners))
                {
                    continue;
                }

                if (alongX && gap > 2 && crossing !== null && isCrossed(first, second))
                {
                    continue;
                }

                // A branch that ends at a tip's marker goes no further: the ink in the gap is
                // the tip's name, and what lies past it a stroke of a drawing (Penkalski
                // 2018, 5405).
                if (alongX && gap > 2 && tipEnds.length > 0 && endsAtTipEnd(first, tipEnds))
                {
                    continue;
                }

                // A slanted stroke comes as a stair of level pieces, each a pixel under the
                // last, and joined they are one box as tall as the stroke climbs, which takes
                // in any branch it ends on: the shaft of an arrow that points at a branch
                // (Carr 2010). Level pieces of one line make a box no taller than four of
                // the thinner one.
                const tall = alongX ? Math.max(first.y1, second.y1) - Math.min(first.y0, second.y0) : 0;

                const taller = alongX ? Math.max(first.y1 - first.y0, second.y1 - second.y0) : 0;

                // A thin piece within the height of a solid bar adds nothing to it; a tall box
                // that is mostly white is a slanted piece itself.
                const thick = first.y1 - first.y0 >= second.y1 - second.y0 ? first : second;
                const solid = tall === taller && (ink === null || measureMaskShare(ink, thick) >= 0.6);

                // And the stroke climbs a pixel in twenty-five or more: a line of a scan set
                // a little askew climbs far less (Gohlich 2006).
                const long = Math.max(first.x1, second.x1) - Math.min(first.x0, second.x0);

                if (!solid && tall > 4 * Math.max(thinner, 2) && 25 * (tall - thinner) > long)
                {
                    continue;
                }

                if (overlap >= 0.5 * thinner && (ink === null || gap <= 0 || hasInkBetween(ink, first, second, alongX, window, gapInkShare)))
                {
                    if (gap > 0)
                    {
                        bridged++;
                    }

                    first.x0 = Math.min(first.x0, second.x0);
                    first.y0 = Math.min(first.y0, second.y0);
                    first.x1 = Math.max(first.x1, second.x1);
                    first.y1 = Math.max(first.y1, second.y1);
                    merged.splice(other, 1);
                    changed = true;
                    break;
                }
            }
        }
    }

    return { boxes: merged, bridged };
}

/**
 * Collinear merge output.
 */
type MergeResult = {
    /**
     * Merged boxes.
     */
    boxes: Array<Box>;

    /**
     * Pairs joined across a positive gap.
     */
    bridged: number;
};
