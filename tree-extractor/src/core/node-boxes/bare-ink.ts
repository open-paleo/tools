/**
 * The outlined bars of tips' ranges, and the solid ink without them.
 */

import type { Box, RgbaImage } from "../types.ts";
import type { SurveyInk } from "./survey-ink.ts";

/**
 * The solid ink of a figure without its outlined bars.
 */
type BareInk = {
    /**
     * The outlined bars.
     */
    outlined: Array<Box>;

    /**
     * Solid ink without the bars, and without pale gray grounds where small discs are looked for.
     */
    bare: Uint8Array;
};

/**
 * Finds the outlined bars of a figure, the ranges of its tips, and the solid ink without
 * them: discs are looked for in that.
 *
 * @param image - The figure.
 * @param ink - The figure's inks.
 * @param smallDiscs - Whether small discs are looked for in place of the usual ones.
 * @returns What was found.
 */
export function findBareInk(image: RgbaImage, ink: SurveyInk, smallDiscs: boolean): BareInk
{
    const { width, height, data } = image;
    const count = width * height;
    const { dark, colored, solid, plain, size } = ink;

    // Finds where solid ink ends above or below a point.
    function findBarEdge(x: number, y: number, way: number): number
    {
        let edge = y;

        for (let at = y + way; at >= 0 && at < height && Math.abs(at - y) <= 2 * size && solid[at * width + x] === 1; at += way)
        {
            edge = at;
        }

        return edge;
    }

    // An outlined bar: a level strip of color with a dark line along its top and its foot,
    // the range of a tip. It is about as thick as the opening square, where a line is far
    // thinner and a pie far thicker, and may run on behind a pie. Rows of solid ink four
    // squares long or more, two thirds of them of that thickness, edged and colored within,
    // are its rows.
    const strip = new Uint8Array(count);

    for (let y = 0; y < height && !smallDiscs; y++)
    {
        let runStart = -1;

        for (let x = 0; x <= width; x++)
        {
            // Plain strips are not left out here: the fill of an outlined bar, measured
            // inside its outline's gray edge, passes for one in places.
            const on = x < width && solid[y * width + x] === 1;

            if (on && runStart < 0)
            {
                runStart = x;
            }
            else if (!on && runStart >= 0)
            {
                let sampled = 0;
                let good = 0;
                let first = -1;
                let last = -1;

                for (let at = runStart + 2; at < x - 2 && x - runStart >= 4 * size; at += Math.max(4, Math.round(size / 2)))
                {
                    const top = findBarEdge(at, y, -1);
                    const bottom = findBarEdge(at, y, 1);

                    let tinted = 0;

                    for (let row = top; row <= bottom; row++)
                    {
                        tinted += colored[row * width + at];
                    }

                    // The outline's own edge is a pixel or two of gray before it is dark.
                    const thick = bottom - top + 1;
                    const edged = thick >= 6 && (dark[top * width + at] === 1 || dark[(top + 1) * width + at] === 1 || dark[(top + 2) * width + at] === 1) && (dark[bottom * width + at] === 1 || dark[(bottom - 1) * width + at] === 1 || dark[(bottom - 2) * width + at] === 1);

                    // From the first place of that make to the last: the branch that leads to
                    // the bar is solid ink in the same row, and no part of the bar.
                    if (thick >= 0.8 * size && thick <= 1.6 * size && edged && 3 * tinted >= thick)
                    {
                        first = first < 0 ? at : first;
                        last = at;
                        good++;
                        sampled = Math.round((last - first) / Math.max(4, Math.round(size / 2))) + 1;
                    }
                }

                if (good > 0 && 3 * good >= 2 * sampled && last - first >= 3 * size)
                {
                    strip.fill(1, y * width + first, y * width + last + 1);
                }

                runStart = -1;
            }
        }
    }

    const outlined = new Array<Box>();
    const stripSeen = new Uint8Array(count);
    const stripStack = new Array<number>();

    for (let start = 0; start < count; start++)
    {
        if (strip[start] === 0 || stripSeen[start] === 1)
        {
            continue;
        }

        const box = { x0: width, y0: height, x1: 0, y1: 0 };

        stripSeen[start] = 1;
        stripStack.push(start);

        while (stripStack.length > 0)
        {
            const index = stripStack.pop() as number;
            const x = index % width;
            const y = (index - x) / width;

            box.x0 = Math.min(box.x0, x);
            box.y0 = Math.min(box.y0, y);
            box.x1 = Math.max(box.x1, x + 1);
            box.y1 = Math.max(box.y1, y + 1);

            for (const step of [-1, 1, -width, width])
            {
                const next = index + step;

                if (next >= 0 && next < count && !(step === -1 && x === 0) && !(step === 1 && x === width - 1) && strip[next] === 1 && stripSeen[next] === 0)
                {
                    stripSeen[next] = 1;
                    stripStack.push(next);
                }
            }
        }

        if (box.y1 - box.y0 >= 0.8 * size && box.y1 - box.y0 <= 1.6 * size && box.x1 - box.x0 >= 3 * (box.y1 - box.y0))
        {
            outlined.push(box);
        }
    }

    // Discs are looked for in the ink without those bars; boxes in all of it, as before:
    // left out there too, a box of Vila 2022 was lost with the bar across it.
    const bare = new Uint8Array(count);

    // Nor in a pale gray ground: bands of light gray laid down the figure for the stages of
    // a time scale are solid ink by the measure above, and a pie that stands on one is no
    // piece of its own (Zhang 2024, the pies of seven sister pairs, each on a band, none
    // found). Pale and without hue, it is ground to a disc as white is.
    for (let index = 0; index < count; index++)
    {
        const offset = 4 * index;
        const luminance = 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2];
        const chroma = Math.max(data[offset], data[offset + 1], data[offset + 2]) - Math.min(data[offset], data[offset + 1], data[offset + 2]);

        // Only where small pies are looked for: at the usual size the pale fringe of every
        // edge is of that tone too, and without it the pies of Poole 2022 and Fanti 2015
        // were cut otherwise and read worse.
        bare[index] = plain[index] === 1 || (smallDiscs && luminance >= 200 && chroma < 12) ? 0 : solid[index];
    }

    return { outlined, bare };
}
