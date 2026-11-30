import assert from "node:assert/strict";
import { test } from "node:test";

import type { Segment } from "../src/core/types.ts";
import { findBarBranches } from "../src/core/segments.ts";

/**
 * Makes a vertical segment.
 *
 * @param x0 - Left.
 * @param x1 - Right, exclusive.
 * @param y0 - Top.
 * @param y1 - Bottom, exclusive.
 * @returns The segment.
 */
function createVertical(x0: number, x1: number, y0: number, y1: number): Segment
{
    return { id: "v1", orientation: "vertical", box: { x0, y0, x1, y1 } };
}

test("findBarBranches: a bar that begins a few pixels right of its node's line is a branch", () =>
{
    const found = findBarBranches([{ x0: 106, y0: 40, x1: 400, y1: 56 }], [createVertical(100, 104, 20, 120)], [], 10, 4, 1);

    assert.equal(found.length, 1);
    assert.equal(found[0].box.x0, 100);
    assert.equal(found[0].box.x1, 400);
});

test("findBarBranches: a bar that is one piece of ink with its node's line is a branch", () =>
{
    // The bar's box begins where the line does, and the line lies in its first columns.
    const found = findBarBranches([{ x0: 100, y0: 40, x1: 400, y1: 56 }], [createVertical(101, 105, 20, 120)], [], 10, 4, 1);

    assert.equal(found.length, 1);
    assert.equal(found[0].box.x1, 400);
});

test("findBarBranches: a line well inside a bar is not its node's line", () =>
{
    const found = findBarBranches([{ x0: 100, y0: 40, x1: 400, y1: 56 }], [createVertical(140, 144, 20, 120)], [], 10, 4, 1);

    assert.equal(found.length, 0);
});
