/**
 * Corners of branches: trimmed where a branch runs past its upright, and squared where
 * they are drawn round.
 */

import type { Mask, Segment } from "../types.ts";

/**
 * Starts a branch at the corner it turns, where it had been run on to a vertical standing
 * just behind. In a tightly drawn pectinate tree a node's vertical can stand a few pixels
 * left of its child node's vertical, the two side by side. The child's top branch begins at
 * the child's corner, but closing the line ink bridges the few pixels between that corner and
 * the vertical behind it, and the branch then reads as the parent's own: a polytomy where the
 * figure has two nodes (Alarcon-Munoz 2023, Gonkoken beside Eotrachodon). A horizontal that
 * begins at one vertical and passes the end of another within three line widths begins at
 * the second.
 *
 * @param horizontals - Horizontal segments, trimmed in place.
 * @param verticals - Vertical segments.
 * @param thickness - Line thickness.
 * @param shortest - Shortest run past the corner for the horizontal to be a branch.
 * @returns How many horizontals were trimmed.
 */
export function trimBranchesAtCorners(horizontals: Array<Segment>, verticals: Array<Segment>, thickness: number, shortest: number): number
{
    const near = Math.round(thickness) + 1;
    const farthest = Math.max(6, 3 * thickness);
    let trimmed = 0;

    for (const horizontal of horizontals)
    {
        const { box } = horizontal;
        const y = (box.y0 + box.y1) / 2;
        let behind = false;
        let corner: Segment | null = null;

        for (const vertical of verticals)
        {
            const spans = y >= vertical.box.y0 - near && y <= vertical.box.y1 + near;

            if (spans && Math.abs(vertical.box.x1 - box.x0) <= near + 1)
            {
                behind = true;
            }

            const gap = vertical.box.x0 - box.x0;
            const atEnd = Math.abs(y - vertical.box.y0) <= near || Math.abs(y - vertical.box.y1) <= near;

            // The corner's vertical begins after the branch does and is not the one behind.
            if (gap >= 1 && vertical.box.x1 - box.x0 > near + 1 && gap <= farthest && atEnd && box.x1 - vertical.box.x1 >= shortest && (corner === null || vertical.box.x0 < corner.box.x0))
            {
                corner = vertical;
            }
        }

        if (behind && corner !== null)
        {
            box.x0 = corner.box.x0;
            trimmed++;
        }
    }

    return trimmed;
}

/**
 * A rounded corner between a vertical's end and the branch that leaves it.
 */
type RoundedCorner = {
    /**
     * The node's vertical.
     */
    vertical: Segment;

    /**
     * The branch.
     */
    horizontal: Segment;

    /**
     * Whether the corner is at the vertical's top end.
     */
    atTop: boolean;
};

/**
 * Squares rounded corners. Some figures draw each branch out of its node through a small
 * curve: the node's vertical then stops short of its children's rows, and each child's
 * branch begins a little to the right of it, with a quarter turn of ink between. The trace
 * joins a branch to a vertical it starts at, level with it, and here guessed across the
 * gaps (Lerzo 2021, four wrong splits). Where a branch begins diagonally beyond a vertical's
 * end and ink turns the corner between them, the vertical is carried to the branch's row and
 * the branch back to the vertical.
 *
 * @param verticals - Vertical segments; changed in place.
 * @param horizontals - Horizontal segments; changed in place.
 * @param ink - All dark ink: the turn of a corner is as small as a letter and may have been
 *   sorted with the lettering.
 * @param reach - Largest radius of a corner, across.
 * @param drop - Largest reach of a corner along the vertical, where it is longer than across:
 *   a shoulder that runs down a good way before it turns (Tschopp 2012).
 * @returns How many corners were squared.
 */
export function squareRoundedCorners(verticals: Array<Segment>, horizontals: Array<Segment>, ink: Mask, reach: number, drop = reach): number
{
    const { width, height, data } = ink;
    let squared = 0;

    // Whether ink lies near a point: the curve passes close to the middle of the chord.
    function hasInkNear(x: number, y: number): boolean
    {
        for (let row = Math.max(0, y - 3); row <= Math.min(height - 1, y + 3); row++)
        {
            for (let column = Math.max(0, x - 3); column <= Math.min(width - 1, x + 3); column++)
            {
                if (data[row * width + column] === 1)
                {
                    return true;
                }
            }
        }

        return false;
    }

    const corners = new Array<RoundedCorner>();

    for (const vertical of verticals)
    {
        for (const horizontal of horizontals)
        {
            const middle = Math.round((horizontal.box.y0 + horizontal.box.y1) / 2);
            const across = horizontal.box.x0 - vertical.box.x1;

            // A corner has a radius: the branch begins some way off, and off the end too.
            if (across < 3 || across > reach)
            {
                continue;
            }

            const above = vertical.box.y0 - middle;
            const below = middle - vertical.box.y1;
            const beyond = Math.max(above, below);

            if (beyond < 2 || beyond > drop)
            {
                continue;
            }

            const end = above > below ? vertical.box.y0 : vertical.box.y1;
            const center = Math.round((vertical.box.x0 + vertical.box.x1) / 2);

            // The curve passes the middle of the chord on a small corner; on a large one it
            // bows toward the square corner, seven tenths of the way there from the far
            // point of the quarter turn.
            const bowX = Math.round(horizontal.box.x0 + 0.707 * (center - horizontal.box.x0));
            const bowY = Math.round(end + 0.707 * (middle - end));

            if (hasInkNear(Math.round((center + horizontal.box.x0) / 2), Math.round((end + middle) / 2)) || (drop > reach && hasInkNear(bowX, bowY)))
            {
                corners.push({ vertical, horizontal, atTop: above > below });
            }
        }
    }

    // A figure drawn this way has a corner at every end of every vertical. A figure drawn
    // square has a branch here and there that begins near a vertical's end with a letter
    // between, and is left as it is.
    // Where the corners are large the figure is known to be drawn so, and what is left of
    // its small lettering stands among the verticals: only those as tall as a corner count.
    let counted = verticals.length;

    if (drop > reach)
    {
        counted = 0;

        for (const vertical of verticals)
        {
            counted += vertical.box.y1 - vertical.box.y0 >= reach ? 1 : 0;
        }
    }

    if (corners.length < 6 || corners.length < counted)
    {
        return 0;
    }

    for (const corner of corners)
    {
        if (corner.atTop)
        {
            corner.vertical.box.y0 = Math.min(corner.vertical.box.y0, corner.horizontal.box.y0);
        }
        else
        {
            corner.vertical.box.y1 = Math.max(corner.vertical.box.y1, corner.horizontal.box.y1);
        }

        corner.horizontal.box.x0 = corner.vertical.box.x0;
        squared++;
    }

    return drop > reach ? squared + drawArcNodes(verticals, horizontals, hasInkNear, reach, drop) : squared;
}

/**
 * Draws the line of a node that is all corner: two shoulders that meet at the end of the
 * parent's branch, with no straight piece between them, so that no vertical is found there
 * (Tschopp 2012, one node of its ten). Where a branch ends, and one
 * branch begins above it and one below, each a corner away with ink round the turn, and no
 * vertical stands there, one is set at the branch's end and the two are carried back to it.
 *
 * @param verticals - Vertical segments; added to.
 * @param horizontals - Horizontal segments; changed in place.
 * @param hasInkNear - Whether ink lies near a point.
 * @param reach - Largest radius of a corner, across.
 * @param drop - Largest reach of a corner along the vertical.
 * @returns How many corners were squared.
 */
function drawArcNodes(verticals: Array<Segment>, horizontals: Array<Segment>, hasInkNear: (x: number, y: number) => boolean, reach: number, drop: number): number
{
    let highest = 0;
    let squared = 0;

    for (const vertical of verticals)
    {
        highest = Math.max(highest, Number(vertical.id.slice(1)) || 0);
    }

    for (const parent of horizontals)
    {
        const end = parent.box.x1;
        const level = Math.round((parent.box.y0 + parent.box.y1) / 2);
        let standing = false;

        for (const vertical of verticals)
        {
            standing = standing || (vertical.box.x0 >= end - reach && vertical.box.x0 <= end + reach && vertical.box.y0 <= level + drop && vertical.box.y1 >= level - drop && vertical.box.y1 - vertical.box.y0 >= 6);
        }

        if (standing)
        {
            continue;
        }

        let upper: Segment | null = null;
        let lower: Segment | null = null;

        for (const child of horizontals)
        {
            const middle = Math.round((child.box.y0 + child.box.y1) / 2);
            const across = child.box.x0 - end;
            const away = Math.abs(middle - level);

            if (child === parent || across < 3 || across > reach || away < 6 || away > drop)
            {
                continue;
            }

            if (!hasInkNear(Math.round(child.box.x0 + 0.707 * (end - child.box.x0)), Math.round(level + 0.707 * (middle - level))))
            {
                continue;
            }

            if (middle < level)
            {
                upper = upper === null || child.box.y0 > upper.box.y0 ? child : upper;
            }
            else
            {
                lower = lower === null || child.box.y0 < lower.box.y0 ? child : lower;
            }
        }

        if (upper === null || lower === null)
        {
            continue;
        }

        highest++;
        verticals.push({ id: `v${highest}`, orientation: "vertical", box: { x0: end - 1, y0: upper.box.y0, x1: end + 1, y1: lower.box.y1 } });
        upper.box.x0 = end - 1;
        lower.box.x0 = end - 1;
        squared += 2;
    }

    return squared;
}
