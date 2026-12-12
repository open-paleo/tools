/**
 * Uprights that jog sideways between two nodes, and the short connectors between the
 * lines of nodes that stand close.
 */

import type { Box, Mask, Segment } from "../types.ts";
import { compareNumbers } from "../raster.ts";

/**
 * The two verticals a jogged vertical is made of, and the connector between them.
 */
export type JogSplit = {
    /**
     * The verticals, with each jogged one replaced by its two parts.
     */
    verticals: Array<Segment>;

    /**
     * A connector at each jog, spanning both parts, as a short connector does.
     */
    connectors: Array<Segment>;
};

/**
 * Finds the column a vertical's line stands in on one row: the middle of its ink, or null on
 * a row where a branch crosses and the ink is wider than a line.
 *
 * @param lineArt - Line ink.
 * @param box - Box of the vertical.
 * @param y - Row.
 * @param widest - Widest ink that is still the line alone.
 * @returns The line's middle on that row, or null.
 */
function findLineMiddle(lineArt: Mask, box: Box, y: number, widest: number): number | null
{
    let first = -1;
    let last = -1;

    for (let x = box.x0; x < box.x1; x++)
    {
        if (lineArt.data[y * lineArt.width + x] === 1)
        {
            first = first < 0 ? x : first;
            last = x;
        }
    }

    return first < 0 || last - first + 1 > widest ? null : (first + last) / 2;
}

/**
 * Whether a row is ink all the way from one column to another.
 *
 * @param ink - Dark ink.
 * @param from - First column.
 * @param to - Last column.
 * @param y - The row.
 * @returns Whether every pixel between is set.
 */
function isInkedAcross(ink: Mask, from: number, to: number, y: number): boolean
{
    for (let x = from; x <= to; x++)
    {
        if (ink.data[y * ink.width + x] !== 1)
        {
            return false;
        }
    }

    return true;
}

/**
 * Finds how far down one line runs beside another: the row after the last in which it has
 * ink and there is white between the two.
 *
 * @param ink - Dark ink with no gap closed.
 * @param upper - Column of the first line's middle.
 * @param lower - Column of the second line's middle, to the right.
 * @param from - Row to begin at.
 * @param to - Row to stop before.
 * @returns The row the first line ends at, or the row begun at when it does not run on.
 */
function findSideBySideFoot(ink: Mask, upper: number, lower: number, from: number, to: number): number
{
    let foot = from;

    for (let y = from; y < to; y++)
    {
        let white = false;

        for (let x = upper + 1; x < lower; x++)
        {
            white = white || ink.data[y * ink.width + x] !== 1;
        }

        if (ink.data[y * ink.width + upper] !== 1 || !white)
        {
            break;
        }

        foot = y + 1;
    }

    return foot;
}

/**
 * Splits a vertical that is two verticals standing end to end, a line width apart. In a
 * pectinate tree drawn tightly, the step from one node to the next can be as short as the
 * line is thick: the two nodes' verticals then make one line with a jog in it, and the trace
 * reads one node with the children of both (Alarcon-Munoz 2023, where Gilmoreosaurus joined
 * the node above its own). A jog is told from a scan's slant by being a step: the line stands
 * in one column above a row and in another below it, steadily on each side, and a branch
 * leaves to the right at that row.
 *
 * @param verticals - Vertical segments.
 * @param horizontals - Horizontal segments.
 * @param lineArt - Line ink.
 * @param thickness - Line thickness.
 * @param shortest - Shortest part worth splitting off.
 * @param drawnInk - Dark ink with no gap closed, in which two lines side by side stay two.
 * @returns The verticals with jogged ones split, and a connector for each jog.
 */
export function splitJoggedVerticals(verticals: Array<Segment>, horizontals: Array<Segment>, lineArt: Mask, thickness: number, shortest: number, drawnInk: Mask = lineArt): JogSplit
{
    const result: JogSplit = { verticals: [], connectors: [] };
    const widest = Math.max(2, Math.round(thickness) + 1);
    const step = Math.max(1.5, 0.75 * thickness);

    for (const vertical of verticals)
    {
        const { box } = vertical;
        const width = box.x1 - box.x0;
        let jogY = -1;
        let upper = 0;
        let lower = 0;
        let sideBySide = false;

        if (width > thickness + 1 && width <= 3 * thickness + 2 && box.y1 - box.y0 >= 2 * shortest)
        {
            const middles = new Array<number | null>();

            let broadRows = 0;

            for (let y = box.y0; y < box.y1; y++)
            {
                const middle = findLineMiddle(lineArt, box, y, widest);
                middles.push(middle);
                broadRows += middle === null ? 1 : 0;
            }

            sideBySide = width > 2 * thickness + 1 && broadRows >= shortest;

            // Try each row as the jog: every row above must stand in one column and every row
            // below in another, a step to the right apart, but for the row or two of the jog.
            for (let row = shortest; row <= middles.length - shortest && jogY < 0; row++)
            {
                const above = new Array<number>();
                const below = new Array<number>();

                for (let index = 0; index < middles.length; index++)
                {
                    const middle = middles[index];

                    if (middle !== null && Math.abs(index - row) > 1)
                    {
                        (index < row ? above : below).push(middle);
                    }
                }

                if (above.length < shortest / 2 || below.length < shortest / 2)
                {
                    continue;
                }

                above.sort(compareNumbers);
                below.sort(compareNumbers);
                const steady = above[above.length - 1] - above[0] <= 1 && below[below.length - 1] - below[0] <= 1;

                if (steady && below[0] - above[above.length - 1] >= step)
                {
                    jogY = box.y0 + row;
                    upper = above[Math.floor(above.length / 2)];
                    lower = below[Math.floor(below.length / 2)];
                }
            }
        }

        let branchLeaves = false;
        let stemBelow = false;

        for (const horizontal of horizontals)
        {
            const y = (horizontal.box.y0 + horizontal.box.y1) / 2;
            branchLeaves = branchLeaves || (jogY >= 0 && Math.abs(y - jogY) <= thickness + 2 && horizontal.box.x0 <= box.x1 + thickness && horizontal.box.x1 > box.x1 + shortest);

            // The stem arrives from the left; the part above the jog is the earlier node and
            // should be the one it reaches.
            const arrives = horizontal.box.x0 < box.x0 - shortest && horizontal.box.x1 >= box.x0 - thickness && horizontal.box.x1 <= box.x1 + thickness;
            stemBelow = stemBelow || (arrives && y > jogY + thickness + 2 && y < box.y1);
        }

        // Where two lines run side by side over a stretch of a vertical broad enough for them
        // and the stem comes in below the jog, the upper line goes on down past the jog beside
        // the lower: a staircase, taken apart after tracing by its branches (Rauhut 2019).
        if (jogY < 0 || !branchLeaves || (sideBySide && stemBelow))
        {
            result.verticals.push(vertical);
            continue;
        }

        const half = Math.max(1, Math.round(thickness / 2));
        const top: Box = { x0: Math.round(upper - thickness / 2), y0: box.y0, x1: Math.round(upper + thickness / 2) + 1, y1: jogY };
        const bottom: Box = { x0: Math.round(lower - thickness / 2), y0: jogY, x1: Math.round(lower + thickness / 2) + 1, y1: box.y1 };

        // The upper line may run on beside the lower with a hairline of white between, and
        // step into it further down: it then ends at that step, where the line before can
        // still step into it below the lower one's top (Novas 2012, a node line cut 56 pixels
        // short lost the step into it and with it its tip).
        const foot = findSideBySideFoot(drawnInk, Math.round(upper), Math.round(lower), jogY, box.y1);
        let stepY = jogY;
        let stepX = top.x0;
        let stepEnd = bottom.x1;

        // A step is as thick as a line and the upper line ends at it: a disc drawn where the
        // two meet is a node's mark, and the line was read rightly without this (Foth 2017).
        let stepRows = 0;

        while (foot + stepRows < box.y1 && stepRows <= thickness + 2 && isInkedAcross(drawnInk, Math.round(upper), Math.round(lower), foot + stepRows))
        {
            stepRows++;
        }

        const ends = foot + stepRows + 1 >= drawnInk.height || drawnInk.data[(foot + stepRows + 1) * drawnInk.width + Math.round(upper)] !== 1;

        if (foot > jogY + thickness && stepRows >= 1 && stepRows <= thickness + 2 && ends)
        {
            // The step is the rows after the foot; it runs between the two lines' middles,
            // clear of the lines that stand as close on either side.
            stepY = Math.min(box.y1 - half - 1, foot + half);
            top.y1 = stepY + half + 1;
            stepX = Math.round(upper);
            stepEnd = Math.round(lower) + 1;
        }

        result.verticals.push({ id: vertical.id, orientation: "vertical", box: top });
        result.verticals.push({ id: `${vertical.id}j`, orientation: "vertical", box: bottom });
        result.connectors.push({ id: `${vertical.id}c`, orientation: "horizontal", box: { x0: stepX, y0: stepY - half, x1: stepEnd, y1: stepY + half + 1 } });
    }

    return result;
}

/**
 * Finds the short horizontal pieces that join one vertical to the next in a pectinate tree,
 * where the steps between successive nodes are shorter than the shortest run that counts as a
 * line. For each pair of verticals a few pixels apart whose spans overlap, the rows between them
 * are checked for ink running from one to the other; such a row is a branch from the left
 * vertical to the right one.
 *
 * @param lineInk - Line ink mask.
 * @param verticals - Vertical segments.
 * @param horizontals - Horizontal segments already found.
 * @param maxGap - Largest gap between the verticals' edges to look across.
 * @param thickness - Line thickness in pixels.
 * @param nextId - First identifier number to use.
 * @param stepsOnly - Whether to keep only the step of a staircase: a connector at one end of
 *   the left vertical, to a right vertical that no branch arrives at. The wider search finds
 *   ink between any two close verticals, which on most figures is something else.
 * @param bareGap - Largest gap to look across from a vertical that a branch arrives at and
 *   none leaves, where steps are kept only: such a riser has nowhere to go but the step.
 * @param broadGap - Largest gap to look across between two verticals each as broad as a
 *   line of the drawing, where steps are kept only.
 * @param fullInk - Ink to look in across a gap wider than maxGap: a step that long and no
 *   longer may be no run of the line ink.
 * @returns The connectors as horizontal segments.
 */
export function findShortConnectors(lineInk: Mask, verticals: Array<Segment>, horizontals: Array<Segment>, maxGap: number, thickness: number, nextId: number, stepsOnly = false, bareGap = maxGap, broadGap = maxGap, fullInk: Mask = lineInk): Array<Segment>
{
    const { width, data } = lineInk;
    const found = new Array<Segment>();
    let id = nextId;

    // A row already covered by a horizontal segment between the two verticals is that
    // segment's own business: a branch passing through, not a missing connector.
    function isCovered(x0: number, x1: number, y: number): boolean
    {
        for (const segment of horizontals)
        {
            const { box } = segment;

            if (box.x0 <= x0 + 1 && box.x1 >= x1 - 1 && y >= box.y0 - 1 && y < box.y1 + 1)
            {
                return true;
            }
        }

        return false;
    }

    // Whether a branch arrives at a vertical from the left: its stem.
    function hasStem(vertical: Segment): boolean
    {
        const reach = thickness + 2;

        for (const segment of horizontals)
        {
            const { box } = segment;

            if (box.x0 < vertical.box.x0 - reach && box.x1 >= vertical.box.x0 - 1 && box.x1 <= vertical.box.x1 + reach && box.y1 > vertical.box.y0 - reach && box.y0 < vertical.box.y1 + reach)
            {
                return true;
            }
        }

        return false;
    }

    // Whether a branch leaves a vertical to the right.
    function hasChild(vertical: Segment): boolean
    {
        const reach = thickness + 2;

        for (const segment of horizontals)
        {
            const { box } = segment;

            if (box.x0 >= vertical.box.x0 - reach && box.x0 <= vertical.box.x1 + 2 && box.x1 > vertical.box.x1 + thickness && box.y1 > vertical.box.y0 - 2 && box.y0 < vertical.box.y1 + 2)
            {
                return true;
            }
        }

        return false;
    }

    // Whether another vertical stands between two over rows they share.
    function hasLineBetween(left: Segment, right: Segment, top: number, bottom: number): boolean
    {
        for (const other of verticals)
        {
            const middle = (other.box.x0 + other.box.x1) / 2;

            if (other !== left && other !== right && middle > left.box.x1 - 1 && middle < right.box.x0 + 1 && other.box.y0 < bottom && other.box.y1 > top)
            {
                return true;
            }
        }

        return false;
    }

    for (const left of verticals)
    {
        // A riser with a stem and no branch of its own is looked across further: its two
        // ends lead on by steps or not at all (Hendrickx 2024, a step of 15 pixels). Across
        // any other vertical a wider gap joined strokes that are no step, and cost five
        // figures names.
        const bare = stepsOnly && bareGap > maxGap && hasStem(left) && !hasChild(left);

        for (const right of verticals)
        {
            const gap = right.box.x0 - left.box.x1;

            // Two verticals as broad as the drawing's lines are lines of it, and may stand a
            // line's width apart (Hendrickx 2024: four nested nodes, each stepping into the
            // next across 5 or 6 pixels). Thinner strokes that close are hatching or the
            // sides of a box (Brusatte 2010, strokes 4 pixels broad where lines are 7).
            const broad = stepsOnly && Math.min(left.box.x1 - left.box.x0, right.box.x1 - right.box.x0) >= 0.75 * thickness;
            const limit = Math.max(maxGap, bare ? bareGap : 0, broad ? broadGap : 0);

            // Two such lines may also stand so close that their boxes touch, with a hairline
            // of white between them where they run side by side and none at the step (Novas
            // 2012, node lines 5 pixels apart). The ink is then looked at two pixels to each
            // side of where they meet.
            const touching = broad && gap < 1 && gap >= -2 && right.box.x0 > left.box.x0 + 2;

            if (left === right || (gap < 1 && !touching) || gap > limit || (stepsOnly && hasStem(right)))
            {
                continue;
            }

            const top = Math.max(left.box.y0, right.box.y0);
            const bottom = Math.min(left.box.y1, right.box.y1);

            // A third line standing between the two is what each steps into.
            if (bottom - top < thickness || (stepsOnly && hasLineBetween(left, right, top, bottom)))
            {
                continue;
            }

            // Lines of the tree, not strokes of a letter or the sides of a small shape.
            const slight = Math.min(left.box.y1 - left.box.y0, right.box.y1 - right.box.y0) < 5 * thickness
                || Math.max(left.box.x1 - left.box.x0, right.box.x1 - right.box.x0) > 2 * thickness + 1;

            if (stepsOnly && slight)
            {
                continue;
            }

            const between = new Array<Segment>();
            let runStart = -1;

            for (let y = top; y <= bottom; y++)
            {
                let inked = y < bottom;

                for (let x = touching ? left.box.x1 - 2 : left.box.x1; x < (touching ? right.box.x0 + 2 : right.box.x0) && inked; x++)
                {
                    inked = (gap > maxGap || touching ? fullInk.data : data)[y * width + x] === 1;
                }

                if (inked && runStart < 0)
                {
                    runStart = y;
                }
                else if (!inked && runStart >= 0)
                {
                    const half = Math.max(1, Math.round(thickness / 2));
                    const center = Math.round((runStart + y - 1) / 2);

                    // The gap may have closed along the stretch where the two run side by side,
                    // so the join is taken to be at an end when its ink reaches one.
                    // The right vertical goes on past that end, as the next step of a staircase
                    // does; two strokes side by side over the same height are hatching.
                    const atTop = runStart - left.box.y0 <= thickness + 1 && right.box.y0 < left.box.y0 - thickness && right.box.y1 < left.box.y1 - thickness;
                    const atBottom = left.box.y1 - y <= thickness + 1 && right.box.y1 > left.box.y1 + thickness && right.box.y0 > left.box.y0 + thickness;
                    const atEnd = atTop || atBottom;

                    if (!isCovered(left.box.x1, right.box.x0, center) && (!stepsOnly || atEnd))
                    {
                        // Between two lines that touch, the step runs from one's middle to the
                        // other's: a third may stand as close on either side.
                        const from = touching ? Math.round((left.box.x0 + left.box.x1) / 2) : left.box.x0;
                        const to = touching ? Math.round((right.box.x0 + right.box.x1) / 2) + 1 : right.box.x1;

                        between.push({ id: "", orientation: "horizontal", box: { x0: from, y0: center - half, x1: to, y1: center + half + 1 } });
                    }

                    runStart = -1;
                }
            }

            // Two joins between one pair are the top and bottom of a closed shape.
            if (stepsOnly && between.length !== 1)
            {
                continue;
            }

            for (const connector of between)
            {
                connector.id = `h${id++}`;
                found.push(connector);
            }
        }
    }

    return found;
}
