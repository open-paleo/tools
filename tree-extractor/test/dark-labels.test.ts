import assert from "node:assert/strict";
import { test } from "node:test";

import type { RgbaImage } from "../src/core/types.ts";
import { invertDarkLabels } from "../src/core/grounds.ts";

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
 * Fills a rectangle with one gray.
 *
 * @param image - Image set in place.
 * @param x0 - Left.
 * @param y0 - Top.
 * @param x1 - Right, exclusive.
 * @param y1 - Bottom, exclusive.
 * @param value - Gray level.
 */
function fill(image: RgbaImage, x0: number, y0: number, x1: number, y1: number, value: number): void
{
    for (let y = y0; y < y1; y++)
    {
        for (let x = x0; x < x1; x++)
        {
            const offset = 4 * (y * image.width + x);

            image.data[offset] = value;
            image.data[offset + 1] = value;
            image.data[offset + 2] = value;
        }
    }
}

/**
 * Reads the gray level of a pixel.
 *
 * @param image - The image.
 * @param x - Column.
 * @param y - Row.
 * @returns Its red channel.
 */
function readGray(image: RgbaImage, x: number, y: number): number
{
    return image.data[4 * (y * image.width + x)];
}

test("a name printed white on a black label is turned black on white", () =>
{
    const image = createImage(800, 800);

    // The label, forty pixels tall, with eight letters left white in it.
    fill(image, 200, 100, 400, 140, 0);

    for (let letter = 0; letter < 8; letter++)
    {
        fill(image, 215 + 22 * letter, 110, 225 + 22 * letter, 130, 255);
    }

    const result = invertDarkLabels(image);

    assert.equal(result.grounds, 1);
    assert.ok(readGray(result.image, 205, 105) > 240, "the label's ground is still dark");
    assert.ok(readGray(result.image, 220, 120) < 15, "the letter is still light");
    assert.equal(readGray(result.image, 100, 120), 255);
});

test("a solid bar and a box with one letter are left as they are", () =>
{
    const image = createImage(800, 800);

    // A range bar, dark all through, and a node's box holding one letter.
    fill(image, 100, 100, 400, 130, 0);
    fill(image, 100, 200, 220, 240, 0);
    fill(image, 150, 210, 162, 230, 255);

    const result = invertDarkLabels(image);

    assert.equal(result.grounds, 0);
    assert.equal(result.image, image);
});
