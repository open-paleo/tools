import assert from "node:assert/strict";
import { test } from "node:test";

import type { RgbaImage } from "../src/core/types.ts";
import { eraseTinyLettering, removeBranchMarks } from "../src/core/grounds.ts";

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
 * @param value - The gray.
 */
function fill(image: RgbaImage, x0: number, y0: number, x1: number, y1: number, value: number): void
{
    for (let y = Math.max(0, y0); y < Math.min(image.height, y1); y++)
    {
        for (let x = Math.max(0, x0); x < Math.min(image.width, x1); x++)
        {
            const offset = 4 * (y * image.width + x);

            image.data[offset] = value;
            image.data[offset + 1] = value;
            image.data[offset + 2] = value;
        }
    }
}

/**
 * Draws a circle, solid or as an outline.
 *
 * @param image - Image set in place.
 * @param centerX - Column of its center.
 * @param centerY - Row of its center.
 * @param radius - Radius.
 * @param solid - Whether it is filled.
 */
function drawCircle(image: RgbaImage, centerX: number, centerY: number, radius: number, solid: boolean): void
{
    for (let y = centerY - radius; y <= centerY + radius; y++)
    {
        for (let x = centerX - radius; x <= centerX + radius; x++)
        {
            const distance = Math.hypot(x - centerX, y - centerY);

            if (distance <= radius + 0.5)
            {
                fill(image, x, y, x + 1, y + 1, solid || distance >= radius - 1 ? 0 : 255);
            }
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
    return image.data[4 * (y * image.width + x)] < 128;
}

test("open and solid marks are taken off a branch, and the branch runs through", () =>
{
    const image = createImage(2000, 200);

    // A branch three pixels thick with forty marks on it, open and solid by turns.
    fill(image, 20, 99, 1980, 102, 0);

    for (let mark = 0; mark < 40; mark++)
    {
        drawCircle(image, 100 + 40 * mark, 100, 6, mark % 2 === 0);
    }

    const result = removeBranchMarks(image, 27);

    assert.equal(result.grounds, 40);

    for (let x = 20; x < 1980; x++)
    {
        assert.ok(isDark(result.image, x, 100), `the branch is broken at ${x}`);
    }

    // Nothing of a mark is left above or below the branch.
    let left = 0;

    for (let x = 90; x < 1700; x++)
    {
        left += isDark(result.image, x, 95) || isDark(result.image, x, 105) ? 1 : 0;
    }

    assert.equal(left, 0);
});

test("a few dots on a drawing's lines are not marks", () =>
{
    const image = createImage(600, 200);

    fill(image, 20, 99, 580, 102, 0);

    for (let mark = 0; mark < 6; mark++)
    {
        drawCircle(image, 100 + 40 * mark, 100, 6, true);
    }

    assert.equal(removeBranchMarks(image, 27).image, image);
});

test("a figure with no marks on its lines is left as it is", () =>
{
    const image = createImage(400, 300);

    fill(image, 40, 100, 360, 103, 0);
    fill(image, 40, 60, 43, 240, 0);

    assert.equal(removeBranchMarks(image, 27).image, image);
});

test("numbers far smaller than the type are erased, and the dot of an i is not", () =>
{
    const image = createImage(900, 500);

    // A branch, and under it three hundred blots of four pixels.
    fill(image, 20, 40, 880, 43, 0);

    for (let blot = 0; blot < 300; blot++)
    {
        fill(image, 30 + 14 * (blot % 60), 60 + 12 * Math.floor(blot / 60), 34 + 14 * (blot % 60), 65 + 12 * Math.floor(blot / 60), 0);
    }

    // Letters of the type, 24 tall, one of them with a dot over it.
    for (let letter = 0; letter < 12; letter++)
    {
        fill(image, 100 + 30 * letter, 400, 104 + 30 * letter, 424, 0);
    }

    fill(image, 100, 392, 104, 396, 0);

    const result = eraseTinyLettering(image, 24);

    assert.equal(result.grounds, 300);
    assert.ok(!isDark(result.image, 31, 62));
    assert.ok(isDark(result.image, 101, 393), "the dot was erased");
    assert.ok(isDark(result.image, 400, 41), "the branch was erased");
});

test("a few specks on a figure are not lettering", () =>
{
    const image = createImage(400, 300);

    for (let speck = 0; speck < 50; speck++)
    {
        fill(image, 20 + 7 * speck, 50, 23 + 7 * speck, 53, 0);
    }

    assert.equal(eraseTinyLettering(image, 24).image, image);
});
