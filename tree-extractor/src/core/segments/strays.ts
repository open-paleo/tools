/**
 * Segments that are no part of the tree, or are parts of two things: marker stubs,
 * insets, strokes and rules that cross the tree.
 */

import type { Box, Mask, Segment } from "../types.ts";

/**
 * Finds the branches too short to count as lines that run from a vertical into a marker: a
 * range bar begins a few pixels from the node its tip hangs from, and the piece of branch
 * between them is shorter than the shortest run that is a line (Wang 2025: seven pixels from
 * the node to the bar). Each becomes a horizontal segment ending at the marker, which the tip
 * is later carried through.
 *
 * @param lineInk - Line ink mask.
 * @param verticals - Vertical segments.
 * @param horizontals - Horizontal segments already found.
 * @param markers - Marker shapes no taller than a label row.
 * @param shortest - Shortest run that already counts as a line.
 * @param thickness - Line thickness in pixels.
 * @param nextId - First identifier number to use.
 * @returns The stubs as horizontal segments.
 */
export function findMarkerStubs(lineInk: Mask, verticals: Array<Segment>, horizontals: Array<Segment>, markers: Mask, shortest: number, thickness: number, nextId: number): Array<Segment>
{
    const { width, height, data } = lineInk;
    const found = new Array<Segment>();
    const half = Math.max(1, Math.round(thickness / 2));
    let id = nextId;

    // The end of the run of ink that leaves the vertical at a row, when the run is short and
    // a marker begins where it stops; otherwise -1.
    function findStubEnd(vertical: Box, y: number): number
    {
        let x = vertical.x1;

        while (x < width && x - vertical.x1 < shortest && data[y * width + x] === 1)
        {
            x++;
        }

        if (x - vertical.x1 < 2 || x - vertical.x1 >= shortest)
        {
            return -1;
        }

        for (let ahead = x; ahead < Math.min(width, x + 4); ahead++)
        {
            for (let row = Math.max(0, y - 1); row <= Math.min(height - 1, y + 1); row++)
            {
                if (markers.data[row * width + ahead] === 1)
                {
                    return x;
                }
            }
        }

        return -1;
    }

    // A horizontal that already leaves the vertical at this row is the branch itself, and
    // one that begins where the stub stops is the bar, traced as a segment of its own: a bar
    // drawn in black or in a dark color is line ink, and the trace joins it to the node
    // across the gap (Gonzalez Riga 2018, where a stub besides took the bar's tip from its
    // label).
    function isCovered(vertical: Box, y: number, end: number): boolean
    {
        for (const segment of horizontals)
        {
            const { box } = segment;
            const onRow = y >= box.y0 - half && y < box.y1 + half;

            if (onRow && ((box.x0 <= vertical.x1 + 1 && box.x1 > vertical.x1 + 2) || (box.x0 >= end - 2 && box.x0 <= end + 4)))
            {
                return true;
            }
        }

        return false;
    }

    for (const vertical of verticals)
    {
        // A vertical much thinner than the figure's lines is the edge of a box or a symbol,
        // not a node: the ink that leaves it for a marker is part of the same drawing
        // (Ramirez-Velasco 2021: the rim of the symbol that ends a range bar).
        if (vertical.box.x1 - vertical.box.x0 < Math.max(2, thickness / 2))
        {
            continue;
        }

        let runStart = -1;
        let runEnd = 0;

        for (let y = vertical.box.y0; y <= vertical.box.y1; y++)
        {
            const end = y < vertical.box.y1 ? findStubEnd(vertical.box, y) : -1;

            if (end >= 0 && runStart < 0)
            {
                runStart = y;
                runEnd = end;
            }
            else if (end >= 0)
            {
                runEnd = Math.max(runEnd, end);
            }
            else if (runStart >= 0)
            {
                const center = Math.round((runStart + y - 1) / 2);

                if (y - runStart <= 2 * thickness + 2 && !isCovered(vertical.box, center, runEnd))
                {
                    found.push({ id: `h${id++}`, orientation: "horizontal", box: { x0: vertical.box.x0, y0: center - half, x1: runEnd, y1: center + half + 1 } });
                }

                runStart = -1;
            }
        }
    }

    return found;
}

/**
 * Removes boxed insets: a frame of four lines that nothing crosses, with whatever it holds. A
 * legend drawn inside the figure is such a box, and its frame, a tall line beside the tree,
 * otherwise serves the trace as a node (Foth 2017, where half the tree hung from the legend).
 * A tree's own lines close no box, and a box around part of the tree is crossed by the
 * branches that enter it.
 *
 * @param horizontals - Horizontal segments, changed in place.
 * @param verticals - Vertical segments, changed in place.
 * @param smallest - Least width and height of an inset, in pixels.
 * @param tolerance - How far a frame's lines may miss each other at a corner.
 * @returns The boxes of the insets removed.
 */
export function dropInsets(horizontals: Array<Segment>, verticals: Array<Segment>, smallest: number, tolerance: number): Array<Box>
{
    const dropped = new Array<Box>();

    // The horizontal that runs from one vertical to the other at a height, or null.
    function findRail(left: Box, right: Box, y: number): Segment | null
    {
        for (const segment of horizontals)
        {
            const { box } = segment;

            if (Math.abs((box.y0 + box.y1) / 2 - y) <= tolerance + (box.y1 - box.y0) / 2 && box.x0 <= left.x1 + tolerance && box.x1 >= right.x0 - tolerance
                && box.x0 >= left.x0 - tolerance && box.x1 <= right.x1 + tolerance)
            {
                return segment;
            }
        }

        return null;
    }

    function isInside(box: Box, frame: Box): boolean
    {
        return box.x0 >= frame.x0 - tolerance && box.x1 <= frame.x1 + tolerance && box.y0 >= frame.y0 - tolerance && box.y1 <= frame.y1 + tolerance;
    }

    function isOutside(box: Box, frame: Box): boolean
    {
        return box.x1 <= frame.x0 + tolerance || box.x0 >= frame.x1 - tolerance || box.y1 <= frame.y0 + tolerance || box.y0 >= frame.y1 - tolerance;
    }

    for (const left of verticals)
    {
        for (const right of verticals)
        {
            const tall = left.box.y1 - left.box.y0;

            if (right.box.x0 - left.box.x1 < smallest || tall < smallest || Math.abs(right.box.y0 - left.box.y0) > tolerance || Math.abs(right.box.y1 - left.box.y1) > tolerance)
            {
                continue;
            }

            if (findRail(left.box, right.box, left.box.y0) === null || findRail(left.box, right.box, left.box.y1) === null)
            {
                continue;
            }

            const frame: Box = { x0: left.box.x0, y0: left.box.y0, x1: right.box.x1, y1: left.box.y1 };
            let crossed = false;
            let inside = 0;
            let outside = 0;

            for (const segment of [...horizontals, ...verticals])
            {
                if (isInside(segment.box, frame))
                {
                    inside++;
                }
                else if (isOutside(segment.box, frame))
                {
                    outside++;
                }
                else
                {
                    crossed = true;
                }
            }

            // The part of the figure with most of the lines is the tree, framed or not.
            if (!crossed && inside < outside)
            {
                dropped.push(frame);
            }
        }
    }

    for (const frame of dropped)
    {
        for (const list of [horizontals, verticals])
        {
            for (let index = list.length - 1; index >= 0; index--)
            {
                if (isInside(list[index].box, frame))
                {
                    list.splice(index, 1);
                }
            }
        }
    }

    return dropped;
}

/**
 * Measures the rows a stretch of a horizontal's ink fills: the rows inked over most of the
 * stretch.
 *
 * @param lineInk - Line ink.
 * @param box - Box of the whole horizontal.
 * @param x0 - First column of the stretch.
 * @param x1 - Column after its last.
 * @returns The stretch's own box, or null when it holds no such row.
 */
function measureStretch(lineInk: Mask, box: Box, x0: number, x1: number): Box | null
{
    let top = -1;
    let bottom = -1;

    for (let y = box.y0; y < box.y1; y++)
    {
        let inked = 0;

        for (let x = x0; x < x1; x++)
        {
            inked += lineInk.data[y * lineInk.width + x];
        }

        if (inked >= 0.6 * (x1 - x0))
        {
            top = top < 0 ? y : top;
            bottom = y;
        }
    }

    return top < 0 ? null : { x0, y0: top, x1, y1: bottom + 1 };
}

/**
 * Parts a horizontal where a vertical crosses it and the ink on the two sides differs in
 * height: a thin stem that arrives at a node, run together with the range bar of a tip that
 * leaves the node at the same height. As one segment its middle is the bar's, and the stem
 * can miss the node it comes from by the difference (Mateus and others 2011, four tips).
 *
 * @param horizontals - Horizontal segments; changed in place.
 * @param verticals - Vertical segments.
 * @param lineInk - Line ink.
 * @param tolerance - Attachment tolerance in pixels.
 * @returns How many horizontals were parted.
 */
export function partAtCrossings(horizontals: Array<Segment>, verticals: Array<Segment>, lineInk: Mask, tolerance: number): number
{
    let highest = 0;

    for (const segment of horizontals)
    {
        highest = Math.max(highest, Number.parseInt(segment.id.slice(1), 10) || 0);
    }

    let parted = 0;
    const count = horizontals.length;

    for (let index = 0; index < count; index++)
    {
        const { box } = horizontals[index];

        for (const vertical of verticals)
        {
            const x = Math.round((vertical.box.x0 + vertical.box.x1) / 2);

            // The vertical stands within the horizontal, with a stretch of it on each side.
            if (vertical.box.x0 < box.x0 + tolerance || vertical.box.x1 > box.x1 - tolerance || vertical.box.y1 < box.y0 || vertical.box.y0 > box.y1)
            {
                continue;
            }

            const left = measureStretch(lineInk, box, box.x0, vertical.box.x0);
            const right = measureStretch(lineInk, box, vertical.box.x1, box.x1);

            if (left === null || right === null || Math.abs((left.y1 - left.y0) - (right.y1 - right.y0)) < 2)
            {
                continue;
            }

            // A bar drawn evenly about its branch leaves the middle where the thin stretch is,
            // and nothing is amiss (Rauhut 2019); only a bar set to one side moves it off.
            const thin = left.y1 - left.y0 < right.y1 - right.y0 ? left : right;
            const middle = (box.y0 + box.y1) / 2;

            if (middle >= thin.y0 && middle <= thin.y1)
            {
                continue;
            }

            // The box must be the bar's own: one that took in a neighboring line as well is
            // some other fault, and parting it there mends nothing.
            const thick = thin === left ? right : left;

            if (thick.y0 > box.y0 + 1 || thick.y1 < box.y1 - 1)
            {
                continue;
            }

            // And a bar is longer than it is thick, which the ink beside a node need not be.
            if (thick.x1 - thick.x0 < 2 * (thick.y1 - thick.y0))
            {
                continue;
            }

            left.x1 = x;
            right.x0 = x;
            horizontals[index].box = left;
            highest++;
            horizontals.push({ id: `h${highest}`, orientation: "horizontal", box: right });
            parted++;
            break;
        }
    }

    return parted;
}

/**
 * Drops short verticals that one branch crosses and none ends at: a stroke of a support value
 * printed against a branch, or a tick. Such a stroke cuts the branch in two and stands as a
 * node between the halves, and where the branch is a short stem the half before it is left
 * joined to nothing (Fonseca 2024, where "59" under a stem's corner detached four tips).
 *
 * @param verticals - Vertical segments; changed in place.
 * @param horizontals - Horizontal segments.
 * @param tolerance - Attachment tolerance in pixels.
 * @param tallest - Tallest vertical that can be such a stroke.
 * @returns How many verticals were dropped.
 */
export function dropCrossingStrokes(verticals: Array<Segment>, horizontals: Array<Segment>, tolerance: number, tallest: number): number
{
    let dropped = 0;

    for (let index = verticals.length - 1; index >= 0; index--)
    {
        const { box } = verticals[index];

        if (box.y1 - box.y0 > tallest)
        {
            continue;
        }

        let crossing = 0;
        let ending = 0;

        for (const horizontal of horizontals)
        {
            const middle = (horizontal.box.y0 + horizontal.box.y1) / 2;

            if (middle < box.y0 - tolerance || middle > box.y1 + tolerance || horizontal.box.x1 < box.x0 - tolerance || horizontal.box.x0 > box.x1 + tolerance)
            {
                continue;
            }

            // The branch may be a stub that passes the stroke by a pixel or two on each side.
            if (horizontal.box.x0 < box.x0 - 1 && horizontal.box.x1 > box.x1 + 1 && middle > box.y0 && middle < box.y1)
            {
                crossing++;
            }
            else
            {
                ending++;
            }
        }

        if (crossing === 1 && ending === 0)
        {
            verticals.splice(index, 1);
            dropped++;
        }
    }

    return dropped;
}

/**
 * Removes the verticals that branches cross and none ends at: a guide line ruled across the
 * figure at a height or a date. A node's vertical is where its branches begin and its stem
 * ends, and no branch of the tree runs through it; left in, a rule cuts every branch it meets
 * and holds the pieces as its children (Penkalski 2018, whose dotted elevation lines gathered
 * tips from across the tree).
 *
 * @param verticals - Vertical segments, changed in place.
 * @param horizontals - Horizontal segments.
 * @param tolerance - How near a branch end must come to a vertical to end at it.
 * @param longest - Least height of a rule, in pixels.
 * @param tallest - Greatest thickness of a horizontal that counts as a branch crossing.
 * @returns The number of verticals removed.
 */
export function dropCrossedRules(verticals: Array<Segment>, horizontals: Array<Segment>, tolerance: number, longest: number, tallest: number): number
{
    let dropped = 0;

    for (let index = verticals.length - 1; index >= 0; index--)
    {
        const { box } = verticals[index];
        const half = (box.x1 - box.x0) / 2;
        const x = (box.x0 + box.x1) / 2;
        let crossing = 0;
        let ending = 0;

        for (const horizontal of horizontals)
        {
            const other = horizontal.box;
            const y = (other.y0 + other.y1) / 2;

            if (y < box.y0 - tolerance || y > box.y1 + tolerance)
            {
                continue;
            }

            // Only a line crosses: a band or a shaded box that lies over the tree's backbone
            // is as long and far taller (Poust 2020).
            if (other.x0 < x - half - tolerance && other.x1 > x + half + tolerance && other.y1 - other.y0 <= tallest)
            {
                crossing++;
            }
            else if (Math.abs(other.x0 - x) <= half + tolerance || Math.abs(other.x1 - x) <= half + tolerance)
            {
                ending++;
            }
        }

        // One branch end beside a rule is chance, the tick or the box the rule starts from; a
        // node's vertical has two at the least, its stem and a child, and is not crossed.
        // And a rule runs far across the figure, where a node spanning that much would have
        // many branches ending at it: a short vertical crossed twice is a node whose stem
        // runs on as a child, or two close nodes read as one (Wilson 2020).
        if (crossing >= 2 && ending <= 1 && box.y1 - box.y0 >= longest)
        {
            verticals.splice(index, 1);
            dropped++;
        }
    }

    return dropped;
}
