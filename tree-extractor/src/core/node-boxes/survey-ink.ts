/**
 * The inks of a figure that a survey for boxes works from.
 */

import type { RgbaImage } from "../types.ts";

/**
 * Darkest a line or a letter is, as a luminance.
 */
export const darkest = 90;

/**
 * Luminance below which a pixel is dark whatever its color.
 */
export const darkestTinted = 45;

/**
 * Largest difference between the channels of a dark pixel.
 */
export const darkChroma = 60;

/**
 * Largest difference in color, summed over the channels, between neighbors of one box.
 */
export const sameColor = 48;

/**
 * Builds the summed-area table of a mask, one row and one column larger than it.
 *
 * @param mask - Zeros and ones.
 * @param width - Mask width.
 * @param height - Mask height.
 * @returns The table.
 */
export function sumMask(mask: Uint8Array, width: number, height: number): Int32Array
{
    const table = new Int32Array((width + 1) * (height + 1));

    for (let y = 0; y < height; y++)
    {
        let row = 0;

        for (let x = 0; x < width; x++)
        {
            row += mask[y * width + x];
            table[(y + 1) * (width + 1) + x + 1] = table[y * (width + 1) + x + 1] + row;
        }
    }

    return table;
}

/**
 * Sums a table over a rectangle, clipped to the mask.
 *
 * @param table - Summed-area table.
 * @param width - Mask width.
 * @param height - Mask height.
 * @param x0 - Left, inclusive.
 * @param y0 - Top, inclusive.
 * @param x1 - Right, exclusive.
 * @param y1 - Bottom, exclusive.
 * @returns The sum.
 */
export function sumOver(table: Int32Array, width: number, height: number, x0: number, y0: number, x1: number, y1: number): number
{
    const left = Math.max(0, x0);
    const top = Math.max(0, y0);
    const right = Math.min(width, x1);
    const bottom = Math.min(height, y1);

    if (right <= left || bottom <= top)
    {
        return 0;
    }

    const stride = width + 1;

    return table[bottom * stride + right] - table[top * stride + right] - table[bottom * stride + left] + table[top * stride + left];
}

/**
 * Keeps the parts of a mask that a square of a given size fits in.
 *
 * @param mask - Zeros and ones.
 * @param width - Mask width.
 * @param height - Mask height.
 * @param size - Side of the square.
 * @returns The opened mask.
 */
export function openMask(mask: Uint8Array, width: number, height: number, size: number): Uint8Array
{
    const table = sumMask(mask, width, height);
    const anchors = new Uint8Array(width * height);

    for (let y = 0; y + size <= height; y++)
    {
        for (let x = 0; x + size <= width; x++)
        {
            anchors[y * width + x] = sumOver(table, width, height, x, y, x + size, y + size) === size * size ? 1 : 0;
        }
    }

    const anchorTable = sumMask(anchors, width, height);
    const opened = new Uint8Array(width * height);

    for (let y = 0; y < height; y++)
    {
        for (let x = 0; x < width; x++)
        {
            opened[y * width + x] = sumOver(anchorTable, width, height, x - size + 1, y - size + 1, x + 1, y + 1) > 0 ? 1 : 0;
        }
    }

    return opened;
}

/**
 * The inks of a figure that a survey for boxes works from, and what is the same whether
 * the usual discs are looked for or the small ones: made once for both surveys.
 */
export type SurveyInk = {
    /**
     * Dark pixels: lines and lettering.
     */
    dark: Uint8Array;

    /**
     * Pixels of color that are not dark.
     */
    colored: Uint8Array;

    /**
     * Dark or colored.
     */
    solid: Uint8Array;

    /**
     * Pixels of plain bars, level strips of one color with no outline.
     */
    plain: Uint8Array;

    /**
     * Side of the square a box is at least as thick as.
     */
    size: number;

    /**
     * The solid ink that such a square fits in.
     */
    opened: Uint8Array;

    /**
     * Summed-area table of the dark ink.
     */
    darkTable: Int32Array;

    /**
     * Summed-area table of the solid ink.
     */
    solidTable: Int32Array;
};

/**
 * Makes the inks a survey for boxes works from.
 *
 * @param image - The figure.
 * @returns The inks.
 */
export function prepareSurveyInk(image: RgbaImage): SurveyInk
{
    const { width, height, data } = image;
    const count = width * height;
    const dark = new Uint8Array(count);
    const colored = new Uint8Array(count);
    const solid = new Uint8Array(count);

    for (let index = 0; index < count; index++)
    {
        const offset = 4 * index;
        const red = data[offset];
        const green = data[offset + 1];
        const blue = data[offset + 2];
        const luminance = 0.299 * red + 0.587 * green + 0.114 * blue;
        const chroma = Math.max(red, green, blue) - Math.min(red, green, blue);

        // Dark and nearly neutral, or very dark whatever its hue: a line drawn over a bar of
        // color comes out navy, and is a line still (Sallam 2018, lines of 0, 0, 99).
        dark[index] = luminance < darkest && (chroma < darkChroma || luminance < darkestTinted) ? 1 : 0;
        colored[index] = dark[index] === 0 && (luminance < 235 || chroma > 20) ? 1 : 0;
        solid[index] = dark[index] | colored[index];
    }

    // A box is as thick as a letter is tall and more; the bars of an age's uncertainty and
    // the lines are thinner than that.
    const size = Math.max(12, Math.round(0.012 * Math.min(width, height)));

    // A plain bar: a level strip of one color with no outline, laid behind the drawing for
    // the uncertainty of a node's age. It may be as thick as the opening square, and a pie
    // with such a bar across it is then no circle (Sallam 2018). Strips of one color at
    // least three squares long and at most a square and a half thick, with no dark ink on
    // both edges, are found row by row and left out of the solid ink.
    const plain = new Uint8Array(count);

    function isSameAt(first: number, second: number): boolean
    {
        return Math.abs(data[4 * first] - data[4 * second]) + Math.abs(data[4 * first + 1] - data[4 * second + 1]) + Math.abs(data[4 * first + 2] - data[4 * second + 2]) <= sameColor;
    }

    for (let y = 0; y < height; y++)
    {
        let runStart = -1;

        for (let x = 0; x <= width; x++)
        {
            const index = y * width + x;
            const chroma = x < width ? Math.max(data[4 * index], data[4 * index + 1], data[4 * index + 2]) - Math.min(data[4 * index], data[4 * index + 1], data[4 * index + 2]) : 0;
            const on = x < width && colored[index] === 1 && chroma >= 25 && (runStart < 0 || isSameAt(index, y * width + runStart));

            if (on && runStart < 0)
            {
                runStart = x;
            }
            else if (!on && runStart >= 0)
            {
                if (x - runStart >= 3 * size)
                {
                    // Its thickness and its edges, at a few places along it.
                    let thin = 0;
                    let bare = 0;
                    let sampled = 0;

                    for (let at = runStart + 2; at < x - 2; at += Math.max(4, Math.round(size / 2)))
                    {
                        let top = y;
                        let bottom = y;

                        while (top > 0 && y - top <= 2 * size && isSameAt((top - 1) * width + at, y * width + at))
                        {
                            top--;
                        }

                        while (bottom < height - 1 && bottom - y <= 2 * size && isSameAt((bottom + 1) * width + at, y * width + at))
                        {
                            bottom++;
                        }

                        const above = top > 1 && (dark[(top - 1) * width + at] === 1 || dark[(top - 2) * width + at] === 1);
                        const below = bottom < height - 2 && (dark[(bottom + 1) * width + at] === 1 || dark[(bottom + 2) * width + at] === 1);

                        sampled++;
                        thin += bottom - top + 1 <= 1.5 * size ? 1 : 0;
                        bare += above && below ? 0 : 1;
                    }

                    if (sampled > 0 && 5 * thin >= 4 * sampled && 5 * bare >= 4 * sampled)
                    {
                        plain.fill(1, y * width + runStart, y * width + x);
                    }
                }

                runStart = on ? x : -1;
            }
        }
    }

    return { dark, colored, solid, plain, size, opened: openMask(solid, width, height, size), darkTable: sumMask(dark, width, height), solidTable: sumMask(solid, width, height) };
}
