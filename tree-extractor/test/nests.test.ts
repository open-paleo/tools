import assert from "node:assert/strict";
import { test } from "node:test";

import type { RgbaImage } from "../src/core/types.ts";
import { joinDashedNests } from "../src/core/dots.ts";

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
 * Fills a rectangle with black.
 *
 * @param image - Image set in place.
 * @param x0 - Left.
 * @param y0 - Top.
 * @param x1 - Right, exclusive.
 * @param y1 - Bottom, exclusive.
 */
function fill(image: RgbaImage, x0: number, y0: number, x1: number, y1: number): void
{
    for (let y = y0; y < y1; y++)
    {
        for (let x = x0; x < x1; x++)
        {
            const offset = 4 * (y * image.width + x);

            image.data[offset] = 0;
            image.data[offset + 1] = 0;
            image.data[offset + 2] = 0;
        }
    }
}

/**
 * Rules a dashed line, level or upright, in dashes of 8 pixels with gaps of 8.
 *
 * @param image - Image set in place.
 * @param upright - Whether the line stands upright.
 * @param from - Where it starts along its direction.
 * @param to - Where it ends.
 * @param at - Its place across its direction.
 */
function dash(image: RgbaImage, upright: boolean, from: number, to: number, at: number): void
{
    for (let along = from; along + 8 <= to; along += 16)
    {
        if (upright)
        {
            fill(image, at, along, at + 3, along + 8);
        }
        else
        {
            fill(image, along, at, along + 8, at + 3);
        }
    }
}

/**
 * Tells whether a pixel is black.
 *
 * @param image - The image.
 * @param x - Column.
 * @param y - Row.
 * @returns True for ink.
 */
function isInk(image: RgbaImage, x: number, y: number): boolean
{
    return image.data[4 * (y * image.width + x)] < 128;
}

test("two dashed lines that meet at a corner between solid lines are drawn solid", () =>
{
    const image = createImage(400, 300);

    // A solid branch down to a dashed stem, a dashed bar from its foot, a solid branch up.
    fill(image, 60, 20, 63, 100);
    dash(image, true, 104, 200, 60);
    dash(image, false, 64, 300, 196);
    fill(image, 300, 100, 303, 199);

    const result = joinDashedNests(image, 128);

    assert.equal(result.lines, 2);

    for (let y = 100; y < 196; y++)
    {
        assert.ok(isInk(result.image, 61, y), `the stem is open at ${y}`);
    }

    for (let x = 64; x < 300; x++)
    {
        assert.ok(isInk(result.image, x, 197), `the bar is open at ${x}`);
    }
});

test("dashed rules that a dashed branch crosses are left dashed", () =>
{
    const image = createImage(400, 300);

    // Frames at the top and the foot, three dashed rules between them, and a dashed
    // branch across all three from one solid line to another.
    fill(image, 0, 10, 400, 13);
    fill(image, 0, 280, 400, 283);

    for (const x of [100, 200, 300])
    {
        dash(image, true, 16, 278, x);
    }

    fill(image, 30, 100, 33, 160);
    dash(image, false, 36, 370, 150);
    fill(image, 370, 100, 373, 160);

    const result = joinDashedNests(image, 128);

    assert.equal(result.lines, 0);
    assert.equal(result.image, image);
});

test("a figure with no dashes is left as it is", () =>
{
    const image = createImage(200, 200);

    fill(image, 20, 100, 180, 103);
    fill(image, 100, 20, 103, 180);

    const result = joinDashedNests(image, 128);

    assert.equal(result.lines, 0);
    assert.equal(result.image, image);
});
