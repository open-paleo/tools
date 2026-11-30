import assert from "node:assert/strict";
import { test } from "node:test";

import type { RgbaImage } from "../src/core/types.ts";
import { drawOutlinedBranches } from "../src/core/outlined.ts";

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
 * Draws the outline of a level bar, two pixels thick.
 *
 * @param image - Image set in place.
 * @param x0 - Left.
 * @param y0 - Top.
 * @param x1 - Right, exclusive.
 * @param y1 - Bottom, exclusive.
 */
function outline(image: RgbaImage, x0: number, y0: number, x1: number, y1: number): void
{
    fill(image, x0, y0, x1, y0 + 2);
    fill(image, x0, y1 - 2, x1, y1);
    fill(image, x0, y0, x0 + 2, y1);
    fill(image, x1 - 2, y0, x1, y1);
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

test("lineages drawn as long outlined bars become lines along their middles", () =>
{
    const image = createImage(500, 520);

    // A node's upright with twelve bars leaving it, each 300 long and 20 broad.
    fill(image, 48, 20, 51, 500);

    for (let bar = 0; bar < 12; bar++)
    {
        outline(image, 50, 20 + 40 * bar, 350, 40 + 40 * bar);
    }

    const result = drawOutlinedBranches(image, 128);

    assert.equal(result.bars, 12);

    for (let bar = 0; bar < 12; bar++)
    {
        const top = 20 + 40 * bar;

        // The two long sides are gone, and one line stands where the middle was.
        assert.ok(!isInk(result.image, 200, top), `the upper side of bar ${bar} is left`);
        assert.ok(!isInk(result.image, 200, top + 19), `the lower side of bar ${bar} is left`);
        assert.ok(isInk(result.image, 200, top + 9) || isInk(result.image, 200, top + 10), `bar ${bar} has no line`);
    }

    // The node's upright is whole.
    for (let y = 20; y < 500; y++)
    {
        assert.ok(isInk(result.image, 49, y), `the upright is cut at ${y}`);
    }
});

test("short outlined boxes at the ends of branches are left as they are", () =>
{
    const image = createImage(500, 520);

    // Twelve branches drawn as lines, each ending in a box three and a half times as long
    // as it is broad: the range of a tip.
    fill(image, 48, 20, 51, 500);

    for (let tip = 0; tip < 12; tip++)
    {
        fill(image, 50, 29 + 40 * tip, 250, 31 + 40 * tip);
        outline(image, 250, 20 + 40 * tip, 320, 40 + 40 * tip);
    }

    const result = drawOutlinedBranches(image, 128);

    assert.equal(result.bars, 0);
    assert.equal(result.image, image);
});

test("two sister branches side by side are no bar", () =>
{
    const image = createImage(500, 520);

    fill(image, 48, 20, 51, 500);

    // Pairs of lines closed at the node's upright and open at the tips.
    for (let pair = 0; pair < 12; pair++)
    {
        fill(image, 50, 20 + 40 * pair, 350, 22 + 40 * pair);
        fill(image, 50, 38 + 40 * pair, 350, 40 + 40 * pair);
    }

    const result = drawOutlinedBranches(image, 128);

    assert.equal(result.bars, 0);
    assert.equal(result.image, image);
});
