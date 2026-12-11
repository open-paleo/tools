import assert from "node:assert/strict";
import { test } from "node:test";

import type { ExtractionDocument, RgbaImage, TextLine, Tip, TreeNode } from "../src/core/types.ts";
import { createEmptyProfile } from "../src/core/profile.ts";
import type { Mask } from "../src/core/types.ts";
import { joinNamesUnderAges, pairShortNames } from "../src/core/labels.ts";
import { carryTipsThroughBars, recoverRoundedEndTips } from "../src/core/tips/bar-tips.ts";
import { joinFrameEdgeTips, joinLooseSisterTips, recoverDiscTips, recoverMiddleTips } from "../src/core/tips/node-tips.ts";
import { recoverSisterStubTips, recoverStubTips } from "../src/core/tips/stub-tips.ts";
import { cutRowsAtOwnBranches, cutRowsPastBlocks, partTallRowsAtTips } from "../src/core/tips/tip-rows.ts";

const ground = [152, 197, 226];
const slate = [76, 92, 118];
const black = [20, 20, 20];

/**
 * An image of one color.
 *
 * @param width - Width.
 * @param height - Height.
 * @param color - Red, green and blue.
 * @returns The image.
 */
function createImage(width: number, height: number, color: Array<number>): RgbaImage
{
    const image = { width, height, data: new Uint8ClampedArray(width * height * 4).fill(255) };

    fill(image, 0, 0, width, height, color);

    return image;
}

/**
 * Fills a rectangle with one color.
 *
 * @param image - Image set in place.
 * @param x0 - Left.
 * @param y0 - Top.
 * @param x1 - Right, exclusive.
 * @param y1 - Bottom, exclusive.
 * @param color - Red, green and blue.
 */
function fill(image: RgbaImage, x0: number, y0: number, x1: number, y1: number, color: Array<number>): void
{
    for (let y = y0; y < y1; y++)
    {
        for (let x = x0; x < x1; x++)
        {
            const offset = 4 * (y * image.width + x);

            image.data[offset] = color[0];
            image.data[offset + 1] = color[1];
            image.data[offset + 2] = color[2];
        }
    }
}

/**
 * Draws lettering: strokes with gaps between them.
 *
 * @param image - Image set in place.
 * @param x0 - Left.
 * @param x1 - Right.
 * @param y - Middle height.
 */
function drawLettering(image: RgbaImage, x0: number, x1: number, y: number): void
{
    for (let x = x0; x < x1; x += 8)
    {
        fill(image, x, y - 5, x + 3, y + 5, black);
    }
}

/**
 * Builds a document of two tips under one node, each with the row of its name.
 *
 * @param tips - The tips.
 * @param rows - The rows.
 * @returns The document.
 */
function createDocument(tips: Array<Tip>, rows: Array<TextLine>): ExtractionDocument
{
    const root: TreeNode = { id: "n1", x: 20, y0: 40, y1: 160, attachY: null, parent: null, children: tips.map((tip) => tip.id), textLine: null, label: null, source: "traced", age: null };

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
        profile: createEmptyProfile(),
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

test("carryTipsThroughBars: a tip is carried through a bar of one color to the name at its end", () =>
{
    const image = createImage(600, 200, ground);

    fill(image, 20, 59, 200, 62, black);
    fill(image, 200, 56, 320, 65, slate);
    drawLettering(image, 326, 420, 60);

    const document = createDocument([createTip("t1", 200, 60, null)], [{ id: "l1", box: { x0: 326, y0: 54, x1: 420, y1: 66 }, glyphCount: 12, role: "unassigned", ocr: null }]);
    const issues = carryTipsThroughBars(document, image);

    assert.equal(issues.length, 1);
    assert.equal(document.tips[0].textLine, "l1");
    assert.equal(document.textLines[0].role, "tip");
    assert.ok(Math.abs(document.tips[0].x - 319) <= 2);
});

test("carryTipsThroughBars: a row that took the bar in with its letters is cut back to the letters", () =>
{
    const image = createImage(600, 200, ground);

    fill(image, 20, 59, 200, 62, black);
    fill(image, 200, 56, 320, 65, slate);
    drawLettering(image, 326, 420, 60);

    const document = createDocument([createTip("t1", 200, 60, "l1")], [{ id: "l1", box: { x0: 201, y0: 54, x1: 420, y1: 66 }, glyphCount: 12, role: "tip", ocr: null }]);

    carryTipsThroughBars(document, image);

    assert.ok(document.textLines[0].box.x0 >= 318 && document.textLines[0].box.x0 <= 322);
    assert.equal(document.textLines[0].box.x1, 420);
});

test("carryTipsThroughBars: lettering is not followed as a bar, and a far name is not taken", () =>
{
    const image = createImage(600, 200, ground);

    fill(image, 20, 59, 200, 62, black);
    drawLettering(image, 204, 300, 60);
    drawLettering(image, 420, 520, 60);

    const document = createDocument(
        [createTip("t1", 200, 60, "l1")],
        [
            { id: "l1", box: { x0: 203, y0: 54, x1: 300, y1: 66 }, glyphCount: 12, role: "tip", ocr: null },
            { id: "l2", box: { x0: 420, y0: 54, x1: 520, y1: 66 }, glyphCount: 12, role: "unassigned", ocr: null },
        ],
    );
    const issues = carryTipsThroughBars(document, image);

    assert.equal(issues.length, 0);
    assert.equal(document.textLines[0].box.x0, 203);
    assert.equal(document.textLines[1].role, "unassigned");
});

test("recoverStubTips: a name beside a node's line, with a dash and a small bar between, gets a tip", () =>
{
    const image = createImage(600, 200, ground);

    // The node's line, one branch with its name, and a stub: a dash and a block.
    fill(image, 19, 40, 22, 160, black);
    fill(image, 20, 59, 200, 62, black);
    drawLettering(image, 206, 300, 60);
    fill(image, 26, 99, 32, 102, black);
    fill(image, 35, 94, 50, 106, black);
    drawLettering(image, 58, 150, 100);

    const document = createDocument(
        [createTip("t1", 200, 60, "l1")],
        [
            { id: "l1", box: { x0: 206, y0: 54, x1: 300, y1: 66 }, glyphCount: 12, role: "tip", ocr: null },
            { id: "l2", box: { x0: 58, y0: 94, x1: 150, y1: 106 }, glyphCount: 12, role: "unassigned", ocr: null },
        ],
    );
    const issues = recoverStubTips(document, image);

    assert.equal(issues.length, 1);
    assert.equal(document.tips.length, 2);
    assert.equal(document.tips[1].textLine, "l2");
    assert.equal(document.tips[1].parent, "n1");
    assert.deepEqual(document.nodes[0].children, ["t1", document.tips[1].id]);
    assert.equal(document.textLines[1].role, "tip");
});

test("recoverStubTips: a label printed beside a node's line is no tip", () =>
{
    const image = createImage(600, 200, ground);

    fill(image, 19, 40, 22, 160, black);
    fill(image, 20, 59, 200, 62, black);
    drawLettering(image, 206, 300, 60);
    drawLettering(image, 26, 120, 100);

    const document = createDocument(
        [createTip("t1", 200, 60, "l1")],
        [
            { id: "l1", box: { x0: 206, y0: 54, x1: 300, y1: 66 }, glyphCount: 12, role: "tip", ocr: null },
            { id: "l2", box: { x0: 26, y0: 94, x1: 120, y1: 106 }, glyphCount: 12, role: "unassigned", ocr: null },
        ],
    );
    const issues = recoverStubTips(document, image);

    assert.equal(issues.length, 0);
    assert.equal(document.tips.length, 1);
    assert.equal(document.textLines[1].role, "unassigned");
});

test("recoverStubTips: a stub that leaves a second upright shares a new node with the branch at its far end", () =>
{
    const image = createImage(600, 200, ground);

    // The node's line; a short stem to a second upright, whose lower end turns to a named
    // tip and whose upper end carries the stub.
    fill(image, 19, 40, 22, 160, black);
    fill(image, 20, 119, 31, 122, black);
    fill(image, 30, 99, 33, 142, black);
    fill(image, 30, 139, 200, 142, black);
    drawLettering(image, 206, 300, 140);
    fill(image, 36, 99, 42, 102, black);
    fill(image, 45, 94, 60, 106, black);
    drawLettering(image, 68, 160, 100);

    const document = createDocument(
        [createTip("t1", 200, 140, "l1")],
        [
            { id: "l1", box: { x0: 206, y0: 134, x1: 300, y1: 146 }, glyphCount: 12, role: "tip", ocr: null },
            { id: "l2", box: { x0: 68, y0: 94, x1: 160, y1: 106 }, glyphCount: 12, role: "unassigned", ocr: null },
        ],
    );
    const issues = recoverStubTips(document, image);

    assert.equal(issues.length, 1);
    assert.equal(document.nodes.length, 2);

    const node = document.nodes[1];

    assert.equal(node.parent, "n1");
    assert.deepEqual(document.nodes[0].children, [node.id]);
    assert.deepEqual(node.children, [document.tips[1].id, "t1"]);
    assert.equal(document.tips[0].parent, node.id);
    assert.equal(document.tips[1].parent, node.id);
});

test("recoverStubTips: a name beside a node's line with a hollow box between gets a tip", () =>
{
    const image = createImage(600, 200, ground);

    // The node's line, one branch with its name, and an outlined box against the line.
    fill(image, 19, 40, 22, 160, black);
    fill(image, 20, 59, 200, 62, black);
    drawLettering(image, 206, 300, 60);
    fill(image, 22, 92, 50, 94, black);
    fill(image, 22, 106, 50, 108, black);
    fill(image, 48, 92, 50, 108, black);
    drawLettering(image, 58, 150, 100);

    const document = createDocument(
        [createTip("t1", 200, 60, "l1")],
        [
            { id: "l1", box: { x0: 206, y0: 54, x1: 300, y1: 66 }, glyphCount: 12, role: "tip", ocr: null },
            { id: "l2", box: { x0: 58, y0: 94, x1: 150, y1: 106 }, glyphCount: 12, role: "unassigned", ocr: null },
        ],
    );
    const issues = recoverStubTips(document, image);

    assert.equal(issues.length, 1);
    assert.equal(document.tips.length, 2);
    assert.equal(document.tips[1].parent, "n1");
    assert.equal(document.textLines[1].role, "tip");
});

test("recoverStubTips: a label between two branches of a node is no tip", () =>
{
    const image = createImage(600, 200, ground);

    // Two branches leave the line twenty pixels apart, and a label is printed between them.
    fill(image, 19, 40, 22, 160, black);
    fill(image, 20, 89, 300, 92, black);
    fill(image, 20, 109, 300, 112, black);
    drawLettering(image, 40, 140, 100);

    const document = createDocument(
        [createTip("t1", 300, 90, null), createTip("t2", 300, 110, null)],
        [{ id: "l1", box: { x0: 40, y0: 94, x1: 140, y1: 106 }, glyphCount: 12, role: "unassigned", ocr: null }],
    );
    const issues = recoverStubTips(document, image);

    assert.equal(issues.length, 0);
    assert.equal(document.tips.length, 2);
});

test("recoverSisterStubTips: the second tip of a node too short to trace is made beside the first", () =>
{
    const image = createImage(600, 200, ground);

    // The parent's line and a branch to a short node with two stubs, a name after each.
    fill(image, 19, 40, 22, 160, black);
    fill(image, 20, 89, 100, 92, black);
    fill(image, 98, 78, 101, 104, black);
    fill(image, 100, 78, 116, 81, black);
    fill(image, 100, 101, 116, 104, black);
    drawLettering(image, 130, 230, 80);
    drawLettering(image, 130, 250, 102);

    const document = createDocument(
        [createTip("t1", 100, 80, "l1")],
        [
            { id: "l1", box: { x0: 130, y0: 74, x1: 230, y1: 86 }, glyphCount: 12, role: "tip", ocr: null },
            { id: "l2", box: { x0: 130, y0: 96, x1: 250, y1: 108 }, glyphCount: 14, role: "unassigned", ocr: null },
        ],
    );
    const issues = recoverSisterStubTips(document, image);

    assert.equal(issues.length, 1);
    assert.equal(document.tips.length, 2);
    assert.equal(document.nodes.length, 2);

    const node = document.nodes[1];

    assert.equal(node.parent, "n1");
    assert.deepEqual(node.children, ["t1", document.tips[1].id]);
    assert.deepEqual(document.nodes[0].children, [node.id]);
    assert.equal(document.textLines[1].role, "tip");
});

test("recoverSisterStubTips: a name under a tip's with no upright between them is left", () =>
{
    const image = createImage(600, 200, ground);

    // One branch with its name, and a second name printed under it: a note, or a label.
    fill(image, 19, 40, 22, 160, black);
    fill(image, 20, 79, 116, 82, black);
    drawLettering(image, 130, 230, 80);
    drawLettering(image, 130, 250, 102);

    const document = createDocument(
        [createTip("t1", 116, 80, "l1")],
        [
            { id: "l1", box: { x0: 130, y0: 74, x1: 230, y1: 86 }, glyphCount: 12, role: "tip", ocr: null },
            { id: "l2", box: { x0: 130, y0: 96, x1: 250, y1: 108 }, glyphCount: 14, role: "unassigned", ocr: null },
        ],
    );
    const issues = recoverSisterStubTips(document, image);

    assert.equal(issues.length, 0);
    assert.equal(document.tips.length, 1);
});

test("recoverStubTips: an orange bar on the foot of a node's line is a mark, and the name close after it gets a tip", () =>
{
    const white = [255, 255, 255];
    const orange = [225, 139, 4];
    const image = createImage(600, 200, white);

    // The node's line, ending two pixels over the middle of the name's row, a foot four
    // pixels long, and a bar as pale as paper by its luminance; the name five pixels on.
    fill(image, 19, 40, 22, 139, black);
    fill(image, 19, 136, 28, 139, black);
    fill(image, 28, 130, 80, 150, orange);
    drawLettering(image, 85, 200, 140);

    const first = createTip("t1", 150, 40, null);
    const second = createTip("t2", 150, 90, null);
    const document = createDocument([first, second], [{ id: "l1", box: { x0: 85, y0: 133, x1: 200, y1: 147 }, glyphCount: 12, role: "unassigned", ocr: null }]);

    document.nodes[0].y1 = 125;

    const issues = recoverStubTips(document, image);

    assert.equal(issues.length, 1);
    assert.equal(document.tips.length, 3);
    assert.equal(document.tips[2].textLine, "l1");
    assert.ok(document.tips[2].x >= 78 && document.tips[2].x <= 84, `the tip stands at ${document.tips[2].x}`);
});

test("recoverStubTips: a stem that ends on an upright with two names on bars beside it is their node", () =>
{
    const white = [255, 255, 255];
    const orange = [225, 139, 4];
    const image = createImage(600, 200, white);

    // A stem from the root to an upright at 200, and a bar with its name at each end of it.
    fill(image, 20, 99, 200, 102, black);
    fill(image, 200, 70, 203, 131, black);
    fill(image, 203, 62, 300, 80, orange);
    fill(image, 203, 122, 300, 140, orange);
    drawLettering(image, 305, 420, 71);
    drawLettering(image, 305, 420, 131);

    const stem = createTip("t1", 200, 100, null);
    const other = createTip("t2", 150, 40, null);
    const document = createDocument([other, stem], [
        { id: "l1", box: { x0: 305, y0: 64, x1: 420, y1: 78 }, glyphCount: 12, role: "unassigned", ocr: null },
        { id: "l2", box: { x0: 305, y0: 124, x1: 420, y1: 138 }, glyphCount: 12, role: "unassigned", ocr: null },
    ]);

    document.verticals.push({ id: "v9", orientation: "vertical", box: { x0: 200, y0: 70, x1: 203, y1: 131 } });
    recoverStubTips(document, image);

    assert.equal(document.nodes.length, 2);
    assert.deepEqual(document.nodes[0].children, ["t2", document.nodes[1].id]);
    assert.equal(document.nodes[1].children.length, 2);
    assert.equal(document.tips.length, 3);
});

test("cutRowsPastBlocks: a row that begins with the solid bar of a range begins at its letters", () =>
{
    const ink: Mask = { width: 600, height: 200, data: new Uint8Array(600 * 200) };

    // A bar 40 long and 12 tall, then letters: strokes 3 wide, 8 apart.
    for (let y = 94; y < 106; y++)
    {
        ink.data.fill(1, y * 600 + 100, y * 600 + 140);

        for (let x = 146; x < 260; x += 8)
        {
            ink.data.fill(1, y * 600 + x, y * 600 + x + 3);
        }
    }

    const document = createDocument([createTip("t1", 141, 100, null)], [
        { id: "l1", box: { x0: 100, y0: 93, x1: 260, y1: 107 }, glyphCount: 12, role: "unassigned", ocr: null },
        { id: "l2", box: { x0: 146, y0: 133, x1: 260, y1: 147 }, glyphCount: 12, role: "unassigned", ocr: null },
    ]);
    const issues = cutRowsPastBlocks(document, ink);

    assert.equal(issues.length, 1);
    assert.equal(document.textLines[0].box.x0, 141);
    assert.equal(document.textLines[1].box.x0, 146);
});

test("recoverStubTips: a node left with one branch is made again for the name on a bar beside its line", () =>
{
    const white = [255, 255, 255];
    const orange = [225, 139, 4];
    const image = createImage(600, 200, white);

    // A stem from the root to an upright at 200; a branch from its upper end to a named
    // tip; and at its lower end a bar with a name after it.
    fill(image, 20, 99, 200, 102, black);
    fill(image, 200, 70, 203, 131, black);
    fill(image, 200, 70, 420, 73, black);
    drawLettering(image, 426, 540, 71);
    fill(image, 203, 122, 300, 140, orange);
    drawLettering(image, 305, 420, 131);

    const named = createTip("t1", 420, 71, "l1");
    const other = createTip("t2", 150, 40, null);
    const document = createDocument([other, named], [
        { id: "l1", box: { x0: 426, y0: 64, x1: 540, y1: 78 }, glyphCount: 12, role: "tip", ocr: null },
        { id: "l2", box: { x0: 305, y0: 124, x1: 420, y1: 138 }, glyphCount: 12, role: "unassigned", ocr: null },
    ]);

    document.verticals.push({ id: "v9", orientation: "vertical", box: { x0: 200, y0: 70, x1: 203, y1: 131 } });
    document.branches.push({ id: "h1", x0: 20, x1: 200, y: 100, left: null, right: "v9" }, { id: "h2", x0: 203, x1: 420, y: 71, left: "v9", right: null });
    recoverStubTips(document, image);

    assert.equal(document.nodes.length, 2);
    assert.deepEqual(document.nodes[0].children, ["t2", document.nodes[1].id]);
    assert.equal(document.nodes[1].children.length, 2);
    assert.equal(named.parent, document.nodes[1].id);
    assert.equal(document.textLines[1].role, "tip");
});

/**
 * Ink of a support value, a node's line, a tip's branch and the tip's name on one level:
 * strokes from 60 to 110, the line at 120, the branch to 180 and strokes from 186 on.
 *
 * @returns The ink.
 */
function createLadderInk(): Mask
{
    const ink: Mask = { width: 600, height: 200, data: new Uint8Array(600 * 200) };

    for (let y = 60; y < 140; y++)
    {
        ink.data.fill(1, y * 600 + 120, y * 600 + 123);
    }

    for (let y = 94; y < 106; y++)
    {
        for (let x = 60; x < 110; x += 8)
        {
            ink.data.fill(1, y * 600 + x, y * 600 + x + 3);
        }

        for (let x = 186; x < 320; x += 8)
        {
            ink.data.fill(1, y * 600 + x, y * 600 + x + 3);
        }
    }

    for (let y = 99; y < 102; y++)
    {
        ink.data.fill(1, y * 600 + 120, y * 600 + 180);
    }

    return ink;
}

test("cutRowsAtOwnBranches: a row that took in its tip's node and branch begins after the tip", () =>
{
    const tip = createTip("t1", 180, 100, null);
    const document = createDocument([tip], [{ id: "l1", box: { x0: 60, y0: 93, x1: 320, y1: 107 }, glyphCount: 20, role: "unassigned", ocr: null }]);

    document.nodes[0].x = 121;

    const issues = cutRowsAtOwnBranches(document, createLadderInk());

    assert.equal(issues.length, 1);
    assert.equal(document.textLines[0].box.x0, 181);
});

test("cutRowsAtOwnBranches: a row with letters over the branch is left whole", () =>
{
    const ink = createLadderInk();

    // A word printed across the branch.
    for (let y = 94; y < 106; y++)
    {
        for (let x = 130; x < 176; x += 8)
        {
            ink.data.fill(1, y * 600 + x, y * 600 + x + 3);
        }
    }

    const document = createDocument([createTip("t1", 180, 100, null)], [{ id: "l1", box: { x0: 60, y0: 93, x1: 320, y1: 107 }, glyphCount: 26, role: "unassigned", ocr: null }]);

    document.nodes[0].x = 121;

    assert.equal(cutRowsAtOwnBranches(document, ink).length, 0);
    assert.equal(document.textLines[0].box.x0, 60);
});

test("pairShortNames: a row of two letters names the tip at its start when the list has such a name", () =>
{
    const row: TextLine = { id: "l1", box: { x0: 190, y0: 92, x1: 214, y1: 106 }, glyphCount: 2, role: "unassigned", ocr: null };
    const document = createDocument([createTip("t1", 180, 100, null)], [row]);

    assert.equal(pairShortNames(document, ["Tawa", "Mei"]), 0);
    assert.equal(document.tips[0].textLine, null);
    assert.equal(pairShortNames(document, ["Tawa", "Yi"]), 1);
    assert.equal(document.tips[0].textLine, "l1");
    assert.equal(row.role, "tip");
});

test("cutRowsAtOwnBranches: a tip glued to its node's line is moved to the end of its branch", () =>
{
    const tip = createTip("t1", 123, 100, null);
    const document = createDocument([tip], [{ id: "l1", box: { x0: 60, y0: 93, x1: 320, y1: 107 }, glyphCount: 20, role: "unassigned", ocr: null }]);

    document.nodes[0].x = 121;

    const issues = cutRowsAtOwnBranches(document, createLadderInk());

    assert.equal(issues.length, 1);
    assert.equal(tip.x, 180);
    assert.equal(document.textLines[0].box.x0, 181);
});

test("joinNamesUnderAges: a name whose first letters stand under an age is joined to them", () =>
{
    // The age and the two letters under its end, one short tall row; the rest of the name
    // after it, lower by the age's height.
    const first: TextLine = { id: "l1", box: { x0: 100, y0: 80, x1: 136, y1: 98 }, glyphCount: 5, role: "unassigned", ocr: null };
    const rest: TextLine = { id: "l2", box: { x0: 137, y0: 88, x1: 190, y1: 100 }, glyphCount: 6, role: "unassigned", ocr: null };
    const other: TextLine = { id: "l3", box: { x0: 137, y0: 120, x1: 190, y1: 132 }, glyphCount: 6, role: "unassigned", ocr: null };
    const document = createDocument([], [first, rest, other]);
    const issues = joinNamesUnderAges(document);

    assert.equal(issues.length, 1);
    assert.deepEqual(document.textLines.map((line) => line.id), ["l1", "l3"]);
    assert.deepEqual(first.box, { x0: 100, y0: 88, x1: 190, y1: 100 });
});

test("joinNamesUnderAges: two rows on one level are left as they are", () =>
{
    const first: TextLine = { id: "l1", box: { x0: 100, y0: 88, x1: 136, y1: 100 }, glyphCount: 5, role: "unassigned", ocr: null };
    const rest: TextLine = { id: "l2", box: { x0: 137, y0: 88, x1: 190, y1: 100 }, glyphCount: 6, role: "unassigned", ocr: null };
    const document = createDocument([], [first, rest]);

    assert.equal(joinNamesUnderAges(document).length, 0);
    assert.equal(document.textLines.length, 2);
});

test("cutRowsAtOwnBranches: an age between the arms of a pair does not keep the row whole", () =>
{
    // The ladder's row made taller, with strokes of a number under the branch, and a
    // sister tip on the arm below.
    const ink = createLadderInk();

    for (let y = 106; y < 118; y++)
    {
        for (let x = 128; x < 176; x += 8)
        {
            ink.data.fill(1, y * 600 + x, y * 600 + x + 3);
        }
    }

    const row: TextLine = { id: "l1", box: { x0: 60, y0: 93, x1: 320, y1: 119 }, glyphCount: 20, role: "unassigned", ocr: null };
    const alone = createDocument([createTip("t1", 180, 100, null)], [{ ...row, box: { ...row.box } }]);
    alone.nodes[0].x = 121;
    assert.equal(cutRowsAtOwnBranches(alone, ink).length, 0);

    const paired = createDocument([createTip("t1", 180, 100, null), createTip("t2", 180, 122, null)], [row]);
    paired.nodes[0].x = 121;
    assert.equal(cutRowsAtOwnBranches(paired, ink).length, 1);
    assert.equal(row.box.x0, 181);
});

test("recoverSisterStubTips: two names on a bracket with rounded corners share a node", () =>
{
    const image = createImage(600, 200, ground);

    // The parent's line, a branch, and a bracket whose upright stops short of both stubs.
    fill(image, 19, 40, 22, 160, black);
    fill(image, 20, 90, 60, 93, black);
    fill(image, 60, 86, 63, 98, black);
    fill(image, 66, 79, 116, 82, black);
    fill(image, 66, 101, 116, 104, black);
    drawLettering(image, 130, 230, 80);
    drawLettering(image, 130, 250, 102);

    const document = createDocument(
        [createTip("t1", 56, 80, "l1")],
        [
            { id: "l1", box: { x0: 58, y0: 74, x1: 230, y1: 86 }, glyphCount: 12, role: "tip", ocr: null },
            { id: "l2", box: { x0: 58, y0: 96, x1: 250, y1: 108 }, glyphCount: 14, role: "unassigned", ocr: null },
        ],
    );
    const issues = recoverSisterStubTips(document, image);

    assert.equal(issues.length, 1);
    assert.equal(document.tips.length, 2);
    assert.deepEqual(document.nodes[1].children, ["t1", document.tips[1].id]);
    assert.equal(document.textLines[1].role, "tip");
});

test("recoverSisterStubTips: two dashes with no upright across the gap between the rows are left", () =>
{
    const image = createImage(600, 200, ground);

    fill(image, 19, 40, 22, 160, black);
    fill(image, 66, 79, 116, 82, black);
    fill(image, 66, 101, 116, 104, black);
    drawLettering(image, 130, 230, 80);
    drawLettering(image, 130, 250, 102);

    const document = createDocument(
        [createTip("t1", 56, 80, "l1")],
        [
            { id: "l1", box: { x0: 58, y0: 74, x1: 230, y1: 86 }, glyphCount: 12, role: "tip", ocr: null },
            { id: "l2", box: { x0: 58, y0: 96, x1: 250, y1: 108 }, glyphCount: 14, role: "unassigned", ocr: null },
        ],
    );

    assert.equal(recoverSisterStubTips(document, image).length, 0);
    assert.equal(document.tips.length, 1);
});

/**
 * Builds a document with a node of two named tips under the root, and a row under them.
 *
 * @returns The document.
 */
function createDocumentWithInnerNode(): ExtractionDocument
{
    const first = createTip("t1", 130, 60, "l1");
    const second = createTip("t2", 130, 90, "l2");
    const document = createDocument(
        [first, second],
        [
            { id: "l1", box: { x0: 140, y0: 54, x1: 240, y1: 66 }, glyphCount: 12, role: "tip", ocr: null },
            { id: "l2", box: { x0: 140, y0: 84, x1: 240, y1: 96 }, glyphCount: 12, role: "tip", ocr: null },
            { id: "l3", box: { x0: 104, y0: 122, x1: 240, y1: 134 }, glyphCount: 12, role: "unassigned", ocr: null },
        ],
    );

    first.parent = "n2";
    second.parent = "n2";
    document.nodes[0].children = ["n2"];
    document.nodes.push({ id: "n2", x: 100, y0: 60, y1: 124, attachY: 90, parent: "n1", children: ["t1", "t2"], textLine: null, label: null, source: "traced", age: null });

    return document;
}

test("recoverRoundedEndTips: a name at the rounded end of a node's line gets a tip of that node", () =>
{
    const image = createImage(600, 200, ground);

    // The node's line, the turn at its foot and a stub to the name.
    fill(image, 99, 60, 102, 125, black);
    fill(image, 101, 124, 107, 129, black);
    fill(image, 106, 127, 122, 130, black);
    drawLettering(image, 130, 240, 128);

    const document = createDocumentWithInnerNode();
    const issues = recoverRoundedEndTips(document, image);

    assert.equal(issues.length, 1);
    assert.equal(document.tips.length, 3);
    assert.deepEqual(document.nodes[1].children, ["t1", "t2", document.tips[2].id]);
    assert.equal(document.tips[2].parent, "n2");
    assert.equal(document.textLines[2].role, "tip");
});

test("recoverRoundedEndTips: a row past the end of a node's line with no stub from the line is left", () =>
{
    const image = createImage(600, 200, ground);

    fill(image, 99, 60, 102, 125, black);
    drawLettering(image, 110, 240, 128);

    const document = createDocumentWithInnerNode();

    assert.equal(recoverRoundedEndTips(document, image).length, 0);
    assert.equal(document.tips.length, 2);
});

test("recoverDiscTips: a disc between two names stands for their node where its arms are too pale to see", () =>
{
    const image = createImage(600, 200, ground);

    // The parent's line, a branch, and a round blot on its end, midway between the names.
    fill(image, 19, 40, 22, 160, black);
    fill(image, 20, 90, 60, 93, black);

    for (let y = -5; y <= 5; y++)
    {
        for (let x = -5; x <= 5; x++)
        {
            if (x * x + y * y <= 25)
            {
                fill(image, 64 + x, 91 + y, 65 + x, 92 + y, black);
            }
        }
    }

    drawLettering(image, 84, 230, 80);
    drawLettering(image, 84, 250, 102);

    const document = createDocument(
        [createTip("t1", 58, 91, "l1")],
        [
            { id: "l1", box: { x0: 84, y0: 74, x1: 230, y1: 86 }, glyphCount: 12, role: "tip", ocr: null },
            { id: "l2", box: { x0: 84, y0: 96, x1: 250, y1: 108 }, glyphCount: 14, role: "unassigned", ocr: null },
        ],
    );
    const issues = recoverDiscTips(document, image);

    assert.equal(issues.length, 1);
    assert.equal(document.tips.length, 2);
    assert.deepEqual(document.nodes[1].children, ["t1", document.tips[1].id]);
    assert.equal(document.textLines[1].role, "tip");
});

/**
 * Draws a node of two named tips with its stem, and a third name between the two at the
 * stem's height, and runs the step for the middle tip.
 *
 * @param stub - Whether the stem runs on past the node's line toward the third name.
 * @param start - Where the third name's row begins; the two others begin at 112.
 * @returns The document after the step.
 */
function recoverMiddleTipOfThree(stub: boolean, start = 112): ExtractionDocument
{
    const image = createImage(600, 200, ground);

    fill(image, 99, 60, 102, 121, black);
    fill(image, 60, 89, 100, 92, black);

    if (stub)
    {
        fill(image, 102, 89, 110, 92, black);
    }

    const first = createTip("t1", 100, 60, "l1");
    const second = createTip("t2", 100, 120, "l2");
    const document = createDocument(
        [first, second],
        [
            { id: "l1", box: { x0: 112, y0: 54, x1: 240, y1: 66 }, glyphCount: 12, role: "tip", ocr: null },
            { id: "l2", box: { x0: 112, y0: 114, x1: 240, y1: 126 }, glyphCount: 12, role: "tip", ocr: null },
            { id: "l3", box: { x0: start, y0: 84, x1: 240, y1: 96 }, glyphCount: 12, role: "unassigned", ocr: null },
        ],
    );

    first.parent = "n2";
    second.parent = "n2";
    document.nodes[0].children = ["n2"];
    document.nodes.push({ id: "n2", x: 100, y0: 60, y1: 120, attachY: 90, parent: "n1", children: ["t1", "t2"], textLine: null, label: null, source: "traced", age: null });
    recoverMiddleTips(document, image);

    return document;
}

test("recoverMiddleTips: the middle name of three, level with the node's stem, gets a tip between the two", () =>
{
    const document = recoverMiddleTipOfThree(true);

    assert.equal(document.tips.length, 3);
    assert.deepEqual(document.nodes[1].children, ["t1", document.tips[2].id, "t2"]);
    assert.equal(document.textLines[2].role, "tip");
});

test("recoverMiddleTips: a name between two tips with no stub past the node's line is left", () =>
{
    const document = recoverMiddleTipOfThree(false);

    assert.equal(document.tips.length, 2);
    assert.equal(document.textLines[2].role, "unassigned");
});

/**
 * Builds a named tip on the root and a named tip of the next row that hangs on nothing.
 *
 * @returns The document.
 */
function createDocumentWithLooseTip(): ExtractionDocument
{
    const loose = createTip("t2", 60, 102, "l2");
    const document = createDocument(
        [createTip("t1", 40, 80, "l1"), loose],
        [
            { id: "l1", box: { x0: 70, y0: 74, x1: 230, y1: 86 }, glyphCount: 12, role: "tip", ocr: null },
            { id: "l2", box: { x0: 70, y0: 96, x1: 250, y1: 108 }, glyphCount: 14, role: "tip", ocr: null },
        ],
    );

    loose.parent = null;
    document.nodes[0].children = ["t1"];

    return document;
}

test("joinLooseSisterTips: a named tip on nothing joins the tip of the row above over the pieces of their node's line", () =>
{
    const document = createDocumentWithLooseTip();

    document.verticals.push({ id: "v1", orientation: "vertical", box: { x0: 59, y0: 80, x1: 61, y1: 86 } });
    document.verticals.push({ id: "v2", orientation: "vertical", box: { x0: 59, y0: 90, x1: 61, y1: 102 } });

    assert.equal(joinLooseSisterTips(document).length, 1);
    assert.deepEqual(document.nodes[1].children, ["t1", "t2"]);
    assert.equal(document.nodes[1].parent, "n1");
    assert.deepEqual(document.nodes[0].children, [document.nodes[1].id]);
    assert.equal(document.tips[1].parent, document.nodes[1].id);
});

test("joinLooseSisterTips: a named tip on nothing with no line between it and the row above is left", () =>
{
    const document = createDocumentWithLooseTip();

    assert.equal(joinLooseSisterTips(document).length, 0);
    assert.equal(document.tips[1].parent, null);
});

test("recoverMiddleTips: a middle name whose row took in the stub begins after it once its tip is made", () =>
{
    const document = recoverMiddleTipOfThree(true, 96);

    assert.equal(document.tips.length, 3);
    assert.deepEqual(document.nodes[1].children, ["t1", document.tips[2].id, "t2"]);
    assert.equal(document.textLines[2].role, "tip");
    assert.equal(document.textLines[2].box.x0, 111);
});

/**
 * Reads a figure with a node's line, one branch with its name, and a second name whose
 * row took in a framed box with a symbol inside it, on a stub at the foot of the line.
 *
 * @param closed - Whether the box has its far wall.
 * @returns The document after the step.
 */
function recoverTipOnFramedBox(closed: boolean): ExtractionDocument
{
    const image = createImage(600, 200, ground);

    fill(image, 19, 40, 22, 106, black);
    fill(image, 20, 59, 200, 62, black);
    drawLettering(image, 206, 300, 60);

    // The stub under the row's middle, the frame, and the symbol inside it.
    fill(image, 22, 104, 28, 106, black);
    fill(image, 28, 92, 62, 94, black);
    fill(image, 28, 106, 62, 108, black);
    fill(image, 28, 92, 30, 108, black);
    fill(image, 40, 96, 48, 105, black);

    if (closed)
    {
        fill(image, 60, 92, 62, 108, black);
    }

    drawLettering(image, 68, 160, 100);

    const document = createDocument(
        [createTip("t1", 200, 60, "l1")],
        [
            { id: "l1", box: { x0: 206, y0: 54, x1: 300, y1: 66 }, glyphCount: 12, role: "tip", ocr: null },
            { id: "l2", box: { x0: 24, y0: 94, x1: 160, y1: 106 }, glyphCount: 14, role: "unassigned", ocr: null },
        ],
    );

    recoverStubTips(document, image);

    return document;
}

test("recoverStubTips: a name whose row took in a framed box with a symbol inside gets a tip at the box's end", () =>
{
    const document = recoverTipOnFramedBox(true);

    assert.equal(document.tips.length, 2);
    assert.equal(document.tips[1].parent, "n1");
    assert.equal(document.tips[1].x, 62);
    assert.equal(document.textLines[1].role, "tip");
});

test("recoverStubTips: a frame with no far wall before the letters is no mark", () =>
{
    const document = recoverTipOnFramedBox(false);

    assert.equal(document.tips.length, 1);
    assert.equal(document.textLines[1].role, "unassigned");
});

/**
 * Reads a figure with one named tip and, under it, the two lines of a range box that end
 * in two tips, the upper with the name.
 *
 * @param walled - Whether the box has its far wall, from one line's end to the other's.
 * @returns The document after the step.
 */
function joinTipsOfFramedBox(walled: boolean): ExtractionDocument
{
    const image = createImage(600, 200, ground);

    fill(image, 19, 40, 22, 160, black);
    fill(image, 20, 59, 200, 62, black);
    fill(image, 20, 99, 200, 101, black);
    fill(image, 20, 113, 200, 115, black);

    if (walled)
    {
        fill(image, 198, 99, 200, 115, black);
    }

    const document = createDocument(
        [createTip("t1", 200, 60, "l1"), createTip("t2", 200, 100, "l2"), createTip("t3", 196, 114, null)],
        [
            { id: "l1", box: { x0: 206, y0: 54, x1: 300, y1: 66 }, glyphCount: 12, role: "tip", ocr: null },
            { id: "l2", box: { x0: 206, y0: 101, x1: 300, y1: 113 }, glyphCount: 12, role: "tip", ocr: null },
        ],
    );

    document.tips[0].label = "Aaaaaaaa";
    document.tips[1].label = "Bbbbbbbb";
    joinFrameEdgeTips(document, image);

    return document;
}

test("joinFrameEdgeTips: the two lines of a framed box, closed by its far wall, end in one tip", () =>
{
    const document = joinTipsOfFramedBox(true);

    assert.equal(document.tips.length, 2);
    assert.equal(document.tips[1].id, "t2");
    assert.equal(document.tips[1].y, 107);
    assert.equal(document.tips[1].x, 200);
    assert.deepEqual(document.nodes[0].children, ["t1", "t2"]);
});

test("joinFrameEdgeTips: two tips with nothing between their ends stay two", () =>
{
    const document = joinTipsOfFramedBox(false);

    assert.equal(document.tips.length, 3);
});

test("joinFrameEdgeTips: a named tip made inside the box and the unnamed one at the box's wall are one tip", () =>
{
    const image = createImage(600, 200, ground);

    // The box from 100 to 200, a line inside it at 140 where the name's tip was made.
    fill(image, 100, 99, 200, 101, black);
    fill(image, 100, 113, 200, 115, black);
    fill(image, 198, 99, 200, 115, black);

    const document = createDocument(
        [createTip("t0", 300, 60, null), createTip("t1", 200, 100, null), createTip("t2", 140, 114, "l1")],
        [{ id: "l1", box: { x0: 142, y0: 101, x1: 320, y1: 113 }, glyphCount: 12, role: "tip", ocr: null }],
    );

    document.tips[2].label = "Aaaaaaaa";
    joinFrameEdgeTips(document, image);

    assert.equal(document.tips.length, 2);
    assert.equal(document.tips[1].id, "t2");
    assert.equal(document.tips[1].x, 200);
});

test("joinFrameEdgeTips: a second line of the kept tip's name, read by itself, goes with the box's second line", () =>
{
    const image = createImage(600, 200, ground);

    fill(image, 20, 99, 200, 101, black);
    fill(image, 20, 113, 200, 115, black);
    fill(image, 198, 99, 200, 115, black);

    const document = createDocument(
        [createTip("t0", 300, 60, null), createTip("t1", 200, 100, "l1"), createTip("t2", 200, 114, "l2")],
        [
            { id: "l1", box: { x0: 206, y0: 88, x1: 300, y1: 100 }, glyphCount: 9, role: "tip", ocr: null },
            { id: "l2", box: { x0: 206, y0: 108, x1: 300, y1: 120 }, glyphCount: 10, role: "tip", ocr: null },
        ],
    );

    document.tips[1].label = "Aaaa bbbbbb";
    document.tips[1].match = { name: "Aaaa bbbbbb", similarity: 1, margin: 0.5, accepted: true, source: "list" };
    document.tips[2].label = "bbbbbb";
    document.tips[2].match = { name: "Aaaa bbbbbb", similarity: 0.5, margin: 0.1, accepted: false, source: "list" };
    joinFrameEdgeTips(document, image);

    assert.equal(document.tips.length, 2);
    assert.equal(document.tips[1].id, "t1");
    assert.equal(document.textLines[1].role, "unassigned");
});

/**
 * Reads a figure with a tip that stands in a row two lines deep: its name on its own
 * level, an arrow's upright after the name, and a second name lower down after that.
 *
 * @param tall - How tall the row is.
 * @returns The document after the step.
 */
function partRowOfTwoLines(tall: number): ExtractionDocument
{
    const ink: Mask = { width: 600, height: 200, data: new Uint8Array(600 * 200) };

    // The name from 110 to 200 on the tip's level, and a second from 230 lower down.
    for (let x = 110; x < 200; x += 8)
    {
        for (let y = 94; y < 106; y++)
        {
            ink.data.fill(1, y * 600 + x, y * 600 + x + 3);
        }
    }

    for (let x = 230; x < 330; x += 8)
    {
        for (let y = 102; y < 116; y++)
        {
            ink.data.fill(1, y * 600 + x, y * 600 + x + 3);
        }
    }

    const document = createDocument(
        [createTip("t1", 100, 100, null), createTip("t2", 300, 40, null)],
        [{ id: "l7", box: { x0: 96, y0: 92, x1: 330, y1: 92 + tall }, glyphCount: 24, role: "unassigned", ocr: null }],
    );

    document.verticals.push({ id: "v1", orientation: "vertical", box: { x0: 212, y0: 90, x1: 214, y1: 120 } });
    partTallRowsAtTips(document, ink);

    return document;
}

test("partTallRowsAtTips: a tip in a row two lines deep gets the lettering on its own level, up to the arrow", () =>
{
    const document = partRowOfTwoLines(26);

    assert.equal(document.textLines.length, 2);
    assert.equal(document.tips[0].textLine, "l8");
    assert.deepEqual(document.textLines[1].box, { x0: 110, y0: 93, x1: 201, y1: 107 });
    assert.equal(document.textLines[1].role, "tip");
    assert.equal(document.textLines[0].role, "unassigned");
});

test("partTallRowsAtTips: a row one line deep is left whole", () =>
{
    const document = partRowOfTwoLines(16);

    assert.equal(document.textLines.length, 1);
    assert.equal(document.tips[0].textLine, null);
});
