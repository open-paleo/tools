import assert from "node:assert/strict";
import { test } from "node:test";

import type { ExtractionDocument, GrayImage, Mask, Tip, TreeNode } from "../src/core/types.ts";
import { createEmptyProfile } from "../src/core/profile.ts";
import { composeStackedName, pairLevelNames, pairStackedNames } from "../src/core/level-names.ts";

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

test("pairStackedNames: letters stacked over the tips of a turned figure are paired as names", () =>
{
    const ink = createMask(500, 480);

    // Turned clockwise, a letter stacked over a tip lies right of it: six letters to each
    // name, each 8 wide across the stack and 10 along it, 10 apart, the nearest 6 from the tip.
    for (const y of [80, 240, 400])
    {
        for (let letter = 0; letter < 6; letter++)
        {
            const x = 206 + 20 * letter;

            for (let row = y - 4; row < y + 4; row++)
            {
                ink.data.fill(1, row * ink.width + x, row * ink.width + x + 10);
            }
        }
    }

    const document = createDocument(1);
    const issues = pairStackedNames(document, ink, createMask(500, 480));

    assert.equal(issues.length, 1);

    for (const tip of document.tips)
    {
        const line = document.textLines.find((row) => row.id === tip.textLine);

        assert.equal(line?.stack?.length, 6);
        assert.notEqual(line?.frame, undefined);
    }
});

test("composeStackedName: letters are set side by side on one line", () =>
{
    const source: GrayImage = { width: 40, height: 120, data: new Uint8ClampedArray(40 * 120).fill(255) };
    const letters = [{ x0: 10, y0: 10, x1: 20, y1: 22 }, { x0: 10, y0: 30, x1: 20, y1: 38 }, { x0: 10, y0: 46, x1: 20, y1: 54 }, { x0: 10, y0: 62, x1: 20, y1: 70 }];

    for (const letter of letters)
    {
        for (let y = letter.y0; y < letter.y1; y++)
        {
            source.data.fill(0, y * source.width + letter.x0, y * source.width + letter.x1);
        }
    }

    const line = composeStackedName(source, letters, 2);

    // Wider than the four letters enlarged, and one line tall: under three letters' height.
    assert.ok(line.width >= 4 * 20, `width ${line.width}`);
    assert.ok(line.height < 3 * 24 + 40, `height ${line.height}`);

    // Four runs of ink along the baseline's row above it.
    let runs = 0;
    let inked = false;
    const row = Math.floor(line.height / 2) - 4;

    for (let x = 0; x < line.width; x++)
    {
        const dark = line.data[row * line.width + x] < 128;

        runs += dark && !inked ? 1 : 0;
        inked = dark;
    }

    assert.equal(runs, 4);
});
