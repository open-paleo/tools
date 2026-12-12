import assert from "node:assert/strict";
import { test } from "node:test";

import type { Mask, Segment } from "../src/core/types.ts";
import { drawRingNodes, dropRimSegments } from "../src/core/segments/rings.ts";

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
 * Draws a ring two pixels thick.
 *
 * @param mask - Mask set in place.
 * @param centerX - Column of its center.
 * @param centerY - Row of its center.
 * @param radius - Outer radius.
 */
function drawRing(mask: Mask, centerX: number, centerY: number, radius: number): void
{
    for (let y = centerY - radius; y <= centerY + radius; y++)
    {
        for (let x = centerX - radius; x <= centerX + radius; x++)
        {
            const distance = Math.hypot(x - centerX, y - centerY);

            if (distance <= radius + 0.5 && distance >= radius - 2)
            {
                mask.data[y * mask.width + x] = 1;
            }
        }
    }
}

/**
 * The ink of a figure and the horizontals found on it.
 */
type RingFigure = {
    /**
     * All dark ink.
     */
    ink: Mask;

    /**
     * The horizontals.
     */
    horizontals: Array<Segment>;
};

/**
 * A stem that ends on a ring at 200, 100, with a branch from the ring's top and one from
 * its bottom, each through a short upright.
 *
 * @returns The ink and the horizontals found on it.
 */
function createRingFigure(): RingFigure
{
    const ink: Mask = { width: 500, height: 200, data: new Uint8Array(500 * 200) };

    fill(ink, 40, 99, 190, 102);
    drawRing(ink, 200, 100, 10);
    fill(ink, 199, 78, 202, 91);
    fill(ink, 199, 78, 400, 81);
    fill(ink, 199, 110, 202, 123);
    fill(ink, 199, 120, 300, 123);

    const horizontals: Array<Segment> = [
        { id: "h1", orientation: "horizontal", box: { x0: 40, y0: 99, x1: 190, y1: 102 } },
        { id: "h2", orientation: "horizontal", box: { x0: 204, y0: 78, x1: 400, y1: 81 } },
        { id: "h3", orientation: "horizontal", box: { x0: 204, y0: 120, x1: 300, y1: 123 } },
    ];

    return { ink, horizontals };
}

test("an open ring that a stem ends on, with a branch over and one under, is a node", () =>
{
    const { ink, horizontals } = createRingFigure();
    const verticals = new Array<Segment>();

    assert.equal(drawRingNodes(verticals, horizontals, ink, 16, 3), 1);
    assert.equal(verticals.length, 1);
    assert.deepEqual(verticals[0].box, { x0: 199, y0: 78, x1: 201, y1: 123 });
    assert.equal(horizontals[0].box.x1, 201);
    assert.equal(horizontals[1].box.x0, 199);
    assert.equal(horizontals[2].box.x0, 199);
});

test("a ring on a node's line that is found already is left alone", () =>
{
    const { ink, horizontals } = createRingFigure();
    const verticals: Array<Segment> = [{ id: "v1", orientation: "vertical", box: { x0: 199, y0: 60, x1: 202, y1: 140 } }];

    assert.equal(drawRingNodes(verticals, horizontals, ink, 16, 3), 0);
    assert.equal(verticals.length, 1);
});

test("a ring with a branch on one side only is no node", () =>
{
    const { ink, horizontals } = createRingFigure();

    horizontals.pop();

    assert.equal(drawRingNodes([], horizontals, ink, 16, 3), 0);
});

test("an open ring at the foot of an upright, with a branch over and one under, is a node", () =>
{
    const { ink, horizontals } = createRingFigure();

    // No stem from the left: the line of the node before runs down to the ring's side.
    for (let y = 99; y < 102; y++)
    {
        ink.data.fill(0, y * ink.width + 40, y * ink.width + 190);
    }

    fill(ink, 187, 20, 191, 104);
    horizontals.shift();

    const verticals: Array<Segment> = [{ id: "v1", orientation: "vertical", box: { x0: 187, y0: 20, x1: 191, y1: 104 } }];

    assert.equal(drawRingNodes(verticals, horizontals, ink, 16, 3), 1);
    assert.equal(verticals.length, 2);
    assert.equal(verticals[1].box.y0, 78);
    assert.equal(verticals[1].box.y1, 123);
    assert.equal(horizontals.length, 3);
    assert.equal(horizontals[2].box.x0, 191);
    assert.ok(horizontals[2].box.x1 >= 199 && horizontals[2].box.x1 <= 203);
    assert.equal(horizontals[0].box.x0, verticals[1].box.x0);
});

test("an upright that ends with no ring beside it is left alone", () =>
{
    const ink: Mask = { width: 500, height: 200, data: new Uint8Array(500 * 200) };

    fill(ink, 187, 20, 191, 104);
    fill(ink, 190, 78, 400, 81);

    const verticals: Array<Segment> = [{ id: "v1", orientation: "vertical", box: { x0: 187, y0: 20, x1: 191, y1: 104 } }];
    const horizontals: Array<Segment> = [{ id: "h1", orientation: "horizontal", box: { x0: 190, y0: 78, x1: 400, y1: 81 } }];

    assert.equal(drawRingNodes(verticals, horizontals, ink, 16, 3), 0);
    assert.equal(verticals.length, 1);
    assert.equal(horizontals.length, 1);
});

test("dropRimSegments: the top and the bottom of a large open circle are no branches", () =>
{
    const ink: Mask = { width: 500, height: 200, data: new Uint8Array(500 * 200) };

    drawRing(ink, 200, 100, 28);
    fill(ink, 40, 150, 400, 153);

    const horizontals: Array<Segment> = [
        { id: "h1", orientation: "horizontal", box: { x0: 180, y0: 71, x1: 221, y1: 78 } },
        { id: "h2", orientation: "horizontal", box: { x0: 180, y0: 123, x1: 221, y1: 130 } },
        { id: "h3", orientation: "horizontal", box: { x0: 40, y0: 150, x1: 400, y1: 153 } },
    ];

    assert.equal(dropRimSegments(horizontals, ink, 34, 3), 2);
    assert.equal(horizontals.length, 1);
    assert.equal(horizontals[0].id, "h3");
});

test("dropRimSegments: the top of a box, and a short branch over a line, are kept", () =>
{
    const ink: Mask = { width: 500, height: 200, data: new Uint8Array(500 * 200) };

    // A hollow box 56 across.
    fill(ink, 172, 72, 231, 75);
    fill(ink, 172, 128, 231, 131);
    fill(ink, 172, 72, 175, 131);
    fill(ink, 228, 72, 231, 131);

    // A short branch with a long one 40 under it.
    fill(ink, 300, 60, 340, 63);
    fill(ink, 260, 100, 480, 103);

    const horizontals: Array<Segment> = [
        { id: "h1", orientation: "horizontal", box: { x0: 180, y0: 72, x1: 221, y1: 75 } },
        { id: "h2", orientation: "horizontal", box: { x0: 300, y0: 60, x1: 340, y1: 63 } },
    ];

    assert.equal(dropRimSegments(horizontals, ink, 34, 3), 0);
    assert.equal(horizontals.length, 2);
});
