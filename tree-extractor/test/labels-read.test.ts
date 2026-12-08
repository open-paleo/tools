// Tests of reading labels, with a stand-in for the reader.

import assert from "node:assert/strict";
import { test } from "node:test";

import type { ExtractionDocument, GrayImage, OcrEngine, OcrResult, TextLine, Tip, TreeNode } from "../src/core/types.ts";
import { createEmptyProfile } from "../src/core/profile.ts";
import { assignLabels, pairCenteredNames, readLabels } from "../src/core/labels.ts";

/**
 * A reader that tells its crops apart by their width: a wide crop is the name, a narrow one
 * the region printed after it.
 */
class WidthReader implements OcrEngine
{
    /**
     * Reads a crop.
     *
     * @param image - The crop.
     * @returns The name for a wide crop, the region for a narrow one.
     */
    public recognize(image: GrayImage): Promise<OcrResult>
    {
        return Promise.resolve({ text: image.width > 100 ? "Alpha major" : "North", confidence: 90 });
    }

    /**
     * Does nothing.
     *
     * @returns Resolves at once.
     */
    public terminate(): Promise<void>
    {
        return Promise.resolve();
    }
}

/**
 * Builds a document of one tip with the row of its name and a row after it.
 *
 * @param gap - How far after the name's row the second row begins.
 * @returns The document.
 */
function createDocument(gap: number): ExtractionDocument
{
    const tip: Tip = { id: "t1", x: 100, y: 100, parent: "n1", textLine: "l1", label: null, match: null, source: "traced", age: null };
    const root: TreeNode = { id: "n1", x: 20, y0: 40, y1: 160, attachY: null, parent: null, children: ["t1"], textLine: null, label: null, source: "traced", age: null };
    const name: TextLine = { id: "l1", box: { x0: 110, y0: 94, x1: 270, y1: 106 }, glyphCount: 20, role: "tip", ocr: null };
    const region: TextLine = { id: "l2", box: { x0: 270 + gap, y0: 94, x1: 270 + gap + 60, y1: 105 }, glyphCount: 9, role: "unassigned", ocr: null };

    return {
        version: 1,
        image: { width: 600, height: 200, source: null, region: null, quarterTurns: 0 },
        horizontals: [],
        verticals: [],
        textLines: [name, region],
        nodes: [root],
        tips: [tip],
        root: "n1",
        qc: [],
        rejectedVerticals: [],
        branches: [],
        glyphHeight: 12,
        profile: createEmptyProfile(),
        timings: {},
    };
}

const page: GrayImage = { width: 600, height: 200, data: new Uint8ClampedArray(600 * 200).fill(255) };
const listed = ["Alpha major - North", "Alpha major - South", "Beta minor - North"];

test("readLabels: a region printed after a name on its level is read with it when the list has the two as one name", async () =>
{
    const document = createDocument(18);
    await readLabels(document, page, new WidthReader(), 1, listed, []);

    assert.equal(document.tips[0].match?.name, "Alpha major - North");
    assert.equal(document.tips[0].match?.accepted, true);
    assert.equal(document.textLines[1].role, "tip");
});

test("readLabels: a row far after a name is left alone", async () =>
{
    const document = createDocument(60);
    await readLabels(document, page, new WidthReader(), 1, listed, []);

    assert.equal(document.textLines[1].role, "unassigned");
});

test("readLabels: a row after a name is left alone when the name alone is the listed one", async () =>
{
    const document = createDocument(18);
    await readLabels(document, page, new WidthReader(), 1, ["Alpha major", "Beta minor"], []);

    assert.equal(document.tips[0].match?.name, "Alpha major");
    assert.equal(document.textLines[1].role, "unassigned");
});

test("pairCenteredNames: a short name centered in the column of names is paired with the tip on its level", () =>
{
    // Two tips with names that begin just after them and one whose short name begins
    // eight glyphs on, in the same column.
    const document = createDocument(18);
    const far: Tip = { id: "t2", x: 100, y: 130, parent: "n1", textLine: null, label: null, match: null, source: "traced", age: null };
    const short: TextLine = { id: "l3", box: { x0: 196, y0: 124, x1: 250, y1: 136 }, glyphCount: 6, role: "unassigned", ocr: null };
    const stray: TextLine = { id: "l4", box: { x0: 400, y0: 154, x1: 460, y1: 166 }, glyphCount: 6, role: "unassigned", ocr: null };
    const bare: Tip = { id: "t3", x: 100, y: 160, parent: "n1", textLine: null, label: null, match: null, source: "traced", age: null };

    document.tips[0].textLine = null;
    document.textLines[0].role = "unassigned";
    document.tips.push(far, bare);
    document.nodes[0].children.push("t2", "t3");
    document.textLines.push(short, stray);

    // Four more tips with names after them: the step runs where most tips hold a name.
    for (let index = 0; index < 4; index++)
    {
        const y = 20 + 18 * index;
        document.tips.push({ id: `t${index + 4}`, x: 100, y, parent: "n1", textLine: null, label: null, match: null, source: "traced", age: null });
        document.nodes[0].children.push(`t${index + 4}`);
        document.textLines.push({ id: `l${index + 5}`, box: { x0: 110, y0: y - 6, x1: 250, y1: y + 6 }, glyphCount: 16, role: "unassigned", ocr: null });
    }

    assignLabels(document);
    assert.equal(far.textLine, null);
    assert.equal(pairCenteredNames(document), 1);

    assert.equal(document.tips[0].textLine, "l1");
    assert.equal(far.textLine, "l3");
    // A row past the column of the names is no tip's.
    assert.equal(bare.textLine, null);
});
