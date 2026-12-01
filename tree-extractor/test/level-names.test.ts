import assert from "node:assert/strict";
import { test } from "node:test";

import type { ExtractionDocument, Mask, Tip, TreeNode } from "../src/core/types.ts";
import { createEmptyProfile } from "../src/core/profile.ts";
import { pairLevelNames } from "../src/core/level-names.ts";

/**
 * An empty mask.
 *
 * @param width - Width.
 * @param height - Height.
 * @returns The mask.
 */
function createMask(width: number, height: number): Mask
{
    return { width, height, data: new Uint8Array(width * height) };
}

/**
 * Draws a word set on its side, reading down the mask: strokes one under another.
 *
 * @param mask - Mask set in place.
 * @param x0 - Left of the word's column.
 * @param x1 - Right, exclusive: the letter height.
 * @param y0 - Where the word starts.
 * @param y1 - Where it ends.
 */
function drawSidewaysWord(mask: Mask, x0: number, x1: number, y0: number, y1: number): void
{
    for (let y = y0; y + 6 <= y1; y += 10)
    {
        for (let row = y; row < y + 6; row++)
        {
            mask.data.fill(1, row * mask.width + x0, row * mask.width + x1);
        }
    }
}

/**
 * Builds a turned document of three tips under one node, tips at x 200.
 *
 * @param turns - Quarter turns the figure took.
 * @returns The document.
 */
function createDocument(turns: number): ExtractionDocument
{
    const tips = new Array<Tip>();

    for (const [id, y] of [["t1", 80], ["t2", 240], ["t3", 400]] as Array<[string, number]>)
    {
        tips.push({ id, x: 200, y, parent: "n1", textLine: null, label: null, match: null, source: "traced", age: null });
    }

    const root: TreeNode = { id: "n1", x: 40, y0: 80, y1: 400, attachY: null, parent: null, children: ["t1", "t2", "t3"], textLine: null, label: null, source: "traced", age: null };

    return {
        version: 1,
        image: { width: 500, height: 480, source: null, region: null, quarterTurns: turns },
        horizontals: [],
        verticals: [],
        textLines: [],
        nodes: [root],
        tips,
        root: "n1",
        qc: [],
        rejectedVerticals: [],
        branches: [],
        glyphHeight: 14,
        profile: createEmptyProfile(),
        timings: {},
    };
}

test("pairLevelNames: names on their side at the tips of a turned figure are paired in a frame turned back", () =>
{
    const ink = createMask(500, 480);

    // A name centered on each tip's height, just right of the tip, reading down.
    for (const y of [80, 240, 400])
    {
        drawSidewaysWord(ink, 210, 224, y - 60, y + 60);
    }

    // The second name has a second line, farther from its tip.
    drawSidewaysWord(ink, 232, 246, 190, 290);

    const document = createDocument(1);
    const issues = pairLevelNames(document, ink, createMask(500, 480));

    assert.equal(issues.length, 1);
    assert.equal(document.textLines.length, 3);

    for (const tip of document.tips)
    {
        assert.notEqual(tip.textLine, null);
    }

    const second = document.textLines.find((line) => line.id === document.tips[1].textLine);

    assert.equal(second?.lines?.length, 2);
    assert.notEqual(second?.frame, undefined);
});

test("pairLevelNames: a figure that was not turned is left as it is", () =>
{
    const ink = createMask(500, 480);

    for (const y of [80, 240, 400])
    {
        drawSidewaysWord(ink, 210, 224, y - 60, y + 60);
    }

    const document = createDocument(0);

    assert.equal(pairLevelNames(document, ink, createMask(500, 480)).length, 0);
    assert.equal(document.textLines.length, 0);
});
