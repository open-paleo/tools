/**
 * Hatched bands. A span of time may be marked on a tree by a band of slanted strokes ruled
 * across the drawing, inside a dashed frame. Every stroke crosses the branches under it, and
 * a branch through the band is cut into pieces a stroke apart. The strokes and the frame are
 * taken out before anything is measured; the branches and bars they cross are left whole.
 */

import type { Box, RgbaImage } from "./types.ts";
import { MaskReader } from "./pixels.ts";

/**
 * What erasing a hatched band did.
 */
export type HatchResult = {
    /**
     * The image without the band's strokes and frame; the given image when it has none.
     */
    image: RgbaImage;

    /**
     * Number of strokes erased.
     */
    strokes: number;

    /**
     * Where the band was, or null.
     */
    box: Box | null;
};

/**
 * A piece of a stroke: a stretch along its line that is ink.
 */
type StrokeRun = {
    /**
     * Where the stroke's line lies, as its distance from the image's corner across the
     * strokes.
     */
    offset: number;

    /**
     * Start and end of the stretch, as distances along the line.
     */
    from: number;
    to: number;
};

/**
 * A color, as red, green and blue.
 */
type Color = {
    red: number;
    green: number;
    blue: number;
};

/**
 * Darkest a stroke is, as a luminance.
 */
const darkestStroke = 100;

/**
 * Fewest strokes side by side for them to be hatching.
 */
const fewestStrokes = 8;

/**
 * Fewest sampled pixels on strokes of one slant for the figure to be looked at further. One
 * pixel in sixteen is sampled.
 */
const fewestSamples = 150;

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
 * Erases a band of slanted hatching and its frame. Hatching is eight or more thin straight
 * strokes of one slant, evenly spaced, that end on the sides of one rectangle: the band is
 * a rectangle cut out of a field of them. The slanted branches of a tree drawn aslant are
 * as straight and as evenly spaced, and end on the tree's backbone, inside the rectangle.
 *
 * A pixel of a stroke is kept where ink lies on both sides of the stroke at its height, or
 * above and below it: a branch crosses there. Elsewhere it takes the color beside the
 * stroke, so a pale bar the stroke was ruled over is whole again (Sallam 2018, a band for
 * the separation of two continents across a time tree, and four tips lost to it).
 *
 * @param image - The figure.
 * @returns The image without the band, the number of strokes, and the band's place.
 */
export function eraseHatchedBand(image: RgbaImage): HatchResult
{
    const { width, height, data } = image;
    const count = width * height;
    const dark = new Uint8Array(count);

    for (let index = 0; index < count; index++)
    {
        const offset = 4 * index;

        dark[index] = 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2] < darkestStroke ? 1 : 0;
    }

    const pixels = new MaskReader(dark, width, height);

    // Tells whether a pixel lies on a thin straight stroke of a slant: ink for a stretch
    // both ways along the slant, and white within a few pixels across it.
    function followsStroke(x: number, y: number, degrees: number, reach: number): boolean
    {
        const alongX = Math.cos((degrees * Math.PI) / 180);
        const alongY = -Math.sin((degrees * Math.PI) / 180);
        const level = Math.abs(alongX) >= Math.abs(alongY);

        for (let step = -reach; step <= reach; step++)
        {
            const atX = Math.round(x + step * alongX);
            const atY = Math.round(y + step * alongY);

            if (!pixels.isSet(atX, atY) && !pixels.isSet(level ? atX : atX - 1, level ? atY - 1 : atY) && !pixels.isSet(level ? atX : atX + 1, level ? atY + 1 : atY))
            {
                return false;
            }
        }

        let across = 1;

        for (const way of [-1, 1])
        {
            for (let step = 1; step <= 9 && pixels.isSet(Math.round(x - way * step * alongY), Math.round(y + way * step * alongX)); step++)
            {
                across++;
            }
        }

        return across <= 8;
    }

    // The slant: sampled pixels are tried at slants a few degrees apart, up to the right
    // and down to the right, and the slant most of them follow is taken.
    const slants = new Array<number>();

    for (let degrees = 30; degrees <= 60; degrees += 3)
    {
        slants.push(degrees, degrees + 90);
    }

    const sampledX = new Array<number>();
    const sampledY = new Array<number>();
    const sampledSlant = new Array<number>();
    const followed = new Map<number, number>();

    for (let y = 0; y < height; y += 4)
    {
        for (let x = 0; x < width; x += 4)
        {
            if (dark[y * width + x] === 0)
            {
                continue;
            }

            for (const degrees of slants)
            {
                if (followsStroke(x, y, degrees, 24))
                {
                    sampledX.push(x);
                    sampledY.push(y);
                    sampledSlant.push(degrees);
                    followed.set(degrees, (followed.get(degrees) ?? 0) + 1);
                }
            }
        }
    }

    let coarse = 0;
    let most = 0;

    for (const [degrees, samples] of followed)
    {
        if (samples > most)
        {
            most = samples;
            coarse = degrees;
        }
    }

    if (most < fewestSamples)
    {
        return { image, strokes: 0, box: null };
    }

    // Finer, over a longer stretch, on the pixels that followed the slant or one beside it.
    const nearX = new Array<number>();
    const nearY = new Array<number>();

    for (let index = 0; index < sampledX.length; index++)
    {
        const again = index > 0 && sampledX[index - 1] === sampledX[index] && sampledY[index - 1] === sampledY[index] && Math.abs(sampledSlant[index - 1] - coarse) <= 3;

        if (Math.abs(sampledSlant[index] - coarse) <= 3 && !again)
        {
            nearX.push(sampledX[index]);
            nearY.push(sampledY[index]);
        }
    }

    let slant = coarse;
    let best = 0;

    for (let degrees = coarse - 3; degrees <= coarse + 3; degrees += 0.5)
    {
        let samples = 0;

        for (let index = 0; index < nearX.length; index++)
        {
            samples += followsStroke(nearX[index], nearY[index], degrees, 60) ? 1 : 0;
        }

        if (samples > best)
        {
            best = samples;
            slant = degrees;
        }
    }

    const alongX = Math.cos((slant * Math.PI) / 180);
    const alongY = -Math.sin((slant * Math.PI) / 180);
    const acrossX = -alongY;
    const acrossY = alongX;

    // The strokes: each is a line at one distance across the slant, and the sampled pixels
    // on strokes pile up at those distances.
    const reach = Math.ceil(Math.hypot(width, height));
    const piles = new Int32Array(2 * reach + 1);
    let left = width;
    let right = 0;
    let top = height;
    let bottom = 0;

    for (let index = 0; index < nearX.length; index++)
    {
        if (!followsStroke(nearX[index], nearY[index], slant, 24))
        {
            continue;
        }

        piles[Math.round(nearX[index] * acrossX + nearY[index] * acrossY) + reach]++;
        left = Math.min(left, nearX[index]);
        right = Math.max(right, nearX[index]);
        top = Math.min(top, nearY[index]);
        bottom = Math.max(bottom, nearY[index]);
    }

    const offsets = new Array<number>();

    for (let at = 2; at < piles.length - 2; at++)
    {
        const here = piles[at - 1] + piles[at] + piles[at + 1];
        let peak = here >= 6;

        for (let aside = -6; aside <= 6 && peak; aside++)
        {
            const there = at + aside >= 1 && at + aside < piles.length - 1 ? piles[at + aside - 1] + piles[at + aside] + piles[at + aside + 1] : 0;

            peak = aside === 0 || there < here || (there === here && aside > 0);
        }

        if (peak)
        {
            offsets.push(at - reach);
        }
    }

    if (offsets.length < fewestStrokes)
    {
        return { image, strokes: 0, box: null };
    }

    // Evenly spaced: nearly every gap is the usual one, or two or three of it where a
    // stroke is hidden.
    const gaps = new Array<number>();

    for (let index = 1; index < offsets.length; index++)
    {
        gaps.push(offsets[index] - offsets[index - 1]);
    }

    const usual = [...gaps].sort(compareNumbers)[Math.floor(gaps.length / 2)];
    let even = 0;

    for (const gap of gaps)
    {
        const times = Math.round(gap / usual);

        even += times >= 1 && times <= 3 && Math.abs(gap - times * usual) <= 0.2 * usual ? 1 : 0;
    }

    if (usual < 8 || 5 * even < 4 * gaps.length)
    {
        return { image, strokes: 0, box: null };
    }

    // Each stroke's pieces, along its line inside the box the sampled pixels span.
    left = Math.max(0, left - 8);
    right = Math.min(width - 1, right + 8);
    top = Math.max(0, top - 8);
    bottom = Math.min(height - 1, bottom + 8);

    const runs = new Array<StrokeRun>();
    const ends = new Array<number>();

    for (const offset of offsets)
    {
        let from = Infinity;
        let last = -Infinity;
        let first = Infinity;
        let final = -Infinity;

        for (let along = -reach; along <= reach + 1; along++)
        {
            const x = Math.round(offset * acrossX + along * alongX);
            const y = Math.round(offset * acrossY + along * alongY);
            let inked = false;

            for (let aside = -2; aside <= 2 && !inked && x >= left && x <= right && y >= top && y <= bottom; aside++)
            {
                inked = pixels.isSet(Math.round(x + aside * acrossX), Math.round(y + aside * acrossY));
            }

            if (inked)
            {
                from = Math.min(from, along);
                last = along;
            }
            else if (from !== Infinity && along - last > 3)
            {
                if (last - from >= 20)
                {
                    runs.push({ offset, from, to: last });
                    first = Math.min(first, from);
                    final = last;
                }

                from = Infinity;
            }
        }

        if (first !== Infinity)
        {
            ends.push(first, final, offset);
        }
    }

    // The rectangle the strokes are cut to, and how many of their ends lie on its sides.
    let boxLeft = width;
    let boxRight = 0;
    let boxTop = height;
    let boxBottom = 0;

    for (let index = 0; index < ends.length; index += 3)
    {
        for (const along of [ends[index], ends[index + 1]])
        {
            const x = ends[index + 2] * acrossX + along * alongX;
            const y = ends[index + 2] * acrossY + along * alongY;

            boxLeft = Math.min(boxLeft, x);
            boxRight = Math.max(boxRight, x);
            boxTop = Math.min(boxTop, y);
            boxBottom = Math.max(boxBottom, y);
        }
    }

    let onSides = 0;

    for (let index = 0; index < ends.length; index += 3)
    {
        for (const along of [ends[index], ends[index + 1]])
        {
            const x = ends[index + 2] * acrossX + along * alongX;
            const y = ends[index + 2] * acrossY + along * alongY;

            onSides += Math.min(x - boxLeft, boxRight - x, y - boxTop, boxBottom - y) <= 14 ? 1 : 0;
        }
    }

    if (ends.length < 3 * fewestStrokes || 10 * onSides < 7 * 2 * (ends.length / 3))
    {
        return { image, strokes: 0, box: null };
    }

    const erased = new Uint8ClampedArray(data);

    function readColor(x: number, y: number): Color | null
    {
        if (x < 0 || y < 0 || x >= width || y >= height || dark[y * width + x] === 1)
        {
            return null;
        }

        return { red: data[4 * (y * width + x)], green: data[4 * (y * width + x) + 1], blue: data[4 * (y * width + x) + 2] };
    }

    // Paints a pixel of a stroke or of the frame with what lies beside it: left as it is
    // where ink is on both sides, a line that crosses; the color of the two sides where
    // they are alike; white otherwise.
    function healPixel(x: number, y: number, firstX: number, firstY: number, secondX: number, secondY: number, otherFirstX: number, otherFirstY: number, otherSecondX: number, otherSecondY: number): void
    {
        if (x < 0 || y < 0 || x >= width || y >= height)
        {
            return;
        }

        const crossed = (pixels.isSet(firstX, firstY) && pixels.isSet(secondX, secondY)) || (pixels.isSet(otherFirstX, otherFirstY) && pixels.isSet(otherSecondX, otherSecondY));

        if (crossed)
        {
            return;
        }

        let color: Color = { red: 255, green: 255, blue: 255 };

        for (const [one, other] of [[readColor(firstX, firstY), readColor(secondX, secondY)], [readColor(otherFirstX, otherFirstY), readColor(otherSecondX, otherSecondY)]])
        {
            if (one !== null && other !== null && Math.abs(one.red - other.red) + Math.abs(one.green - other.green) + Math.abs(one.blue - other.blue) <= 48)
            {
                color = { red: Math.round((one.red + other.red) / 2), green: Math.round((one.green + other.green) / 2), blue: Math.round((one.blue + other.blue) / 2) };
                break;
            }
        }

        erased[4 * (y * width + x)] = color.red;
        erased[4 * (y * width + x) + 1] = color.green;
        erased[4 * (y * width + x) + 2] = color.blue;
    }

    // How far a stroke reaches to the sides of its line, level and upright.
    const levelReach = Math.ceil(3 / Math.abs(acrossX)) + 2;
    const uprightReach = Math.ceil(3 / Math.abs(acrossY)) + 2;

    for (const run of runs)
    {
        for (let along = run.from - 2; along <= run.to + 2; along += 0.5)
        {
            for (let aside = -3; aside <= 3; aside += 0.5)
            {
                const x = Math.round(run.offset * acrossX + along * alongX + aside * acrossX);
                const y = Math.round(run.offset * acrossY + along * alongY + aside * acrossY);
                const lineX = Math.round((run.offset - y * acrossY) / acrossX);
                const lineY = Math.round((run.offset - x * acrossX) / acrossY);

                healPixel(x, y, lineX - levelReach, y, lineX + levelReach, y, x, lineY - uprightReach, x, lineY + uprightReach);
            }
        }
    }

    // The frame: a rule, dashed or whole, along a side of the rectangle. It is the row or
    // the column near the side with the most ink, when a quarter of it is ink.
    const frameLeft = Math.round(boxLeft);
    const frameRight = Math.round(boxRight);
    const frameTop = Math.round(boxTop);
    const frameBottom = Math.round(boxBottom);

    for (const side of [frameLeft, frameRight])
    {
        let column = side;
        let inked = 0;

        for (let x = side - 14; x <= side + 14; x++)
        {
            let here = 0;

            for (let y = frameTop; y <= frameBottom; y++)
            {
                here += pixels.isSet(x, y) ? 1 : 0;
            }

            if (here > inked)
            {
                inked = here;
                column = x;
            }
        }

        for (let y = frameTop - 16; y <= frameBottom + 16 && 4 * inked >= frameBottom - frameTop; y++)
        {
            for (let x = column - 3; x <= column + 3; x++)
            {
                healPixel(x, y, column - 7, y, column + 7, y, column - 7, y, column + 7, y);
            }
        }
    }

    for (const side of [frameTop, frameBottom])
    {
        let row = side;
        let inked = 0;

        for (let y = side - 14; y <= side + 14; y++)
        {
            let here = 0;

            for (let x = frameLeft; x <= frameRight; x++)
            {
                here += pixels.isSet(x, y) ? 1 : 0;
            }

            if (here > inked)
            {
                inked = here;
                row = y;
            }
        }

        for (let x = frameLeft - 16; x <= frameRight + 16 && 4 * inked >= frameRight - frameLeft; x++)
        {
            for (let y = row - 3; y <= row + 3; y++)
            {
                healPixel(x, y, x, row - 7, x, row + 7, x, row - 7, x, row + 7);
            }
        }
    }

    return { image: { width, height, data: erased }, strokes: ends.length / 3, box: { x0: frameLeft, y0: frameTop, x1: frameRight + 1, y1: frameBottom + 1 } };
}
