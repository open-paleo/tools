import assert from "node:assert/strict";
import { test } from "node:test";

import type { ExtractionDocument, RgbaImage, Tip, TreeNode } from "../src/core/types.ts";
import { createEmptyProfile } from "../src/core/profile.ts";
import { splitLadderNodes } from "../src/core/ladders.ts";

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
 * Fills a rectangle with black.
 *
 * @param image - Image set in place.
 * @param x0 - Left.
 * @param y0 - Top.
 * @param x1 - Right, exclusive.
 * @param y1 - Bottom, exclusive.
 */
function fill(image: RgbaImage, x0: number, y0: number, x1: number, y1: number): void
{
    for (let y = y0; y < y1; y++)
    {
        for (let x = x0; x < x1; x++)
        {
            const offset = 4 * (y * image.width + x);

            image.data[offset] = 0;
            image.data[offset + 1] = 0;
            image.data[offset + 2] = 0;
        }
    }
}

/**
 * Makes a tip under the first node.
 *
 * @param id - Identifier.
 * @param x - Branch end.
 * @param y - Height.
 * @returns The tip.
 */
function createTip(id: string, x: number, y: number): Tip
{
    return { id, x, y, parent: "n1", textLine: null, label: null, match: null, source: "traced", age: null };
}

/**
 * Builds a document of one node, at x 20 from y 40 to y 160, with three tips.
 *
 * @param tips - The tips.
 * @returns The document.
 */
function createDocument(tips: Array<Tip>): ExtractionDocument
{
    const root: TreeNode = { id: "n1", x: 20, y0: 40, y1: 160, attachY: null, parent: null, children: tips.map((tip) => tip.id), textLine: null, label: null, source: "traced", age: null };
    const profile = createEmptyProfile();

    profile.lineThickness = 3;

    return {
        version: 1,
        image: { width: 400, height: 200, source: null, region: null, quarterTurns: 0 },
        horizontals: [],
        verticals: [],
        textLines: [],
        nodes: [root],
        tips,
        root: "n1",
        qc: [],
        rejectedVerticals: [],
        branches: [],
        glyphHeight: 12,
        profile,
        timings: {},
    };
}

test("splitLadderNodes: two of three branches that leave a second upright get a node of their own", () =>
{
    const image = createImage(400, 200);

    // The node's line with one branch at its top; a connector to a second line ten pixels
    // right, which holds the other two.
    fill(image, 19, 40, 22, 102);
    fill(image, 20, 39, 300, 42);
    fill(image, 20, 99, 32, 102);
    fill(image, 30, 80, 33, 162);
    fill(image, 30, 79, 300, 82);
    fill(image, 30, 159, 300, 162);

    const document = createDocument([createTip("t1", 300, 40), createTip("t2", 300, 80), createTip("t3", 300, 160)]);
    const issues = splitLadderNodes(document, image);

    assert.equal(issues.length, 1);
    assert.equal(document.nodes.length, 2);

    const second = document.nodes[1];

    assert.deepEqual(second.children, ["t2", "t3"]);
    assert.deepEqual(document.nodes[0].children, ["t1", second.id]);
    assert.equal(document.tips[1].parent, second.id);
});

test("splitLadderNodes: a node of three branches on one line is left as it is", () =>
{
    const image = createImage(400, 200);

    fill(image, 19, 40, 22, 162);
    fill(image, 20, 39, 300, 42);
    fill(image, 20, 79, 300, 82);
    fill(image, 20, 159, 300, 162);

    const document = createDocument([createTip("t1", 300, 40), createTip("t2", 300, 80), createTip("t3", 300, 160)]);
    const issues = splitLadderNodes(document, image);

    assert.equal(issues.length, 0);
    assert.equal(document.nodes.length, 1);
});

test("splitLadderNodes: a second line that spans every branch is the node's own, drawn double", () =>
{
    const image = createImage(400, 200);

    fill(image, 19, 40, 22, 162);
    fill(image, 30, 40, 33, 162);
    fill(image, 20, 39, 300, 42);
    fill(image, 20, 79, 300, 82);
    fill(image, 20, 159, 300, 162);

    const document = createDocument([createTip("t1", 300, 40), createTip("t2", 300, 80), createTip("t3", 300, 160)]);
    const issues = splitLadderNodes(document, image);

    assert.equal(issues.length, 0);
    assert.equal(document.nodes.length, 1);
});
