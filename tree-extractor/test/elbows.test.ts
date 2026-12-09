// Tests for the tips recovered at the ends of elbows.
import assert from "node:assert/strict";
import { test } from "node:test";

import type { ExtractionDocument, Segment, TextLine } from "../src/core/types.ts";
import { recoverElbowTips } from "../src/core/elbows.ts";
import { createEmptyProfile } from "../src/core/profile.ts";

/**
 * Makes an upright or a level line.
 *
 * @param id - Identifier.
 * @param orientation - Which way it runs.
 * @param x0 - Left.
 * @param y0 - Top.
 * @param x1 - Right.
 * @param y1 - Bottom.
 * @returns The segment.
 */
function createSegment(id: string, orientation: "horizontal" | "vertical", x0: number, y0: number, x1: number, y1: number): Segment
{
    return { id, orientation, box: { x0, y0, x1, y1 } };
}

/**
 * Makes a row of text.
 *
 * @param id - Identifier.
 * @param x0 - Left.
 * @param middle - Middle height.
 * @param role - What the row is.
 * @returns The row.
 */
function createRow(id: string, x0: number, middle: number, role: "tip" | "unassigned"): TextLine
{
    return { id, box: { x0, y0: middle - 6, x1: x0 + 120, y1: middle + 6 }, glyphCount: 10, role, ocr: null };
}

test("recoverElbowTips: an elbow that leads to a node made at the next elbow gets its tip too", () =>
{
    // Two elbows in a row, each with a name at its upper end; the second ends at a tip. The
    // level line between them stops ten pixels short of the second, at a rounded corner.
    const document: ExtractionDocument = {
        version: 1,
        image: { width: 400, height: 200, source: null, region: null, quarterTurns: 0 },
        horizontals: [createSegment("h1", "horizontal", 52, 99, 78, 101)],
        verticals: [createSegment("v1", "vertical", 49, 60, 52, 100), createSegment("v2", "vertical", 88, 90, 91, 130)],
        textLines: [createRow("l1", 54, 60, "unassigned"), createRow("l2", 93, 90, "unassigned"), createRow("l3", 96, 130, "tip")],
        nodes: [{ id: "n1", x: 20, y0: 40, y1: 160, attachY: null, parent: null, children: ["t1"], textLine: null, label: null, source: "traced", age: null }],
        tips: [{ id: "t1", x: 90, y: 130, parent: "n1", textLine: "l3", label: null, match: null, source: "traced", age: null }],
        root: "n1",
        qc: [],
        rejectedVerticals: [],
        branches: [],
        glyphHeight: 12,
        profile: createEmptyProfile(),
        timings: {},
    };

    recoverElbowTips(document);

    assert.equal(document.tips.length, 3);
    assert.equal(document.textLines[0].role, "tip");
    assert.equal(document.textLines[1].role, "tip");

    const inner = document.nodes[1];
    const outer = document.nodes[2];

    assert.equal(inner.attachY, 100);
    assert.equal(inner.parent, outer.id);
    assert.equal(outer.parent, "n1");
    assert.equal(outer.children.length, 2);
    assert.ok(outer.children.includes(inner.id));
});

/**
 * Builds a document with an upright, a name at its upper end, and a named tip whose branch
 * comes toward its lower end from the left.
 *
 * @param end - Where that branch ends; the upright begins at 49.
 * @returns The document.
 */
function createDocumentWithShortBranch(end: number): ExtractionDocument
{
    return {
        version: 1,
        image: { width: 400, height: 200, source: null, region: null, quarterTurns: 0 },
        horizontals: [createSegment("h1", "horizontal", 5, 99, end, 101)],
        verticals: [createSegment("v1", "vertical", 49, 60, 52, 100)],
        textLines: [createRow("l1", 70, 60, "unassigned"), createRow("l2", 70, 104, "tip")],
        nodes: [{ id: "n1", x: 4, y0: 40, y1: 160, attachY: null, parent: null, children: ["t1"], textLine: null, label: null, source: "traced", age: null }],
        tips: [{ id: "t1", x: end, y: 100, parent: "n1", textLine: "l2", label: null, match: null, source: "traced", age: null }],
        root: "n1",
        qc: [],
        rejectedVerticals: [],
        branches: [],
        glyphHeight: 12,
        profile: createEmptyProfile(),
        timings: {},
    };
}

test("recoverElbowTips: a branch that stops a glyph short of an upright's end is the stem of its node", () =>
{
    const document = createDocumentWithShortBranch(35);

    recoverElbowTips(document);

    assert.equal(document.tips.length, 2);
    assert.equal(document.textLines[0].role, "tip");
    assert.equal(document.tips[0].x, 52);
    assert.equal(document.nodes[1].parent, "n1");
    assert.equal(document.nodes[1].children.length, 2);
});

test("recoverElbowTips: a branch that ends well before an upright is left as it is", () =>
{
    const document = createDocumentWithShortBranch(20);

    recoverElbowTips(document);

    assert.equal(document.tips.length, 1);
    assert.equal(document.textLines[0].role, "unassigned");
});
