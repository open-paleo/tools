import assert from "node:assert/strict";
import { test } from "node:test";

import type { RgbaImage } from "../src/core/types.ts";
import { drawSquareMarkers } from "../src/core/tip-squares.ts";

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
 * Draws a green square with a black outline two pixels thick.
 *
 * @param image - Image set in place.
 * @param x - Left of the outline.
 * @param y - Top of the outline.
 */
function drawSquare(image: RgbaImage, x: number, y: number): void
{
    fill(image, x, y, x + 16, y + 24, [0, 0, 0]);
    fill(image, x + 2, y + 2, x + 14, y + 22, [120, 200, 60]);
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

    return image.data[offset] < 128 && image.data[offset + 1] < 128;
}

test("squares of color at the ends of branches become the ends of the branches", () =>
{
    const image = createImage(400, 400);

    // Eight branches from a node line, each ending on a square; and one square in a legend.
    fill(image, 40, 30, 43, 370, [0, 0, 0]);

    for (let tip = 0; tip < 8; tip++)
    {
        fill(image, 40, 41 + 44 * tip, 200, 44 + 44 * tip, [0, 0, 0]);
        drawSquare(image, 200, 30 + 44 * tip);
    }

    drawSquare(image, 330, 30);

    const result = drawSquareMarkers(image, 140, 14);

    assert.equal(result.markers, 8);

    // The first square is gone, its outline with it, and the branch ends inside where it was.
    assert.ok(!isDark(result.image, 201, 32), "the outline is left");
    assert.ok(!isDark(result.image, 208, 36), "the square is left");
    assert.ok(isDark(result.image, 205, 42), "the branch does not run into the square's place");
    assert.ok(!isDark(result.image, 214, 42), "the branch runs to the name");

    // The legend's square is as it was.
    assert.ok(isDark(result.image, 331, 32));
});

test("a few squares of color are left as they are", () =>
{
    const image = createImage(400, 300);

    for (let tip = 0; tip < 3; tip++)
    {
        fill(image, 40, 41 + 44 * tip, 200, 44 + 44 * tip, [0, 0, 0]);
        drawSquare(image, 200, 30 + 44 * tip);
    }

    assert.equal(drawSquareMarkers(image, 140, 14).image, image);
});

test("a square whose dashed outline lies over its corners is still a marker, and its branch's end is given", () =>
{
    const image = createImage(400, 400);

    fill(image, 40, 30, 43, 370, [0, 0, 0]);

    for (let tip = 0; tip < 8; tip++)
    {
        const top = 30 + 44 * tip;

        fill(image, 40, 41 + 44 * tip, 200, 44 + 44 * tip, [0, 0, 0]);
        drawSquare(image, 200, top);

        // Dashes of the outline over the four corner pixels of the color.
        for (const x of [202, 203, 212, 213])
        {
            fill(image, x, top + 2, x + 1, top + 5, [0, 0, 0]);
            fill(image, x, top + 19, x + 1, top + 22, [0, 0, 0]);
        }
    }

    const result = drawSquareMarkers(image, 140, 14);

    assert.equal(result.markers, 8);
    assert.equal(result.ends.length, 8);
    assert.ok(Math.abs(result.ends[0].y - 42) <= 1);
    assert.ok(result.ends[0].x > 200 && result.ends[0].x < 216);
});
