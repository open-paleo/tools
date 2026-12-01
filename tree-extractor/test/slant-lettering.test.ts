import assert from "node:assert/strict";
import { test } from "node:test";

import type { Mask } from "../src/core/types.ts";
import { restoreLettering } from "../src/core/slant.ts";

/**
 * Sets a rectangle of a mask.
 *
 * @param mask - Mask set in place.
 * @param x0 - Left.
 * @param y0 - Top.
 * @param x1 - Right, exclusive.
 * @param y1 - Bottom, exclusive.
 */
function fill(mask: Mask, x0: number, y0: number, x1: number, y1: number): void
{
    for (let y = y0; y < y1; y++)
    {
        mask.data.fill(1, y * mask.width + x0, y * mask.width + x1);
    }
}

test("a word that passed for line art is lettering again, and a branch's stub is not", () =>
{
    const ink: Mask = { width: 300, height: 120, data: new Uint8Array(300 * 120) };

    // A word of letters run together: six upright strokes 16 tall on a bar along the foot.
    for (let stroke = 0; stroke < 6; stroke++)
    {
        fill(ink, 100 + 12 * stroke, 20, 104 + 12 * stroke, 36);
    }

    fill(ink, 100, 33, 164, 36);

    // The end of a branch a little off the level: 40 long, 4 thick, 12 down over its length.
    for (let step = 0; step < 40; step++)
    {
        fill(ink, 40 + step, 70 + Math.floor((12 * step) / 40), 41 + step, 74 + Math.floor((12 * step) / 40));
    }

    // An upright stub, thin.
    fill(ink, 20, 20, 23, 40);

    const lines: Mask = { width: 300, height: 120, data: new Uint8Array(ink.data) };
    const restored = restoreLettering(ink, lines, 16);

    assert.equal(lines.data[25 * 300 + 101], 0, "the word is still line art");
    assert.equal(restored.data[25 * 300 + 101], 1);
    assert.equal(lines.data[72 * 300 + 45], 1, "the branch's end was taken for lettering");
    assert.equal(lines.data[30 * 300 + 21], 1, "the stub was taken for lettering");
});
