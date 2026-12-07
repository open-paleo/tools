/**
 * Tips marked with a square of color. A tree may end each branch in a small filled square
 * with a thin outline, keyed to a legend, and begin the tip's name a few pixels after it.
 * The outline is traced as four lines, its corners become tips, and the name is no tip's.
 * Such a square is redrawn as the end of its branch.
 */

import type { Box, Mask, Point, RgbaImage } from "./types.ts";
import { findConnectedComponents } from "./raster.ts";

/**
 * What redrawing the square markers did.
 */
export type SquareMarkerResult = {
    /**
     * The image with each marker as the end of its branch; the given image when it has none.
     */
    image: RgbaImage;

    /**
     * Number of markers redrawn.
     */
    markers: number;

    /**
     * Where each redrawn branch ends: the end of a tip's branch, with its name after it.
     */
    ends: Array<Point>;
};

/**
 * Fewest square markers for a figure to be drawn with them.
 */
const fewestMarkers = 6;

/**
 * Redraws the squares of color at the ends of branches, each as a piece of line. The image
 * is turned so that the root is on the left.
 *
 * A marker is a block of saturated color about a letter tall and broad, filled to its
 * corners, with the dark ink of a branch ending against its left side at half its height
 * (Penkalski 2018, twenty specimens each on a square of the color of its formation; nine
 * names were lost at them). A square of a legend has no branch, and a patch of color in a
 * drawing is not filled to its corners; a dotted guide line through a square takes a
 * little off its fill, and seven tenths is asked. Nothing is done with fewer than six of
 * one size, or where the blocks found are of many sizes.
 *
 * The square and its outline are painted out and the branch drawn on through it, so that
 * the tip stands where the square ended, just before the name.
 *
 * @param image - Image, turned so that the root is on the left.
 * @param threshold - Luminance below which a pixel is ink.
 * @param typeHeight - The height of the figure's type, in pixels.
 * @returns The image and the number of markers redrawn.
 */
export function drawSquareMarkers(image: RgbaImage, threshold: number, typeHeight: number): SquareMarkerResult
{
    const { width, height, data } = image;
    const colored: Mask = { width, height, data: new Uint8Array(width * height) };

    if (typeHeight < 6)
    {
        return { image, markers: 0, ends: [] };
    }

    for (let index = 0; index < width * height; index++)
    {
        const offset = 4 * index;
        const red = data[offset];
        const green = data[offset + 1];
        const blue = data[offset + 2];

        colored.data[index] = Math.max(red, green, blue) - Math.min(red, green, blue) >= 40 ? 1 : 0;
    }

    function isDark(x: number, y: number): boolean
    {
        const offset = 4 * (y * width + x);

        // Ink, and not a dark color: the square beside it in a legend may be navy.
        return x >= 0 && x < width && y >= 0 && y < height && colored.data[y * width + x] === 0 && 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2] < threshold;
    }

    const markers = new Array<Box>();
    const rows = new Array<number>();
    const breadths = new Array<number>();

    for (const component of findConnectedComponents(colored).components)
    {
        const { box } = component;
        const across = box.x1 - box.x0;
        const down = box.y1 - box.y0;

        if (across < 0.6 * typeHeight || down < 0.6 * typeHeight || across > 3 * typeHeight || down > 3 * typeHeight || 10 * component.area < 7 * across * down)
        {
            continue;
        }

        // Filled to its corners: a disc of color on a node is as large and has a branch
        // at its side, and fills its box by nearly eight tenths (Longrich 2024b, discs on
        // every node). Three of the four corners must be colored, just inside them.
        const insetX = Math.max(1, Math.round(0.08 * across));
        const insetY = Math.max(1, Math.round(0.08 * down));
        let corners = 0;

        // A dashed outline may lie over the corner's own pixel, so the pixel next to it
        // toward the middle, on the diagonal, counts as well (Penkalski 2018, 5403).
        for (const cornerX of [box.x0 + insetX, box.x1 - 1 - insetX])
        {
            for (const cornerY of [box.y0 + insetY, box.y1 - 1 - insetY])
            {
                const inwardX = cornerX + (cornerX < (box.x0 + box.x1) / 2 ? 1 : -1);
                const inwardY = cornerY + (cornerY < (box.y0 + box.y1) / 2 ? 1 : -1);

                corners += Math.max(colored.data[cornerY * width + cornerX], colored.data[inwardY * width + inwardX]);
            }
        }

        if (corners < 3)
        {
            continue;
        }

        // The branch: dark ink in a level run of six pixels that ends just left of the
        // square, past its outline, near half its height. A dashed branch may end a few
        // pixels short.
        const middle = Math.round((box.y0 + box.y1 - 1) / 2);
        let branch = -1;
        for (let y = middle - 3; y <= middle + 3 && branch < 0; y++)
        {
            for (let x = box.x0 - 5; x >= box.x0 - 14 && branch < 0; x--)
            {
                let run = 0;

                while (run < 6 && isDark(x - run, y))
                {
                    run++;
                }

                branch = run === 6 ? y : -1;
            }
        }

        if (branch < 0)
        {
            continue;
        }

        // How thick the branch is there, and its middle row.
        let top = branch;
        let bottom = branch;
        const probe = box.x0 - 8;

        while (isDark(probe - 3, top - 1) && branch - top < 8)
        {
            top--;
        }

        while (isDark(probe - 3, bottom + 1) && bottom - branch < 8)
        {
            bottom++;
        }

        const thick = Math.max(2, bottom - top + 1);
        markers.push(box);
        rows.push(Math.round((top + bottom) / 2));
        breadths.push(thick > 8 ? 2 : thick);
    }

    // The markers of a figure are one size: seven in ten of the blocks found must be as
    // broad and as tall as the commonest, within two pixels. Range bars filled with color
    // are blocks at the ends of branches as well, and no two are one length (Longrich
    // 2024b, where twenty-two names of twenty-nine were lost to this step without it).
    let alike = 0;
    let commonAcross = 0;
    let commonDown = 0;

    for (const first of markers)
    {
        let count = 0;

        for (const second of markers)
        {
            count += Math.abs(first.x1 - first.x0 - (second.x1 - second.x0)) <= 2 && Math.abs(first.y1 - first.y0 - (second.y1 - second.y0)) <= 2 ? 1 : 0;
        }

        if (count > alike)
        {
            alike = count;
            commonAcross = first.x1 - first.x0;
            commonDown = first.y1 - first.y0;
        }
    }

    if (alike < fewestMarkers || 10 * alike < 7 * markers.length)
    {
        return { image, markers: 0, ends: [] };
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

    let redrawn = 0;
    const ends = new Array<Point>();

    for (let index = 0; index < markers.length; index++)
    {
        const box = markers[index];
        const half = Math.floor(breadths[index] / 2);

        if (Math.abs(box.x1 - box.x0 - commonAcross) > 2 || Math.abs(box.y1 - box.y0 - commonDown) > 2)
        {
            continue;
        }

        redrawn++;

        // The square with its outline, three pixels round it; the name begins a pixel or
        // two farther on.
        paint(box.x0 - 3, box.y0 - 3, box.x1 + 3, box.y1 + 3, 255);
        // The branch ends short of the square's far side: run on to it, it stands two
        // pixels from the name, and the upright of a first letter is taken for a node's line.
        paint(box.x0 - 14, rows[index] - half, box.x1 - 4, rows[index] - half + breadths[index], 0);
        ends.push({ x: box.x1 - 4, y: rows[index] });
    }

    return { image: { width, height, data: drawn }, markers: redrawn, ends };
}
