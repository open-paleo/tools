import assert from "node:assert/strict";
import { test } from "node:test";

import type { Box, Mask } from "../src/core/types.ts";
import { extractSegments } from "../src/core/segments.ts";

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

/**
 * Line art with the rows of text beside it.
 */
type Figure = {
    /**
     * The line art.
     */
    lineArt: Mask;

    /**
     * The rows, each widened by a glyph past its letters.
     */
    textRows: Array<Box>;

    /**
     * The same rows, as the reach of their letters.
     */
    reachRows: Array<Box>;
};

/**
 * A node's line at 200 with a tip's branch at its upper end, and the rows of two
 * names: a clade's left of the line, ending at it, and the tip's after the branch.
 *
 * @param glyph - Letter height, and how far each row is widened past its letters.
 * @param length - Length of the branch.
 * @returns The line art and the rows, widened and not.
 */
function createFigure(glyph: number, length: number): Figure
{
    const lineArt: Mask = { width: 700, height: 300, data: new Uint8Array(700 * 300) };

    fill(lineArt, 200, 100, 207, 220);
    fill(lineArt, 200, 100, 207 + length, 107);

    const clade: Box = { x0: 20, y0: 70, x1: 198, y1: 135 };
    const name: Box = { x0: 212 + length, y0: 80, x1: 600, y1: 130 };
    const textRows = new Array<Box>();

    for (const row of [clade, name])
    {
        textRows.push({ x0: row.x0 - glyph, y0: row.y0 - 2, x1: row.x1 + glyph, y1: row.y1 + 2 });
    }

    return { lineArt, textRows, reachRows: textRows };
}

test("a short branch between a clade's name and a tip's is not clipped away by their margins", () =>
{
    const { lineArt, textRows, reachRows } = createFigure(40, 60);
    const found = extractSegments(lineArt, 14, 12, 0, 0, null, 40, textRows, 0.4, null, reachRows, null);
    let branch: Box | null = null;

    for (const horizontal of found.horizontals)
    {
        branch = horizontal.box.y0 <= 104 && horizontal.box.y1 >= 103 ? horizontal.box : branch;
    }

    assert.ok(branch !== null, "the branch was clipped away");
    assert.ok(branch.x0 <= 209, `the branch begins at ${branch.x0}, off its node's line`);
    assert.ok(branch.x1 - branch.x0 >= 14);
});

test("a dot's breadth of line on a node's line inside a name's margin is still clipped", () =>
{
    const { lineArt, textRows, reachRows } = createFigure(40, 16);
    const found = extractSegments(lineArt, 14, 12, 0, 0, null, 40, textRows, 0.4, null, reachRows, null);

    for (const horizontal of found.horizontals)
    {
        assert.ok(!(horizontal.box.y0 <= 104 && horizontal.box.y1 >= 103), "a piece 23 pixels long was kept");
    }
});

test("two pairs of tips one under the other stay two nodes when their branches went with the names", () =>
{
    const lineArt: Mask = { width: 500, height: 300, data: new Uint8Array(500 * 300) };

    // Lines 8 thick: two uprights 14 apart, a branch 34 long at each of their ends.
    fill(lineArt, 200, 100, 208, 130);
    fill(lineArt, 200, 144, 208, 174);

    for (const y of [100, 122, 144, 166])
    {
        fill(lineArt, 200, y, 242, y + 8);
    }

    // A support value stands beside the gap between the two.
    const ink: Mask = { width: 500, height: 300, data: lineArt.data.slice() };

    fill(ink, 184, 128, 194, 146);

    const textRows = new Array<Box>();

    // Each name's row begins at its branch, widened by a glyph of 17.
    for (const y of [100, 122, 144, 166])
    {
        textRows.push({ x0: 193, y0: y - 6, x1: 420, y1: y + 14 });
    }

    const found = extractSegments(lineArt, 14, 12, 20, 20, ink, 17, textRows, 0.4, null, textRows, null);
    let uprights = 0;

    for (const vertical of found.verticals)
    {
        uprights += vertical.box.x0 <= 201 && vertical.box.x1 >= 207 ? 1 : 0;
    }

    assert.equal(uprights, 2);
});

test("the upright of a pair of tips is kept inside a row of text that ran over it", () =>
{
    const lineArt: Mask = { width: 500, height: 300, data: new Uint8Array(500 * 300) };

    // Lines 8 thick: an upright 34 tall with a branch at each end, letters 21 tall.
    fill(lineArt, 200, 100, 208, 134);
    fill(lineArt, 200, 100, 236, 108);
    fill(lineArt, 200, 126, 236, 134);

    // One row from the number before the upright to the names after it.
    const row: Box = { x0: 140, y0: 98, x1: 420, y1: 136 };
    const found = extractSegments(lineArt, 16, 16, 20, 20, lineArt, 21, [row], 0.4, [row], [row], null);
    let uprights = 0;

    for (const vertical of found.verticals)
    {
        uprights += vertical.box.x0 <= 201 && vertical.box.x1 >= 207 && vertical.box.y1 - vertical.box.y0 >= 30 ? 1 : 0;
    }

    assert.equal(uprights, 1);
});
