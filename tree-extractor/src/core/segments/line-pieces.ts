/**
 * The pieces of ink that are lines by their shape, and the heights of the runs they are
 * measured by.
 */

import type { Box, Mask } from "../types.ts";

/**
 * Measures, column by column, the ink that is one with a horizontal run: its own rows and
 * whatever joins them without a break, within a window. Letters printed just above a branch,
 * clear of it, are not part of its thickness; counted, they cut the branch for the width of
 * the name (Fonseca 2024's "Marginocephalia", set on its own stem).
 *
 * @param ink - All ink.
 * @param box - Box of the run.
 * @param window - How far above and below the run to follow joined ink.
 * @returns Joined ink height in each column of the box.
 */
export function measureJoinedHeights(ink: Mask, box: Box, window: number): Array<number>
{
    const heights = new Array<number>();
    const top = Math.max(0, box.y0 - window);
    const bottom = Math.min(ink.height, box.y1 + window);

    for (let x = box.x0; x < box.x1; x++)
    {
        let first = -1;
        let last = -1;

        for (let y = box.y0; y < box.y1; y++)
        {
            if (ink.data[y * ink.width + x] === 1)
            {
                first = first < 0 ? y : first;
                last = y;
            }
        }

        if (first < 0)
        {
            heights.push(0);
            continue;
        }

        while (first > top && ink.data[(first - 1) * ink.width + x] === 1)
        {
            first--;
        }

        while (last + 1 < bottom && ink.data[(last + 1) * ink.width + x] === 1)
        {
            last++;
        }

        heights.push(last - first + 1);
    }

    return heights;
}

/**
 * Measures, for each column of a component, how tall the dark ink is through that column.
 *
 * @param ink - All dark pixels of the image.
 * @param box - Component box in the run mask.
 * @param window - How far above and below the box to look.
 * @returns Ink height per column.
 */
export function measureColumnHeights(ink: Mask, box: Box, window: number): Array<number>
{
    const heights = new Array<number>();
    const top = Math.max(0, box.y0 - window);
    const bottom = Math.min(ink.height, box.y1 + window);

    for (let x = box.x0; x < box.x1; x++)
    {
        let count = 0;

        for (let y = top; y < bottom; y++)
        {
            count += ink.data[y * ink.width + x];
        }

        heights.push(count);
    }

    return heights;
}

/**
 * Splits a horizontal component into stretches of line and stretches of something taller, and
 * keeps the line. A stretch counts as taller once three columns running exceed the limit. A
 * label touching its branch, or the run of touching letters inside a bold word, is glyph-high
 * and uneven; a range bar is taller than the line but even, and is kept as line.
 *
 * @param heights - Ink height per column of the component.
 * @param box - Component box.
 * @param limit - Ink height above which a column is not line.
 * @param minRun - Shortest piece worth keeping.
 * @returns Pieces of the component that are line.
 */
export function findLinePieces(heights: Array<number>, box: Box, limit: number, minRun: number): Array<Box>
{
    const pieces = new Array<Box>();
    let start = 0;
    let thickState = heights.length > 0 && heights[0] > limit;
    let streak = 0;

    for (let index = 1; index <= heights.length; index++)
    {
        const thick = index < heights.length && heights[index] > limit;

        if (index < heights.length && thick === thickState)
        {
            streak = 0;
            continue;
        }

        streak++;

        if (index < heights.length && streak < 3)
        {
            continue;
        }

        const end = index < heights.length ? index - streak + 1 : index;
        keepIfLine(heights, box, start, end, thickState, minRun, pieces);
        start = end;
        thickState = thick;
        streak = 0;
    }

    return pieces;
}

/**
 * Appends a stretch to the pieces when it is line: thin and long enough, or thick but even.
 *
 * @param heights - Ink height per column of the component.
 * @param box - Component box.
 * @param start - First column of the stretch.
 * @param end - Column after the stretch.
 * @param thick - Whether the stretch is above the limit.
 * @param minRun - Shortest thin piece worth keeping.
 * @param pieces - Receives the piece.
 */
function keepIfLine(heights: Array<number>, box: Box, start: number, end: number, thick: boolean, minRun: number, pieces: Array<Box>): void
{
    if (end - start < 1)
    {
        return;
    }

    if (thick)
    {
        let lowest = Infinity;
        let highest = 0;

        for (let index = start; index < end; index++)
        {
            lowest = Math.min(lowest, heights[index]);
            highest = Math.max(highest, heights[index]);
        }

        if (highest - lowest > 2)
        {
            return;
        }
    }
    else if (end - start < minRun)
    {
        return;
    }

    pieces.push({ x0: box.x0 + start, y0: box.y0, x1: box.x0 + end, y1: box.y1 });
}

/**
 * Whether a line runs unbroken on a horizontal piece's rows across a text row and a little
 * past it on both sides: line ink in nearly every column.
 *
 * @param lineArt - Line ink, without glyphs.
 * @param box - Horizontal piece, which gives the rows.
 * @param row - Text row.
 * @param beyond - How far past the row on each side the line must run.
 * @returns True when the line passes under the row.
 */
export function hasLineAcross(lineArt: Mask, box: Box, row: Box, beyond: number): boolean
{
    const x0 = Math.max(0, row.x0 - beyond);
    const x1 = Math.min(lineArt.width, row.x1 + beyond);
    let filled = 0;

    for (let x = x0; x < x1; x++)
    {
        let inked = 0;

        for (let y = box.y0; y < box.y1; y++)
        {
            inked += lineArt.data[y * lineArt.width + x];
        }

        if (inked >= 1)
        {
            filled++;
        }
    }

    return x1 > x0 && filled >= 0.95 * (x1 - x0);
}

/**
 * Fits a box to the rows its ink fills: the rows in which ink covers nine tenths of the box's
 * width.
 *
 * @param mask - Mask.
 * @param box - Box.
 * @returns The box with those rows, or null when there are none.
 */
export function fitToInkRows(mask: Mask, box: Box): Box | null
{
    let y0 = -1;
    let y1 = -1;

    for (let y = Math.max(0, box.y0); y < Math.min(mask.height, box.y1); y++)
    {
        let set = 0;

        for (let x = Math.max(0, box.x0); x < Math.min(mask.width, box.x1); x++)
        {
            set += mask.data[y * mask.width + x];
        }

        if (set >= 0.9 * (box.x1 - box.x0))
        {
            y0 = y0 < 0 ? y : y0;
            y1 = y + 1;
        }
    }

    return y0 < 0 ? null : { x0: box.x0, y0, x1: box.x1, y1 };
}

/**
 * Measures the share of a box that is set in a mask.
 *
 * @param mask - Mask.
 * @param box - Box.
 * @returns The share, 0 for an empty box.
 */
export function measureMaskShare(mask: Mask, box: Box): number
{
    let set = 0;

    for (let y = Math.max(0, box.y0); y < Math.min(mask.height, box.y1); y++)
    {
        for (let x = Math.max(0, box.x0); x < Math.min(mask.width, box.x1); x++)
        {
            set += mask.data[y * mask.width + x];
        }
    }

    const area = (box.x1 - box.x0) * (box.y1 - box.y0);

    return area <= 0 ? 0 : set / area;
}

/**
 * Orders boxes by left edge.
 *
 * @param left - First box.
 * @param right - Second box.
 * @returns Negative when the first is further left.
 */
export function compareLeftEdges(left: Box, right: Box): number
{
    return left.x0 - right.x0;
}

/**
 * Orders boxes by top edge.
 *
 * @param left - First box.
 * @param right - Second box.
 * @returns Negative when the first is higher.
 */
export function compareTopEdges(left: Box, right: Box): number
{
    return left.y0 - right.y0;
}
