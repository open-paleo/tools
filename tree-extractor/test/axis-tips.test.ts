// Tests for the step that drops tips lying on the time axis.

import assert from "node:assert/strict";
import { test } from "node:test";

import type { ExtractionDocument, TextLine, Tip, TreeNode } from "../src/core/types.ts";
import { dropAxisTips } from "../src/core/pipeline.ts";
import { createEmptyProfile } from "../src/core/profile.ts";

/**
 * Builds a document of tips under one node, with an axis line read at heights 150 to 160.
 *
 * @param tips - The tips.
 * @param rows - The rows.
 * @returns The document.
 */
function createDocument(tips: Array<Tip>, rows: Array<TextLine>): ExtractionDocument
{
    const children = new Array<string>();

    for (const tip of tips)
    {
        children.push(tip.id);
    }

    const root: TreeNode = { id: "n1", x: 20, y0: 40, y1: 160, attachY: null, parent: null, children, textLine: null, label: null, source: "traced", age: null };
    const profile = createEmptyProfile();

    profile.timeScaled.axis = { x0: 60, y0: 150, x1: 500, y1: 160 };

    return {
        version: 1,
        image: { width: 600, height: 200, source: null, region: null, quarterTurns: 0 },
        horizontals: [],
        verticals: [],
        textLines: rows,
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

/**
 * Makes a tip.
 *
 * @param id - Identifier.
 * @param x - Branch end.
 * @param y - Height.
 * @param textLine - Row of its name, or null.
 * @returns The tip.
 */
function createTip(id: string, x: number, y: number, textLine: string | null): Tip
{
    return { id, x, y, parent: "n1", textLine, label: null, match: null, source: "traced", age: null };
}

test("dropAxisTips: a tip on the axis line is dropped, with a row or without", () =>
{
    const rows: Array<TextLine> = [{ id: "l1", box: { x0: 510, y0: 149, x1: 560, y1: 161 }, glyphCount: 5, role: "tip", ocr: null }];
    const document = createDocument([createTip("t1", 300, 60, null), createTip("t2", 505, 155, "l1"), createTip("t3", 55, 158, null)], rows);

    assert.equal(dropAxisTips(document, 12).length, 2);
    assert.equal(document.tips.length, 1);
    assert.equal(document.tips[0].id, "t1");
});

test("dropAxisTips: a tip with a row of its own that ends clear of the line is kept", () =>
{
    const rows: Array<TextLine> = [{ id: "l1", box: { x0: 52, y0: 134, x1: 200, y1: 146 }, glyphCount: 12, role: "tip", ocr: null }];
    const document = createDocument([createTip("t1", 300, 60, null), createTip("t2", 50, 140, "l1"), createTip("t3", 80, 140, null)], rows);
    const issues = dropAxisTips(document, 12);

    // The one without a row, at the same height, is still dropped.
    assert.equal(issues.length, 1);
    assert.equal(document.tips.length, 2);
    assert.equal(document.tips[1].id, "t2");
});
