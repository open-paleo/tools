import assert from "node:assert/strict";
import { test } from "node:test";

import type { GrayImage } from "../src/core/types.ts";
import { estimateBackground } from "../src/core/raster.ts";

/**
 * Takes the brightest or darkest within a distance along one axis, looking at every pixel
 * of every window: slow, and plainly right.
 *
 * @param image - Gray image.
 * @param radius - Distance in pixels.
 * @param alongX - Whether to look along rows.
 * @param brightest - Whether to take the brightest.
 * @returns The filtered image.
 */
function filterPlainly(image: GrayImage, radius: number, alongX: boolean, brightest: boolean): GrayImage
{
    const { width, height } = image;
    const data = new Uint8ClampedArray(width * height);

    for (let y = 0; y < height; y++)
    {
        for (let x = 0; x < width; x++)
        {
            let extreme = brightest ? 0 : 255;

            for (let offset = -radius; offset <= radius; offset++)
            {
                const otherX = alongX ? x + offset : x;
                const otherY = alongX ? y : y + offset;

                if (otherX >= 0 && otherY >= 0 && otherX < width && otherY < height)
                {
                    const value = image.data[otherY * width + otherX];

                    extreme = brightest ? Math.max(extreme, value) : Math.min(extreme, value);
                }
            }

            data[y * width + x] = extreme;
        }
    }

    return { width, height, data };
}

test("estimateBackground gives what a plain search of every window gives", () =>
{
    // Noise from a fixed seed, with a dark line and a gray band drawn over it.
    let seed = 12345;

    function draw(): number
    {
        seed = (seed * 1103515245 + 12345) % 2147483648;

        return seed % 256;
    }

    for (const [width, height, radius] of [[37, 23, 3], [64, 50, 12], [20, 90, 30], [5, 5, 12]])
    {
        const image: GrayImage = { width, height, data: new Uint8ClampedArray(width * height) };

        for (let index = 0; index < width * height; index++)
        {
            const x = index % width;
            const y = Math.floor(index / width);

            image.data[index] = y === 7 ? 10 : x > width / 2 ? 180 + (draw() % 20) : draw();
        }

        const brightest = filterPlainly(filterPlainly(image, radius, true, true), radius, false, true);
        const expected = filterPlainly(filterPlainly(brightest, radius, true, false), radius, false, false);

        assert.deepEqual(estimateBackground(image, radius).data, expected.data, `differs at ${width} by ${height}, radius ${radius}`);
    }
});
