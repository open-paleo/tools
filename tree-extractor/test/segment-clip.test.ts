import assert from "node:assert/strict";
import { test } from "node:test";

import type { Box, Mask, Segment } from "../src/core/types.ts";
import { removeChartStrips } from "../src/core/markers.ts";
import { extractSegments } from "../src/core/segments/extract.ts";
import { findShortConnectors, splitJoggedVerticals } from "../src/core/segments/jogs.ts";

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
 * Line art with the rows of text beside it.
 */
type Figure = {
    /**
     * The line art.
     */
    lineArt: Mask;

    /**
     * The rows, each widened by a glyph past its letters.
     */
    textRows: Array<Box>;

    /**
     * The same rows, as the reach of their letters.
     */
    reachRows: Array<Box>;
};

/**
 * A node's line at 200 with a tip's branch at its upper end, and the rows of two
 * names: a clade's left of the line, ending at it, and the tip's after the branch.
 *
 * @param glyph - Letter height, and how far each row is widened past its letters.
 * @param length - Length of the branch.
 * @returns The line art and the rows, widened and not.
 */
function createFigure(glyph: number, length: number): Figure
{
    const lineArt: Mask = { width: 700, height: 300, data: new Uint8Array(700 * 300) };

    fill(lineArt, 200, 100, 207, 220);
    fill(lineArt, 200, 100, 207 + length, 107);

    const clade: Box = { x0: 20, y0: 70, x1: 198, y1: 135 };
    const name: Box = { x0: 212 + length, y0: 80, x1: 600, y1: 130 };
    const textRows = new Array<Box>();

    for (const row of [clade, name])
    {
        textRows.push({ x0: row.x0 - glyph, y0: row.y0 - 2, x1: row.x1 + glyph, y1: row.y1 + 2 });
    }

    return { lineArt, textRows, reachRows: textRows };
}

test("a short branch between a clade's name and a tip's is not clipped away by their margins", () =>
{
    const { lineArt, textRows, reachRows } = createFigure(40, 60);
    const found = extractSegments(lineArt, 14, 12, 0, 0, null, 40, textRows, 0.4, null, reachRows, null);
    let branch: Box | null = null;

    for (const horizontal of found.horizontals)
    {
        branch = horizontal.box.y0 <= 104 && horizontal.box.y1 >= 103 ? horizontal.box : branch;
    }

    assert.ok(branch !== null, "the branch was clipped away");
    assert.ok(branch.x0 <= 209, `the branch begins at ${branch.x0}, off its node's line`);
    assert.ok(branch.x1 - branch.x0 >= 14);
});

test("a dot's breadth of line on a node's line inside a name's margin is still clipped", () =>
{
    const { lineArt, textRows, reachRows } = createFigure(40, 16);
    const found = extractSegments(lineArt, 14, 12, 0, 0, null, 40, textRows, 0.4, null, reachRows, null);

    for (const horizontal of found.horizontals)
    {
        assert.ok(!(horizontal.box.y0 <= 104 && horizontal.box.y1 >= 103), "a piece 23 pixels long was kept");
    }
});

test("two pairs of tips one under the other stay two nodes when their branches went with the names", () =>
{
    const lineArt: Mask = { width: 500, height: 300, data: new Uint8Array(500 * 300) };

    // Lines 8 thick: two uprights 14 apart, a branch 34 long at each of their ends.
    fill(lineArt, 200, 100, 208, 130);
    fill(lineArt, 200, 144, 208, 174);

    for (const y of [100, 122, 144, 166])
    {
        fill(lineArt, 200, y, 242, y + 8);
    }

    // A support value stands beside the gap between the two.
    const ink: Mask = { width: 500, height: 300, data: lineArt.data.slice() };

    fill(ink, 184, 128, 194, 146);

    const textRows = new Array<Box>();

    // Each name's row begins at its branch, widened by a glyph of 17.
    for (const y of [100, 122, 144, 166])
    {
        textRows.push({ x0: 193, y0: y - 6, x1: 420, y1: y + 14 });
    }

    const found = extractSegments(lineArt, 14, 12, 20, 20, ink, 17, textRows, 0.4, null, textRows, null);
    let uprights = 0;

    for (const vertical of found.verticals)
    {
        uprights += vertical.box.x0 <= 201 && vertical.box.x1 >= 207 ? 1 : 0;
    }

    assert.equal(uprights, 2);
});

test("the upright of a pair of tips is kept inside a row of text that ran over it", () =>
{
    const lineArt: Mask = { width: 500, height: 300, data: new Uint8Array(500 * 300) };

    // Lines 8 thick: an upright 34 tall with a branch at each end, letters 21 tall.
    fill(lineArt, 200, 100, 208, 134);
    fill(lineArt, 200, 100, 236, 108);
    fill(lineArt, 200, 126, 236, 134);

    // One row from the number before the upright to the names after it.
    const row: Box = { x0: 140, y0: 98, x1: 420, y1: 136 };
    const found = extractSegments(lineArt, 16, 16, 20, 20, lineArt, 21, [row], 0.4, [row], [row], null);
    let uprights = 0;

    for (const vertical of found.verticals)
    {
        uprights += vertical.box.x0 <= 201 && vertical.box.x1 >= 207 && vertical.box.y1 - vertical.box.y0 >= 30 ? 1 : 0;
    }

    assert.equal(uprights, 1);
});

/**
 * Line art of two tips whose ranges are bars 16 pixels thick, on a node 26 pixels tall: the
 * stem, the node's line, the branch to the upper bar, and the lower bar beginning on the line.
 *
 * @param outlined - Whether to draw instead one bar whose end stands 3 pixels over it, as the
 *   end of a bar in outline does.
 * @returns The line art.
 */
function createBarPair(outlined: boolean): Mask
{
    const lineArt: Mask = { width: 400, height: 200, data: new Uint8Array(400 * 200) };

    if (outlined)
    {
        fill(lineArt, 100, 77, 105, 99);
        fill(lineArt, 105, 80, 250, 96);

        return lineArt;
    }

    fill(lineArt, 20, 85, 100, 90);
    fill(lineArt, 100, 70, 105, 96);
    fill(lineArt, 100, 70, 200, 75);
    fill(lineArt, 200, 64, 260, 80);
    fill(lineArt, 105, 86, 180, 102);

    return lineArt;
}

/**
 * Counts the uprights of a set that are shorter than a length.
 *
 * @param verticals - The uprights.
 * @param length - The length.
 * @returns How many are shorter.
 */
function countShortUprights(verticals: Array<Segment>, length: number): number
{
    let count = 0;

    for (const vertical of verticals)
    {
        count += vertical.box.y1 - vertical.box.y0 < length ? 1 : 0;
    }

    return count;
}

test("a node shorter than the bars allow is found where it stands against a bar's end", () =>
{
    const without = extractSegments(createBarPair(false), 20, 36);
    const withShort = extractSegments(createBarPair(false), 20, 36, 0, 0, null, 0, [], 0.4, null, null, null, 10);

    assert.equal(without.verticals.length, 0);
    assert.equal(countShortUprights(withShort.verticals, 36), 1);
    assert.deepEqual(withShort.verticals[0].box, { x0: 100, y0: 70, x1: 105, y1: 96 });
});

test("the end of a bar drawn in outline is no node", () =>
{
    const set = extractSegments(createBarPair(true), 20, 36, 0, 0, null, 0, [], 0.4, null, null, null, 10);

    assert.equal(set.verticals.length, 0);
});

test("a step is found between two node lines whose boxes touch", () =>
{
    const lineArt: Mask = { width: 300, height: 300, data: new Uint8Array(300 * 300) };

    // Two lines 5 pixels broad with a pixel of white between, joined at the foot of the first.
    fill(lineArt, 100, 50, 105, 150);
    fill(lineArt, 106, 100, 111, 250);
    fill(lineArt, 100, 145, 111, 150);

    const verticals = [
        { id: "v1", orientation: "vertical" as const, box: { x0: 100, y0: 50, x1: 106, y1: 150 } },
        { id: "v2", orientation: "vertical" as const, box: { x0: 106, y0: 100, x1: 111, y1: 250 } },
    ];
    const steps = findShortConnectors(lineArt, verticals, [], 2, 5, 1, true, 2, 5);

    assert.equal(steps.length, 1);
    // From the middle of one line to the middle of the other.
    assert.equal(steps[0].box.x0, 103);
    assert.equal(steps[0].box.x1, 110);
    assert.ok(steps[0].box.y0 >= 140 && steps[0].box.y1 <= 152);
});

test("the upper of two node lines side by side runs on to the step at its foot", () =>
{
    // Two lines 4 pixels broad, 2 apart: the first steps into the second at its foot, 70
    // rows below the second's top. The line art has the white between them closed.
    const drawn: Mask = { width: 300, height: 300, data: new Uint8Array(300 * 300) };

    fill(drawn, 100, 50, 104, 150);
    fill(drawn, 106, 80, 110, 250);
    fill(drawn, 100, 148, 110, 150);
    fill(drawn, 106, 80, 200, 84);

    const lineArt: Mask = { width: 300, height: 300, data: new Uint8Array(drawn.data) };

    fill(lineArt, 100, 80, 110, 150);

    const verticals: Array<Segment> = [{ id: "v1", orientation: "vertical", box: { x0: 100, y0: 50, x1: 110, y1: 250 } }];
    const branches: Array<Segment> = [{ id: "h1", orientation: "horizontal", box: { x0: 106, y0: 80, x1: 200, y1: 84 } }];
    const cut = splitJoggedVerticals(verticals, branches, lineArt, 4, 4);
    const whole = splitJoggedVerticals(verticals, branches, lineArt, 4, 4, drawn);

    assert.equal(cut.verticals.length, 2);
    assert.ok(cut.verticals[0].box.y1 < 90);
    assert.equal(whole.verticals.length, 2);
    assert.ok(whole.verticals[0].box.y1 >= 148);
    assert.ok(whole.connectors[0].box.y0 <= 149 && whole.connectors[0].box.y1 >= 149);
});

/**
 * Whether a set holds an upright with a given box.
 *
 * @param verticals - The uprights.
 * @param box - The box looked for.
 * @returns Whether one has it.
 */
function hasUpright(verticals: Array<Segment>, box: Box): boolean
{
    for (const vertical of verticals)
    {
        if (vertical.box.x0 === box.x0 && vertical.box.y0 === box.y0 && vertical.box.x1 === box.x1 && vertical.box.y1 === box.y1)
        {
            return true;
        }
    }

    return false;
}

test("a short node line is found where it stands against its parent's line and reaches below it", () =>
{
    const lineArt: Mask = { width: 300, height: 300, data: new Uint8Array(300 * 300) };

    // The parent's line, a column where the two run together, and the node's line.
    fill(lineArt, 100, 50, 105, 150);
    fill(lineArt, 105, 120, 106, 150);
    fill(lineArt, 106, 120, 111, 180);

    const without = extractSegments(lineArt, 20, 80);
    const withShort = extractSegments(lineArt, 20, 80, 0, 0, null, 0, [], 0.4, null, null, null, 10);
    const node: Box = { x0: 106, y0: 120, x1: 111, y1: 180 };

    assert.equal(hasUpright(without.verticals, node), false);
    assert.equal(hasUpright(withShort.verticals, node), true);
});

/**
 * A rule 500 pixels long near the top of a figure with eight dividers standing on it.
 *
 * @returns The rule and the dividers.
 */
function createChart(): SegmentSetLike
{
    const horizontals: Array<Segment> = [{ id: "h1", orientation: "horizontal", box: { x0: 100, y0: 200, x1: 600, y1: 216 } }];
    const verticals = new Array<Segment>();

    for (let index = 0; index < 8; index++)
    {
        verticals.push({ id: `v${index + 1}`, orientation: "vertical", box: { x0: 150 + 50 * index, y0: 150, x1: 153 + 50 * index, y1: 200 } });
    }

    return { horizontals, verticals };
}

/**
 * Horizontal and vertical segments.
 */
type SegmentSetLike = {
    /**
     * The horizontals.
     */
    horizontals: Array<Segment>;

    /**
     * The verticals.
     */
    verticals: Array<Segment>;
};

test("a bar that turns the corner of a node's line is not the rule of a stage chart", () =>
{
    const chart = createChart();

    assert.equal(removeChartStrips(chart.horizontals, chart.verticals, 1000, 1000, 14, 5).issues.length, 1);

    const tree = createChart();

    tree.verticals.push({ id: "v9", orientation: "vertical", box: { x0: 96, y0: 205, x1: 101, y1: 245 } });

    assert.equal(removeChartStrips(tree.horizontals, tree.verticals, 1000, 1000, 14, 5).issues.length, 0);
    assert.equal(tree.horizontals.length, 1);
});

test("a branch that ends at a tip's marker is joined to nothing past the name after it", () =>
{
    const lineArt: Mask = { width: 400, height: 200, data: new Uint8Array(400 * 200) };
    const ink: Mask = { width: 400, height: 200, data: new Uint8Array(400 * 200) };

    // A branch, a name in the 50 pixels after it, and a stroke of a drawing past the name.
    fill(lineArt, 50, 100, 150, 103);
    fill(lineArt, 200, 100, 215, 103);
    fill(ink, 50, 100, 150, 103);
    fill(ink, 200, 100, 215, 103);
    fill(ink, 156, 94, 196, 108);

    const joined = extractSegments(lineArt, 10, 20, 60, 0, ink, 14);
    const held = extractSegments(lineArt, 10, 20, 60, 0, ink, 14, [], 0.4, null, null, null, 0, [{ x: 150, y: 101 }]);

    assert.equal(joined.horizontals.length, 1);
    assert.equal(held.horizontals.length, 2);
});

/**
 * A long branch with a clade's name under its last stretch and a tip's name after its end,
 * the two names in one row of text two lines tall.
 *
 * @param over - Whether lettering stands over the branch as well, as with a name set in it.
 * @returns Where the branch found ends.
 */
function measureBranchThroughRow(over: boolean): number
{
    const lineArt: Mask = { width: 700, height: 300, data: new Uint8Array(700 * 300) };

    fill(lineArt, 50, 100, 400, 102);

    const ink: Mask = { width: 700, height: 300, data: new Uint8Array(lineArt.data) };

    fill(ink, 300, 106, 380, 116);
    fill(ink, 420, 96, 600, 110);

    if (over)
    {
        fill(ink, 300, 90, 380, 98);
    }

    const rows: Array<Box> = [{ x0: 300, y0: over ? 88 : 98, x1: 600, y1: 118 }];
    const found = extractSegments(lineArt, 14, 12, 0, 0, ink, 10, rows, 0.4, null, rows, null);
    let end = 0;

    for (const horizontal of found.horizontals)
    {
        end = Math.max(end, horizontal.box.x1);
    }

    return end;
}

test("a branch runs on over a clade's name that a row of text took in with the tip's name", () =>
{
    assert.ok(measureBranchThroughRow(false) >= 398);
});

test("a branch with lettering over and under it inside a row of text stops at the row", () =>
{
    assert.ok(measureBranchThroughRow(true) <= 300);
});
