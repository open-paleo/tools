import assert from "node:assert/strict";
import { test } from "node:test";

import type { ExtractionDocument, Tip, TreeNode } from "../src/core/types.ts";
import { createEmptyProfile } from "../src/core/profile.ts";
import { assignLeftoverNames } from "../src/core/tips/leftover-names.ts";

/**
 * Makes a document of one node with a tip for each name; a null name is a tip with no
 * label and no match.
 *
 * @param held - The name each tip holds, or null.
 * @returns The document.
 */
function createDocument(held: Array<string | null>): ExtractionDocument
{
    const tips = new Array<Tip>();
    const children = new Array<string>();

    for (let index = 0; index < held.length; index++)
    {
        const name = held[index];

        tips.push({ id: `t${index + 1}`, x: 300, y: 20 + 20 * index, parent: "n1", textLine: null, label: name, match: name === null ? null : { name, similarity: 1, margin: 1, accepted: true, source: "list" }, source: "traced", age: null });
        children.push(`t${index + 1}`);
    }

    const root: TreeNode = { id: "n1", x: 20, y0: 20, y1: 20 * held.length, attachY: null, parent: null, children, textLine: null, label: null, source: "traced", age: null };

    return {
        version: 1,
        image: { width: 600, height: 200, source: null, region: null, quarterTurns: 0 },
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
        profile: createEmptyProfile(),
        timings: {},
    };
}

test("assignLeftoverNames: the one tip left takes the one name left when tips and names are as many", () =>
{
    const document = createDocument(["Alpha", null, "Gamma"]);

    assignLeftoverNames(document, ["Alpha", "Beta", "Gamma"]);

    assert.equal(document.tips[1].match?.name, "Beta");
    assert.equal(document.tips[1].match?.accepted, true);
    assert.equal(document.qc.filter((issue) => issue.code === "last-name-given").length, 1);
});

test("assignLeftoverNames: a tip with nothing read stays unnamed when the list is longer than the tree", () =>
{
    const document = createDocument(["Alpha", null, "Gamma"]);

    assignLeftoverNames(document, ["Alpha", "Beta", "Gamma", "Delta"]);

    assert.equal(document.tips[1].match, null);
});

test("assignLeftoverNames: two tips with nothing read stay unnamed", () =>
{
    const document = createDocument(["Alpha", null, null]);

    assignLeftoverNames(document, ["Alpha", "Beta", "Gamma"]);

    assert.equal(document.tips[1].match, null);
    assert.equal(document.tips[2].match, null);
});

test("assignLeftoverNames: a tip with a line of the tree beyond its end is no place for the last name", () =>
{
    const document = createDocument(["Alpha", null, "Gamma"]);

    document.verticals.push({ id: "v1", orientation: "vertical", box: { x0: 340, y0: 30, x1: 343, y1: 60 } });
    assignLeftoverNames(document, ["Alpha", "Beta", "Gamma"]);

    assert.equal(document.tips[1].match, null);
});
