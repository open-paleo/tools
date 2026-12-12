import assert from "node:assert/strict";
import { test } from "node:test";

import type { Mask, Segment } from "../src/core/types.ts";
import { squareRoundedCorners } from "../src/core/segments/corners.ts";

/**
 * Sets ink at the bow of a corner between the end of a vertical and the start of a branch.
 *
 * @param ink - Mask set in place.
 * @param cornerX - Column of the vertical.
 * @param cornerY - Row of the vertical's end.
 * @param branchX - Column the branch begins at.
 * @param branchY - Row of the branch.
 */
function drawBow(ink: Mask, cornerX: number, cornerY: number, branchX: number, branchY: number): void
{
    const x = Math.round(branchX + 0.707 * (cornerX - branchX));
    const y = Math.round(cornerY + 0.707 * (branchY - cornerY));

    ink.data[y * ink.width + x] = 1;
}

test("shoulders that run a long way down are squared, and a node that is all corner gets a line", () =>
{
    const ink: Mask = { width: 900, height: 700, data: new Uint8Array(900 * 700) };
    const verticals = new Array<Segment>();
    const horizontals = new Array<Segment>();

    // Three nodes, each a straight piece with a shoulder 20 across and 60 down at each end.
    for (let node = 0; node < 3; node++)
    {
        const x = 100 + 250 * node;

        verticals.push({ id: `v${node + 1}`, orientation: "vertical", box: { x0: x, y0: 200, x1: x + 2, y1: 300 } });
        horizontals.push({ id: `h${2 * node + 1}`, orientation: "horizontal", box: { x0: x + 21, y0: 139, x1: x + 200, y1: 141 } });
        horizontals.push({ id: `h${2 * node + 2}`, orientation: "horizontal", box: { x0: x + 21, y0: 359, x1: x + 200, y1: 361 } });
        drawBow(ink, x + 1, 200, x + 21, 140);
        drawBow(ink, x + 1, 300, x + 21, 360);
    }

    // A branch that ends at 400, 550, and two that begin 20 on, 50 above and 50 below.
    horizontals.push({ id: "h7", orientation: "horizontal", box: { x0: 200, y0: 549, x1: 400, y1: 551 } });
    horizontals.push({ id: "h8", orientation: "horizontal", box: { x0: 420, y0: 499, x1: 700, y1: 501 } });
    horizontals.push({ id: "h9", orientation: "horizontal", box: { x0: 420, y0: 599, x1: 700, y1: 601 } });
    drawBow(ink, 400, 550, 420, 500);
    drawBow(ink, 400, 550, 420, 600);

    // Small corners only: the shoulders are out of reach, and nothing is done.
    assert.equal(squareRoundedCorners(verticals, horizontals, ink, 40), 0);

    assert.equal(squareRoundedCorners(verticals, horizontals, ink, 40, 80), 8);
    assert.equal(verticals[0].box.y0, 139);
    assert.equal(verticals[0].box.y1, 361);
    assert.equal(horizontals[0].box.x0, 100);
    assert.equal(verticals.length, 4);
    assert.deepEqual(verticals[3].box, { x0: 399, y0: 499, x1: 401, y1: 601 });
    assert.equal(horizontals[7].box.x0, 399);
});
