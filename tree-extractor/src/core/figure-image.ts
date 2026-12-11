/**
 * Changes to the whole image before it is read: a figure in gray, one drawn light on
 * dark, and areas painted out.
 */

import type { Box, QcIssue, RgbaImage } from "./types.ts";
import { measureThinInkLuminance, computeMedian } from "./raster.ts";
import { clampBox } from "./geometry.ts";
import type { Parameters } from "./parameters.ts";

/**
 * Raises the ink thresholds for a figure drawn in gray: when the thin ink's commonest
 * luminance is well above black and holds a good share of that ink, the figure's lines and
 * letters are gray by design (a tree whose parts under discussion are black and the rest
 * gray), and thresholds set for black ink fragment the lines and miss the letters. The
 * thresholds move up to sit above the gray, capped short of white so that bands and the
 * antialiased fringe of ordinary ink stay out. A scan, whose pale noise is spread thin over
 * many luminances, has no such mode; a black figure whose fringe or light bands happen to
 * be its commonest thin ink is told by its dark share; both are left alone.
 *
 * @param parameters - Parameters updated in place.
 * @param image - Source image as analyzed.
 * @returns A quality check describing the change, or null when nothing changed.
 */
export function adaptInkThresholds(parameters: Parameters, image: RgbaImage): QcIssue | null
{
    const thinInk = measureThinInkLuminance(image);

    // Gray ink lies between the near-black of ordinary ink and the near-white fringe every
    // figure has around its lines; and the figure must be mostly gray, not a black figure
    // with a light fringe or a light band.
    if (thinInk.mode < 96 || thinInk.mode >= 192 || thinInk.share < 0.25 || thinInk.darkShare >= 0.5 || thinInk.pixels < 1000)
    {
        return null;
    }

    const binTop = thinInk.mode + 16;
    const before = `${parameters.inkThreshold}/${parameters.lineThreshold}/${parameters.lineThresholdWeak}`;
    const inkThreshold = Math.min(225, Math.max(parameters.inkThreshold, binTop + 16));
    const lineThreshold = Math.min(230, Math.max(parameters.lineThreshold, binTop + 24));
    const lineThresholdWeak = Math.min(240, Math.max(parameters.lineThresholdWeak, binTop + 44));

    if (inkThreshold === parameters.inkThreshold && lineThreshold === parameters.lineThreshold && lineThresholdWeak === parameters.lineThresholdWeak)
    {
        return null;
    }

    parameters.inkThreshold = inkThreshold;
    parameters.lineThreshold = lineThreshold;
    parameters.lineThresholdWeak = lineThresholdWeak;

    return { severity: "info", code: "thresholds-raised", message: `the figure's thin ink is gray (mode luminance ${thinInk.mode}-${binTop - 1}, ${Math.round(100 * thinInk.share)}% of it), so the ink thresholds were raised from ${before} to ${parameters.inkThreshold}/${parameters.lineThreshold}/${parameters.lineThresholdWeak}`, subject: null };
}

/**
 * Whether a figure is drawn light on dark: most of its pixels are dark.
 *
 * @param image - Image.
 * @returns True when dark pixels outnumber the rest by three to two or more.
 */
export function isDrawnOnDark(image: RgbaImage): boolean
{
    const pixels = image.width * image.height;
    let dark = 0;

    for (let index = 0; index < pixels; index++)
    {
        const offset = index * 4;

        if (0.299 * image.data[offset] + 0.587 * image.data[offset + 1] + 0.114 * image.data[offset + 2] < 96)
        {
            dark++;
        }
    }

    return dark >= 0.6 * pixels;
}

/**
 * Paints areas of an image out, each in the color that surrounds it: the median of the
 * pixels along its border. On a tinted figure a white patch would be a shape of its own,
 * with edges where there were none.
 *
 * @param image - Image, dark on light.
 * @param areas - Boxes to paint out, in the image's coordinates.
 * @returns A copy with the areas painted out.
 */
export function blankAreas(image: RgbaImage, areas: Array<Box>): RgbaImage
{
    const data = new Uint8ClampedArray(image.data);

    for (const area of areas)
    {
        const box = clampBox(area, image.width, image.height);

        if (box.x1 <= box.x0 || box.y1 <= box.y0)
        {
            continue;
        }

        const channels: Array<Array<number>> = [[], [], []];

        for (let x = box.x0; x < box.x1; x++)
        {
            for (const y of [Math.max(0, box.y0 - 1), Math.min(image.height - 1, box.y1)])
            {
                for (let channel = 0; channel < 3; channel++)
                {
                    channels[channel].push(image.data[(y * image.width + x) * 4 + channel]);
                }
            }
        }

        for (let y = box.y0; y < box.y1; y++)
        {
            for (const x of [Math.max(0, box.x0 - 1), Math.min(image.width - 1, box.x1)])
            {
                for (let channel = 0; channel < 3; channel++)
                {
                    channels[channel].push(image.data[(y * image.width + x) * 4 + channel]);
                }
            }
        }

        const fill = [computeMedian(channels[0], 255), computeMedian(channels[1], 255), computeMedian(channels[2], 255)];

        for (let y = box.y0; y < box.y1; y++)
        {
            for (let x = box.x0; x < box.x1; x++)
            {
                const offset = (y * image.width + x) * 4;
                data[offset] = fill[0];
                data[offset + 1] = fill[1];
                data[offset + 2] = fill[2];
            }
        }
    }

    return { width: image.width, height: image.height, data };
}

/**
 * Makes the negative of an image.
 *
 * @param image - Image.
 * @returns A copy with every color channel reversed.
 */
export function invertImage(image: RgbaImage): RgbaImage
{
    const data = new Uint8ClampedArray(image.data.length);

    for (let offset = 0; offset < data.length; offset += 4)
    {
        data[offset] = 255 - image.data[offset];
        data[offset + 1] = 255 - image.data[offset + 1];
        data[offset + 2] = 255 - image.data[offset + 2];
        data[offset + 3] = image.data[offset + 3];
    }

    return { width: image.width, height: image.height, data };
}
