// Tests for the steps that drop tips lying on the time axis and tips that are debris.

import assert from "node:assert/strict";
import { test } from "node:test";

import type { ExtractionDocument, TextLine, Tip, TreeNode } from "../src/core/types.ts";
import { dropAxisTips } from "../src/core/tips/axis-tips.ts";
import { removeNumericDebrisTips } from "../src/core/tips/debris-tips.ts";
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

/**
 * Reads a document with two named tips and a third on a short stub whose row begins
 * before the node's line or after it.
 *
 * @param rowStart - Where the third tip's row begins; the node's line stands at 20.
 * @returns The document after the step.
 */
function removeDebrisBesideLine(rowStart: number): ExtractionDocument
{
    const rows: Array<TextLine> = [
        { id: "l1", box: { x0: 306, y0: 54, x1: 400, y1: 66 }, glyphCount: 12, role: "tip", ocr: { text: "Aaaaaaaa", confidence: 90 } },
        { id: "l2", box: { x0: 306, y0: 134, x1: 400, y1: 146 }, glyphCount: 12, role: "tip", ocr: { text: "Bbbbbbbb", confidence: 90 } },
        { id: "l3", box: { x0: rowStart, y0: 94, x1: rowStart + 60, y1: 106 }, glyphCount: 6, role: "tip", ocr: { text: "RY ati", confidence: 27 } },
    ];
    const document = createDocument([createTip("t1", 300, 60, "l1"), createTip("t2", 300, 140, "l2"), createTip("t3", 28, 100, "l3")], rows);

    document.profile.timeScaled.axis = null;
    document.tips[0].label = "Aaaaaaaa";
    document.tips[1].label = "Bbbbbbbb";
    document.tips[2].label = "RY ati";
    document.tips[2].match = { name: "Aaaaaaaa", similarity: 0.25, margin: 0.05, accepted: false, source: "list" };
    removeNumericDebrisTips(document, 36, 36);

    return document;
}

test("removeNumericDebrisTips: a row across its tip's own node line, read with little confidence, is a drawing", () =>
{
    const document = removeDebrisBesideLine(14);

    assert.equal(document.tips.length, 2);
    assert.equal(document.textLines[2].role, "unassigned");
});

test("removeNumericDebrisTips: a row that begins after the node's line keeps its tip", () =>
{
    const document = removeDebrisBesideLine(34);

    assert.equal(document.tips.length, 3);
});
