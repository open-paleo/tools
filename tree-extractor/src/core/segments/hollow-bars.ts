/**
 * Branches drawn as hollow bars or as solid bars, read as one line each.
 */

import type { Box, Mask, Segment } from "../types.ts";

/**
 * Draws a hollow bar in the ink as one line through its middle. A range that is inferred and
 * not observed may be drawn as an empty box along the branch: two thin lines side by side,
 * closed at both ends, the branch arriving at the middle of one end and leaving from the
 * middle of the other. As segments it is two branches from one short node; and where the bar
 * ends at a thick node bar, its two lines and that bar are one piece of the level runs, two
 * lines to a column, and no line comes out of it at all (Zaher 2011, three such bars, one
 * with a clade of five hanging on it). So the bar is looked for in the ink itself: a thin level stretch, white under it for less
 * than a letter's height and more than a line's breadth, a second thin stretch of the same
 * extent, white beyond, ink closing the hollow at both ends, and ink going on past the far
 * end.
 *
 * @param mask - Line ink; changed in place.
 * @param thickness - Line thickness in pixels.
 * @param tallest - Greatest breadth of the hollow.
 * @param shortest - Shortest bar, in pixels.
 * @returns How many bars were drawn as lines.
 */
export function drawHollowBars(mask: Mask, thickness: number, tallest: number, shortest: number): number
{
    const { width, height, data } = mask;
    const thin = Math.max(2, Math.round(thickness) + 1);
    let drawn = 0;

    // Share of a row's stretch that is ink.
    function measureCover(y: number, x0: number, x1: number): number
    {
        let inked = 0;

        if (y < 0 || y >= height || x1 <= x0)
        {
            return 0;
        }

        for (let x = x0; x < x1; x++)
        {
            inked += data[y * width + x];
        }

        return inked / (x1 - x0);
    }

    // Whether ink closes the hollow near a column, over most of its rows.
    function isClosedAt(x: number, top: number, bottom: number): boolean
    {
        let closed = 0;

        for (let y = top; y < bottom; y++)
        {
            let inked = false;

            for (let column = Math.max(0, x - 2); column <= Math.min(width - 1, x + 2) && !inked; column++)
            {
                inked = data[y * width + column] === 1;
            }

            closed += inked ? 1 : 0;
        }

        return 5 * closed >= 4 * (bottom - top);
    }

    for (let y = 1; y < height - 4; y++)
    {
        let x = 0;

        while (x < width)
        {
            if (data[y * width + x] === 0)
            {
                x++;
                continue;
            }

            let end = x;

            while (end < width && data[y * width + end] === 1)
            {
                end++;
            }

            const x0 = x;
            const x1 = end;
            x = end;

            // The top row of the upper line: long, with white over it.
            if (x1 - x0 < shortest || measureCover(y - 1, x0 + 3, x1 - 3) > 0.1)
            {
                continue;
            }

            let row = y;

            while (row < height && row - y <= thin && measureCover(row, x0 + 3, x1 - 3) >= 0.9)
            {
                row++;
            }

            const hollowTop = row;

            while (row < height && row - hollowTop <= tallest && measureCover(row, x0 + 3, x1 - 3) <= 0.05)
            {
                row++;
            }

            const hollowBottom = row;

            while (row < height && row - hollowBottom <= thin && measureCover(row, x0 + 3, x1 - 3) >= 0.9)
            {
                row++;
            }

            const hollow = hollowBottom - hollowTop;
            // Broader than a line is thick: a branch drawn as two hairlines with white
            // between, for a state of a character, is a branch already (Zanno 2009).
            const sound = hollowTop - y <= thin && hollow > thin && hollow <= tallest && row > hollowBottom && row - hollowBottom <= thin && x1 - x0 >= 4 * hollow;

            if (!sound || measureCover(row, x0 + 3, x1 - 3) > 0.1 || !isClosedAt(x0, hollowTop, hollowBottom) || !isClosedAt(x1 - 1, hollowTop, hollowBottom))
            {
                continue;
            }

            const middle = Math.round((hollowTop + hollowBottom) / 2);
            const half = Math.max(1, Math.round(thickness / 2));

            // And the branch goes on past the far end: a hollow bar at a tip, with the
            // tip's name after it, is the tip's range and is read as bars are (Li 2011,
            // Fiorillo 2012).
            let leaves = false;

            for (let column = x1 + 1; column <= Math.min(width - 1, x1 + thin + 2) && !leaves; column++)
            {
                for (let level = Math.max(0, middle - thin); level <= Math.min(height - 1, middle + thin) && !leaves; level++)
                {
                    leaves = data[level * width + column] === 1;
                }
            }

            if (!leaves)
            {
                continue;
            }

            for (let clear = y; clear < row; clear++)
            {
                for (let column = x0 + 1; column < x1 - 1; column++)
                {
                    data[clear * width + column] = clear >= middle - half && clear < middle + half ? 1 : 0;
                }
            }

            drawn++;
        }
    }

    return drawn;
}

/**
 * Reads a range drawn as a hollow bar as one branch. A range that is inferred and not
 * observed may be drawn as an empty box along the branch: two thin lines side by side, closed
 * at both ends, with the branch arriving at the middle of one end and leaving from the middle
 * of the other. As segments it is two branches from one short node, and the tree stops at it
 * (Zaher 2011, two tips each read as two). Two thin horizontals that begin and end together,
 * under a letter's height apart and several times longer than that, with an upright closing
 * each end, are replaced by one horizontal through the middle, and the branches that arrive
 * at it and leave it are joined to it.
 *
 * @param horizontals - Horizontal segments; changed in place.
 * @param verticals - Vertical segments; changed in place.
 * @param tolerance - How far two ends may lie apart and still be together.
 * @param tallest - Greatest breadth of a bar, between its two lines.
 * @param broadest - Greatest breadth of a bar drawn at the tip, straight from its node.
 * @param outlines - Receives the box of each bar drawn at a tip: the ink of its outline is
 *   line art still, though one segment stands for it, and must not pass for lettering.
 * @returns How many bars were replaced.
 */
export function mergeHollowBars(horizontals: Array<Segment>, verticals: Array<Segment>, tolerance: number, tallest: number, broadest = tallest, outlines: Array<Box> = []): number
{
    const gone = new Set<Segment>();
    let merged = 0;

    // The far cap may stand a little past the lines' end: a label after the bar clips them
    // short of it.
    function findCap(x: number, top: number, bottom: number, beyond: number): Segment | null
    {
        for (const vertical of verticals)
        {
            const { box } = vertical;
            const center = (box.x0 + box.x1) / 2;

            if (!gone.has(vertical) && center >= x - tolerance - 1 && center <= x + tolerance + 1 + beyond && box.y0 >= top - tolerance && box.y1 <= bottom + tolerance && box.y1 - box.y0 >= (bottom - top) / 2)
            {
                return vertical;
            }
        }

        return null;
    }

    for (const upper of horizontals)
    {
        if (gone.has(upper))
        {
            continue;
        }

        for (const lower of horizontals)
        {
            const between = lower.box.y0 - upper.box.y1;
            const long = Math.min(upper.box.x1 - upper.box.x0, lower.box.x1 - lower.box.x0);

            if (lower === upper || gone.has(lower) || between < 2 || between > tallest || long < 4 * between)
            {
                continue;
            }

            // The two lines are thin, thinner than the hollow between them: the solid range
            // bars of two sister tips lie side by side as well, closer than they are thick
            // (Ramirez-Velasco 2021).
            if (Math.max(upper.box.y1 - upper.box.y0, lower.box.y1 - lower.box.y0) > Math.min(between, tolerance))
            {
                continue;
            }

            if (Math.abs(lower.box.x0 - upper.box.x0) > tolerance || Math.abs(lower.box.x1 - upper.box.x1) > tolerance)
            {
                continue;
            }

            const before = findCap(Math.min(upper.box.x0, lower.box.x0), upper.box.y0, lower.box.y1, 0);
            const after = findCap(Math.max(upper.box.x1, lower.box.x1), upper.box.y0, lower.box.y1, tallest);

            if (before === null || after === null || before === after)
            {
                continue;
            }

            const thick = Math.max(1, upper.box.y1 - upper.box.y0);
            const middle = Math.round((upper.box.y0 + lower.box.y1) / 2);

            upper.box = { x0: Math.min(upper.box.x0, lower.box.x0, before.box.x0), y0: middle - Math.floor(thick / 2), x1: Math.max(upper.box.x1, lower.box.x1, after.box.x1), y1: middle - Math.floor(thick / 2) + thick };
            gone.add(lower);
            gone.add(before);
            gone.add(after);

            // The branch that arrives at the bar and the one that leaves it run on at its
            // middle height, and are one line with it: with the caps gone nothing else
            // would join them.
            for (const other of horizontals)
            {
                const level = (other.box.y0 + other.box.y1) / 2;

                if (other === upper || gone.has(other) || level < upper.box.y0 - between || level > upper.box.y1 + between)
                {
                    continue;
                }

                if (Math.abs(other.box.x1 - upper.box.x0) <= 2 * tolerance)
                {
                    upper.box.x0 = other.box.x0;
                    gone.add(other);
                }
                else if (Math.abs(other.box.x0 - upper.box.x1) <= 2 * tolerance)
                {
                    upper.box.x1 = other.box.x1;
                    gone.add(other);
                }
            }

            merged++;
            break;
        }
    }

    // A hollow bar drawn at the tip, straight from its node: its near end is the node's own
    // vertical, which runs on past it, and where several such bars stand one under another
    // their far ends lie in one column and come out as one vertical. Each then reads as two
    // tips from the node, and the far ends as a node of their own with the names on it
    // (Boyd 2015, three pairs of tips made sisters by the ends of their bars). Such a bar
    // may be broader than one along a branch, up to a letter and a half: its two lines
    // begin together on a vertical that goes on above or below them, and end together on a
    // vertical that covers them. It becomes one branch through its middle; a far vertical
    // that is nothing but the ends of such bars is taken away.
    const ends = new Map<Segment, number>();

    for (const upper of horizontals)
    {
        if (gone.has(upper))
        {
            continue;
        }

        for (const lower of horizontals)
        {
            const between = lower.box.y0 - upper.box.y1;
            const long = Math.min(upper.box.x1 - upper.box.x0, lower.box.x1 - lower.box.x0);

            // A range's box is half a letter broad at the least, a third of the most allowed:
            // two steps of a staircase a few pixels apart begin and end on verticals too
            // (Cau 2018, steps 5 pixels apart beside letters of 21).
            if (lower === upper || gone.has(lower) || 3 * between < broadest || between > broadest || long < 3 * between)
            {
                continue;
            }

            if (Math.max(upper.box.y1 - upper.box.y0, lower.box.y1 - lower.box.y0) > Math.min(between, tolerance))
            {
                continue;
            }

            if (Math.abs(lower.box.x0 - upper.box.x0) > tolerance || Math.abs(lower.box.x1 - upper.box.x1) > tolerance)
            {
                continue;
            }

            const top = upper.box.y0;
            const bottom = lower.box.y1;
            let near: Segment | null = null;
            let far: Segment | null = null;

            for (const vertical of verticals)
            {
                const { box } = vertical;
                const center = (box.x0 + box.x1) / 2;
                const covers = box.y0 <= top + tolerance && box.y1 >= bottom - tolerance;

                if (gone.has(vertical) || !covers)
                {
                    continue;
                }

                // The node's vertical goes on past the bar by more than the bar is broad.
                if (Math.abs(center - Math.min(upper.box.x0, lower.box.x0)) <= tolerance + 1 && Math.max(top - box.y0, box.y1 - bottom) > bottom - top)
                {
                    near = vertical;
                }
                else if (Math.abs(center - Math.max(upper.box.x1, lower.box.x1)) <= tolerance + 1 + between)
                {
                    far = vertical;
                }
            }

            if (near === null || far === null)
            {
                continue;
            }

            const thick = Math.max(1, upper.box.y1 - upper.box.y0);
            const middle = Math.round((top + bottom) / 2);

            upper.box = { x0: Math.min(upper.box.x0, lower.box.x0), y0: middle - Math.floor(thick / 2), x1: Math.max(upper.box.x1, lower.box.x1, far.box.x1), y1: middle - Math.floor(thick / 2) + thick };
            outlines.push({ x0: Math.min(near.box.x0, upper.box.x0), y0: top, x1: far.box.x1, y1: bottom });
            gone.add(lower);
            ends.set(far, (ends.get(far) ?? 0) + bottom - top);

            // Where a branch arrives at the bar's near end from the other side, between its
            // two lines, the near vertical is no node's but the bar's own end, or the ends of
            // several bars one under another in a column (Boyd 2015, Agilisaurus and
            // Hexinlusaurus): the branch and the bar are one line, and the end is counted
            // with the far ones.
            for (const other of horizontals)
            {
                const level = (other.box.y0 + other.box.y1) / 2;

                if (other !== upper && !gone.has(other) && level >= top && level <= bottom && Math.abs(other.box.x1 - near.box.x1) <= 2 * tolerance && other.box.x0 < near.box.x0 - tolerance)
                {
                    upper.box.x0 = other.box.x0;
                    upper.box.y0 = other.box.y0;
                    upper.box.y1 = other.box.y1;
                    gone.add(other);
                    ends.set(near, (ends.get(near) ?? 0) + bottom - top);
                    break;
                }
            }

            merged++;
            break;
        }
    }

    for (const [far, covered] of ends)
    {
        const count = Math.max(1, Math.round(covered / Math.max(1, broadest)));

        // Nothing but bar ends: its length is theirs and the gaps between them.
        if (far.box.y1 - far.box.y0 <= covered + (count + 1) * broadest)
        {
            gone.add(far);
        }
    }

    if (merged === 0)
    {
        return 0;
    }

    function isKept(segment: Segment): boolean
    {
        return !gone.has(segment);
    }

    const keptHorizontals = horizontals.filter(isKept);
    const keptVerticals = verticals.filter(isKept);

    horizontals.length = 0;
    horizontals.push(...keptHorizontals);
    verticals.length = 0;
    verticals.push(...keptVerticals);

    return merged;
}

/**
 * Finds the branches that are drawn as nothing but a solid bar: the bar of a tip's range in
 * time, starting at the node or a few pixels from it, in a time tree whose branches are
 * otherwise thin lines. A run through such a bar is too thick to pass for a line, so the tip
 * has no branch (Tortosa 2014, where half the tips are so drawn). For each bar with a node's
 * vertical at its left end, no branch arriving there, and no segment of its own, a branch is
 * made from the vertical to the bar's far end.
 *
 * @param bars - Boxes of the solid bars: fat shapes of the line ink.
 * @param verticals - Vertical segments.
 * @param horizontals - Horizontal segments already found.
 * @param shortest - Greatest distance from the vertical at which a bar may start.
 * @param thickness - Line thickness in pixels.
 * @param nextId - First identifier number to use.
 * @param rows - Rows of text, for telling a tip's bar by the name after it.
 * @param reach - How far past a bar's end its name may begin.
 * @returns The branches as horizontal segments.
 */
export function findBarBranches(bars: Array<Box>, verticals: Array<Segment>, horizontals: Array<Segment>, shortest: number, thickness: number, nextId: number, rows: Array<Box> = [], reach = 0): Array<Segment>
{
    const found = new Array<Segment>();
    const half = Math.max(1, Math.round(thickness / 2));
    let id = nextId;

    for (const bar of bars)
    {
        const middle = Math.round((bar.y0 + bar.y1) / 2);
        let taken = false;
        let arriving: Box | null = null;

        // A segment along the bar is the bar traced already; one that stops at its start is
        // the branch that runs into it, and the tip is carried through the bar from there.
        for (const segment of horizontals)
        {
            const { box } = segment;
            const onLevel = box.y1 > bar.y0 && box.y0 < bar.y1;
            const along = Math.min(box.x1, bar.x1) - Math.max(box.x0, bar.x0) >= 0.5 * (bar.x1 - bar.x0);
            const arrives = box.x1 >= bar.x0 - thickness - 2 && box.x1 <= bar.x0 + thickness + 2 && box.x0 < bar.x0 - shortest;
            taken = taken || (onLevel && (along || arrives));
            arriving = onLevel && arrives && !along ? box : arriving;
        }

        // Unless the bar ends at a node: a bar drawn along a stem, for the doubt about its
        // age, leads to the vertical of the clade beyond it, and no tip is there to carry
        // through (Pol 2012, the stems of two families). The branch that arrives then goes on
        // to the bar's far end.
        let beyond: Box | null = null;

        for (const vertical of verticals)
        {
            const { box } = vertical;

            // Within three thicknesses: a dot on the node stands between the bar and the
            // vertical.
            if (box.x1 - box.x0 >= Math.max(2, thickness / 2) && box.x0 >= bar.x1 - 2 && box.x0 <= bar.x1 + 3 * thickness && box.y0 <= middle && box.y1 > middle && (beyond === null || box.x0 < beyond.x0))
            {
                beyond = box;
            }
        }

        if (arriving !== null && beyond !== null)
        {
            arriving.x1 = beyond.x0;
        }

        if (taken)
        {
            continue;
        }

        let node: Box | null = null;
        let named = false;

        // Whether a name runs on past the bar's far end, at its height: a row that begins
        // no later than a little after the bar and goes on well beyond it. The rough row
        // may have taken the bar in with the letters.
        for (const row of rows)
        {
            named = named || (row.x0 <= bar.x1 + reach && row.x1 >= bar.x1 + 2 * reach && row.y0 < bar.y1 && row.y1 > bar.y0);
        }

        for (const vertical of verticals)
        {
            const { box } = vertical;

            // Not the edge of a box or a symbol, which is thinner than the figure's lines.
            // Or the vertical is broad, several node lines a few pixels apart taken as one
            // until they are told apart, and the bar begins at its left edge and lies
            // over one of its ends, with a name after it (Novas 2012, Piatnitzkysaurus on
            // the top of the first line of a ladder of five). Without a name it made
            // stray tips on two figures.
            // The vertical may stand in the bar's own first columns: a bar that begins at
            // the node's line is one piece of ink with it, and begins where it does (Herne
            // 2019, Dryosauridae and Styracosterna, each a bar from its node to its name).
            if (box.x1 - box.x0 >= Math.max(2, thickness / 2) && box.x1 >= bar.x0 - shortest && (box.x1 <= bar.x0 + thickness + 2 || (named && box.x1 - box.x0 > 2 * thickness + 2 && box.x0 >= bar.x0 - thickness - 2 && (bar.y0 <= box.y0 || bar.y1 >= box.y1))) && box.x0 <= bar.x0 + 2 && box.y0 <= middle && box.y1 > middle && (node === null || box.x1 > node.x1))
            {
                node = box;
            }
        }

        if (node !== null)
        {
            found.push({ id: `h${id++}`, orientation: "horizontal", box: { x0: node.x0, y0: middle - half, x1: beyond === null ? bar.x1 : beyond.x0, y1: middle + half + 1 } });
        }
    }

    return found;
}
