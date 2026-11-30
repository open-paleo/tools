/**
 * Branches drawn as outlined bars. A time tree may draw each lineage as a bar with a dark
 * outline, filled with color where there are fossils and left white where there are none,
 * from its node to its tip. Its two long sides are then two lines side by side, and the tree
 * is read with every branch twice. Such a bar is redrawn as one line along its middle.
 */

import type { Box, Mask, RgbaImage } from "./types.ts";
import { findConnectedComponents } from "./raster.ts";

/**
 * What redrawing the outlined bars did.
 */
export type OutlinedBarResult = {
    /**
     * The image with each bar as a line; the given image when it has none.
     */
    image: RgbaImage;

    /**
     * Number of bars redrawn.
     */
    bars: number;
};

/**
 * Fewest outlined bars for a figure to be drawn with them.
 */
const fewestBars = 10;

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

/**
 * Redraws branches drawn as outlined bars, each as one line. The image is turned so that the
 * root is on the left, and the bars lie level.
 *
 * A bar is two thin level lines one over the other, begun and ended together, with an
 * upright closing each end, between six and forty pixels apart, three times as long as
 * that or more, and with little ink between them. Two sister branches are as close and as
 * long, and nothing closes their far end; a clade's box is taller; a cell of a stage chart
 * holds lettering (Martinez 2017, seventeen lineages drawn so, read as thirty-one tips).
 *
 * The bar is painted out from just inside its near end to its far end, and a line drawn
 * along its middle. Its near end is left: the node's own line may stand there. Nothing is
 * done unless the figure draws its lineages so, ten such bars and half of them long.
 *
 * @param image - Image, turned so that the root is on the left.
 * @param threshold - Luminance below which a pixel is ink.
 * @returns The image and the number of bars redrawn.
 */
export function drawOutlinedBranches(image: RgbaImage, threshold: number): OutlinedBarResult
{
    const { width, height, data } = image;
    const dark: Mask = { width, height, data: new Uint8Array(width * height) };

    for (let index = 0; index < width * height; index++)
    {
        const offset = 4 * index;

        dark.data[index] = 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2] < threshold ? 1 : 0;
    }

    // The long level runs of ink, and of those the thin ones: lines, not bars or bands.
    const shortest = Math.max(24, Math.round(Math.min(width, height) / 40));
    const runs: Mask = { width, height, data: new Uint8Array(width * height) };

    for (let y = 0; y < height; y++)
    {
        let start = -1;

        for (let x = 0; x <= width; x++)
        {
            const on = x < width && dark.data[y * width + x] === 1;

            if (on && start < 0)
            {
                start = x;
            }
            else if (!on && start >= 0)
            {
                if (x - start >= shortest)
                {
                    runs.data.fill(1, y * width + start, y * width + x);
                }

                start = -1;
            }
        }
    }

    const lines = new Array<Box>();

    for (const component of findConnectedComponents(runs).components)
    {
        if (component.box.y1 - component.box.y0 <= 6)
        {
            lines.push(component.box);
        }
    }

    // Where an upright of ink closes the two lines at a place: a column near it that is
    // ink all the way from one line to the other, or -1.
    function findClosing(x: number, top: number, bottom: number): number
    {
        for (let column = Math.max(0, x - 4); column <= Math.min(width - 1, x + 4); column++)
        {
            let inked = 0;

            for (let y = top; y < bottom; y++)
            {
                inked += dark.data[y * width + column];
            }

            if (10 * inked >= 9 * (bottom - top))
            {
                return column;
            }
        }

        return -1;
    }

    const bars = new Array<Box>();
    const breadths = new Array<number>();

    for (const upper of lines)
    {
        for (const lower of lines)
        {
            const between = lower.y0 - upper.y1;
            const from = Math.max(upper.x0, lower.x0);
            const to = Math.min(upper.x1, lower.x1);

            if (between < 6 || between > 40 || to - from < 3 * between || Math.abs(upper.x0 - lower.x0) > between || Math.abs(upper.x1 - lower.x1) > between)
            {
                continue;
            }

            const farEnd = findClosing(to - 1, upper.y1, lower.y0);

            if (findClosing(from, upper.y1, lower.y0) < 0 || farEnd < 0)
            {
                continue;
            }

            // Little ink within: a divider or two across it, where its fill changes.
            let inked = 0;

            for (let y = upper.y1; y < lower.y0; y++)
            {
                for (let x = from + 5; x < to - 5; x++)
                {
                    inked += dark.data[y * width + x];
                }
            }

            if (10 * inked <= between * (to - from - 10))
            {
                // The far end is the bar's own where the upright that closes it is no
                // taller than the bar. One that runs on above or below is the line of the
                // next node, set hard against the bar's end, and the bar stops short of it.
                const above = upper.y0 - 4;
                const below = lower.y1 + 3;
                const joined = (above >= 0 && dark.data[above * width + farEnd] === 1) || (below < height && dark.data[below * width + farEnd] === 1);

                bars.push({ x0: from, y0: upper.y0, x1: joined ? farEnd - 2 : to, y1: lower.y1 });
                breadths.push(Math.max(2, upper.y1 - upper.y0));
            }
        }
    }

    // The figure draws its lineages so: ten bars or more, half of them five times as long
    // as broad. The outlined box of a tip's range is a bar as well, short and on the end
    // of a branch that is a line, and is read by other means; redrawn here, the sixty-two
    // names of Boyd 2015 fell to thirty, in four trees.
    const lengths = new Array<number>();

    for (const bar of bars)
    {
        lengths.push((bar.x1 - bar.x0) / (bar.y1 - bar.y0));
    }

    lengths.sort(compareNumbers);

    if (bars.length < fewestBars || lengths[Math.floor(lengths.length / 2)] < 5)
    {
        return { image, bars: 0 };
    }

    const drawn = new Uint8ClampedArray(data);

    function paint(x0: number, y0: number, x1: number, y1: number, value: number): void
    {
        for (let y = Math.max(0, y0); y < Math.min(height, y1); y++)
        {
            for (let x = Math.max(0, x0); x < Math.min(width, x1); x++)
            {
                const offset = 4 * (y * width + x);

                drawn[offset] = value;
                drawn[offset + 1] = value;
                drawn[offset + 2] = value;
                drawn[offset + 3] = 255;
            }
        }
    }

    for (let index = 0; index < bars.length; index++)
    {
        const bar = bars[index];
        const middle = Math.round((bar.y0 + bar.y1 - 1) / 2);
        const half = Math.floor(breadths[index] / 2);

        paint(bar.x0 + 5, bar.y0 - 1, bar.x1, bar.y1 + 1, 255);
        paint(bar.x0, middle - half, bar.x1 + 3, middle - half + breadths[index], 0);
    }

    return { image: { width, height, data: drawn }, bars: bars.length };
}
