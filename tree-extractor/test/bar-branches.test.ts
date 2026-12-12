import assert from "node:assert/strict";
import { test } from "node:test";

import type { Segment } from "../src/core/types.ts";
import { findBarBranches } from "../src/core/segments/hollow-bars.ts";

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

test("findBarBranches: a bar over the end of a broad vertical is a branch where a name follows it", () =>
{
    // Several node lines a few pixels apart, held as one vertical thirty pixels broad,
    // with a bar leaving its top; then the same with no name after the bar.
    const bar = { x0: 104, y0: 20, x1: 300, y1: 38 };
    const broad = createVertical(100, 130, 28, 400);
    const name = { x0: 306, y0: 22, x1: 520, y1: 36 };

    assert.equal(findBarBranches([bar], [broad], [], 10, 4, 1, [name], 28).length, 1);
    assert.equal(findBarBranches([bar], [broad], [], 10, 4, 1, [], 28).length, 0);

    // And a named bar across the middle of the broad vertical is something drawn on it.
    const across = { x0: 104, y0: 200, x1: 300, y1: 218 };
    const other = { x0: 306, y0: 202, x1: 520, y1: 216 };

    assert.equal(findBarBranches([across], [broad], [], 10, 4, 1, [other], 28).length, 0);
});
