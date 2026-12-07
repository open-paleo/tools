import assert from "node:assert/strict";
import { test } from "node:test";

import type { RgbaImage } from "../src/core/types.ts";
import { eraseDottedLines, joinDashedLines } from "../src/core/dots.ts";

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
    for (let y = y0; y < y1; y++)
    {
        for (let x = x0; x < x1; x++)
        {
            const offset = 4 * (y * image.width + x);

            image.data[offset] = color[0];
            image.data[offset + 1] = color[1];
            image.data[offset + 2] = color[2];
        }
    }
}

/**
 * Tells whether a pixel is dark.
 *
 * @param image - The image.
 * @param x - Column.
 * @param y - Row.
 * @returns Whether it is.
 */
function isDark(image: RgbaImage, x: number, y: number): boolean
{
    const offset = 4 * (y * image.width + x);

    return image.data[offset] < 128 && image.data[offset + 1] < 128 && image.data[offset + 2] < 128;
}

/**
 * A node's line with a stub, three dashes after it, and an outlined square the dashes run to.
 *
 * @param color - Fill of the square.
 * @returns The image.
 */
function createDashedTip(color: Array<number>): RgbaImage
{
    const image = createImage(400, 200);

    fill(image, 50, 20, 53, 180, [0, 0, 0]);
    fill(image, 53, 100, 62, 102, [0, 0, 0]);

    for (const x of [66, 80, 94])
    {
        fill(image, x, 100, x + 10, 102, [0, 0, 0]);
    }

    fill(image, 108, 89, 124, 113, [0, 0, 0]);
    fill(image, 110, 91, 122, 111, color);

    return image;
}

test("three dashes from the tree to a square of color are drawn as a solid branch", () =>
{
    const marked = joinDashedLines(createDashedTip([40, 170, 110]), 140);

    assert.ok(marked.lines >= 1);
    assert.equal(isDark(marked.image, 78, 100), true);
    assert.equal(isDark(marked.image, 106, 100), true);

    // The same dashes to a square with no color in it are left as they are.
    const plain = joinDashedLines(createDashedTip([255, 255, 255]), 140);

    assert.equal(plain.lines, 0);
    assert.equal(isDark(plain.image, 78, 100), false);
});

/**
 * A column of dots two pixels across and five apart, from one row to another.
 *
 * @param image - Image set in place.
 * @param from - Row of the first dot.
 * @param count - Number of dots.
 */
function drawDots(image: RgbaImage, from: number, count: number): void
{
    for (let index = 0; index < count; index++)
    {
        fill(image, 100, from + 5 * index, 102, from + 5 * index + 2, [90, 90, 90]);
    }
}

test("a stretch of a dotted line between two branches that cross it is erased with the line", () =>
{
    const image = createImage(300, 200);

    // Ten dots, a branch across the line, six dots, another branch.
    drawDots(image, 20, 10);
    fill(image, 40, 71, 260, 74, [0, 0, 0]);
    drawDots(image, 80, 6);
    fill(image, 40, 111, 260, 114, [0, 0, 0]);

    const cleaned = eraseDottedLines(image);

    assert.equal(cleaned.lines, 1);
    assert.equal(cleaned.image.data[4 * (20 * 300 + 100)], 255);
    assert.equal(cleaned.image.data[4 * (80 * 300 + 100)], 255);
    assert.equal(cleaned.image.data[4 * (105 * 300 + 100)], 255);

    // Six dots with no dotted line in their column stay.
    const alone = createImage(300, 200);

    drawDots(alone, 80, 6);

    assert.equal(eraseDottedLines(alone).lines, 0);
});
