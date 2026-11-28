import assert from "node:assert/strict";
import { test } from "node:test";

import type { RgbaImage } from "../src/core/types.ts";
import { eraseHatchedBand } from "../src/core/hatching.ts";

/**
 * A white image.
 *
 * @param width - Width.
 * @param height - Height.
 * @returns The image.
 */
function createImage(width: number, height: number): RgbaImage
{
    return { width, height, data: new Uint8ClampedArray(width * height * 4).fill(255) };
}

/**
 * Fills a rectangle with one color.
 *
 * @param image - Image set in place.
 * @param x0 - Left.
 * @param y0 - Top.
 * @param x1 - Right, exclusive.
 * @param y1 - Bottom, exclusive.
 * @param color - Red, green and blue.
 */
function fill(image: RgbaImage, x0: number, y0: number, x1: number, y1: number, color: Array<number>): void
{
    for (let y = Math.max(0, y0); y < Math.min(image.height, y1); y++)
    {
        for (let x = Math.max(0, x0); x < Math.min(image.width, x1); x++)
        {
            const offset = 4 * (y * image.width + x);

            image.data[offset] = color[0];
            image.data[offset + 1] = color[1];
            image.data[offset + 2] = color[2];
        }
    }
}

/**
 * Rules strokes up to the right at 45 degrees, three pixels thick, over a rectangle.
 *
 * @param image - Image set in place.
 * @param x0 - Left of the rectangle.
 * @param y0 - Top.
 * @param x1 - Right, exclusive.
 * @param y1 - Bottom, exclusive.
 * @param spacing - Distance from one stroke to the next, along a row.
 */
function hatch(image: RgbaImage, x0: number, y0: number, x1: number, y1: number, spacing: number): void
{
    for (let y = y0; y < y1; y++)
    {
        for (let x = x0; x < x1; x++)
        {
            if ((x + y) % spacing < 3)
            {
                fill(image, x, y, x + 1, y + 1, [0, 0, 0]);
            }
        }
    }
}

/**
 * Reads the luminance of a pixel.
 *
 * @param image - The image.
 * @param x - Column.
 * @param y - Row.
 * @returns Its luminance.
 */
function readLuminance(image: RgbaImage, x: number, y: number): number
{
    const offset = 4 * (y * image.width + x);

    return 0.299 * image.data[offset] + 0.587 * image.data[offset + 1] + 0.114 * image.data[offset + 2];
}

test("a hatched band is erased, and the branch and the bar under it are left whole", () =>
{
    const image = createImage(700, 500);

    // A pale bar and a branch across the band, then the band over them.
    fill(image, 100, 290, 600, 306, [160, 160, 255]);
    fill(image, 50, 200, 650, 203, [0, 0, 0]);
    hatch(image, 200, 40, 500, 460, 40);

    const result = eraseHatchedBand(image);

    assert.ok(result.strokes >= 8, `strokes found: ${result.strokes}`);

    // No ink is left in the band away from the branch. Its corners are not looked at:
    // the strokes cut short there are a few pixels long, and are left.
    let left = 0;

    for (let y = 80; y < 420; y++)
    {
        for (let x = 240; x < 460; x++)
        {
            left += (y < 196 || y > 207) && readLuminance(result.image, x, y) < 100 ? 1 : 0;
        }
    }

    assert.equal(left, 0);

    // The branch is whole from end to end.
    for (let x = 50; x < 650; x++)
    {
        assert.ok(readLuminance(result.image, x, 201) < 100, `the branch is broken at ${x}`);
    }

    // The bar has its own color again where a stroke crossed it.
    for (let x = 220; x < 480; x++)
    {
        assert.ok(readLuminance(result.image, x, 298) > 140, `the bar is marked at ${x}`);
    }
});

test("a figure with no hatching is left as it is", () =>
{
    const image = createImage(400, 300);

    fill(image, 40, 100, 360, 103, [0, 0, 0]);
    fill(image, 200, 40, 203, 260, [0, 0, 0]);

    const result = eraseHatchedBand(image);

    assert.equal(result.strokes, 0);
    assert.equal(result.image, image);
});

test("slanted branches that end on a backbone are no hatching", () =>
{
    const image = createImage(700, 700);

    // A ladder: a backbone down to the right, and branches up to the right from it to a
    // column of tips.
    for (let step = 0; step < 560; step++)
    {
        fill(image, 60 + step, 80 + step, 63 + step, 81 + step, [0, 0, 0]);
    }

    for (let branch = 0; branch < 10; branch++)
    {
        const startX = 100 + 50 * branch;
        const startY = 120 + 50 * branch;

        for (let step = 0; startX + step < 660 && startY - step > 20; step++)
        {
            fill(image, startX + step, startY - step, startX + step + 3, startY - step + 1, [0, 0, 0]);
        }
    }

    const result = eraseHatchedBand(image);

    assert.equal(result.strokes, 0);
});
