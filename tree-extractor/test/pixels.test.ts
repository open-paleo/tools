import assert from "node:assert/strict";
import { test } from "node:test";

import type { RgbaImage } from "../src/core/types.ts";
import { MaskReader, ToneReader, paintBlock } from "../src/core/pixels.ts";

test("MaskReader: a set pixel is set, and a place off the mask is not", () =>
{
    const data = new Uint8Array(4 * 3);

    data[1 * 4 + 2] = 1;

    const pixels = new MaskReader(data, 4, 3);

    assert.equal(pixels.isSet(2, 1), true);
    assert.equal(pixels.isSet(1, 1), false);
    assert.equal(pixels.isSet(-1, 1), false);
    assert.equal(pixels.isSet(4, 1), false);
    assert.equal(pixels.isSet(2, 3), false);

    // The pixel after the end of a row is the first of the next, and still off the mask.
    data[2 * 4] = 1;
    assert.equal(pixels.isSet(4, 1), false);
});

test("ToneReader: a pixel under the given luminance is dark, and a place off the image is not", () =>
{
    const image: RgbaImage = { width: 3, height: 2, data: new Uint8ClampedArray(3 * 2 * 4).fill(255) };

    image.data.set([90, 90, 90, 255], 4 * (1 * 3 + 1));
    image.data.set([0, 0, 0, 255], 0);

    assert.equal(new ToneReader(image, 100).isDark(1, 1), true);
    assert.equal(new ToneReader(image, 80).isDark(1, 1), false);
    assert.equal(new ToneReader(image, 100).isDark(2, 1), false);
    assert.equal(new ToneReader(image, 100).isDark(0, 0), true);
    assert.equal(new ToneReader(image, 100).isDark(-1, 0), false);
    assert.equal(new ToneReader(image, 100).isDark(0, 2), false);
});

test("paintBlock: paints up to its right and bottom, and stops at the image's edges", () =>
{
    const data = new Uint8ClampedArray(4 * 4 * 4).fill(255);

    paintBlock(data, 4, 4, 2, 1, 9, 3, 0);

    assert.equal(data[4 * (1 * 4 + 2)], 0);
    assert.equal(data[4 * (2 * 4 + 3)], 0);
    assert.equal(data[4 * (2 * 4 + 3) + 3], 255);
    assert.equal(data[4 * (1 * 4 + 1)], 255);
    assert.equal(data[4 * (3 * 4 + 2)], 255);
    assert.equal(data[4 * (0 * 4 + 2)], 255);
});
