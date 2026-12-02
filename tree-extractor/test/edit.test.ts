import assert from "node:assert/strict";
import { test } from "node:test";

import type { ExtractionDocument } from "../src/core/types.ts";
import { createEmptyProfile } from "../src/core/profile.ts";
import { addNode, addTip, deleteNode, deleteTip, findRootOf, joinAtTip, moveUnder } from "../src/core/edit.ts";
import { assignPixelLengths, findTreeRoots, refreshDisconnectedIssues } from "../src/core/tree.ts";
import { collectTreeTaxa, formatDocumentAsNewick, formatDocumentTreesAsNewick } from "../src/core/newick.ts";
import { formatNexus } from "../src/core/nexus.ts";

/**
 * A root at x=50 with tips at heights 20, 60 and 120 ending at x=150.
 */
function createFlatTree(): ExtractionDocument
{
    return {
        version: 1,
        profile: createEmptyProfile(),
        image: { width: 200, height: 150, source: null, region: null, quarterTurns: 0 },
        horizontals: [],
        verticals: [],
        textLines: [],
        nodes: [{ id: "n1", x: 50, y0: 20, y1: 120, attachY: null, parent: null, children: ["t1", "t2", "t3"], textLine: null, label: null, source: "traced", age: null }],
        tips: [
            { id: "t1", x: 150, y: 20, parent: "n1", textLine: null, label: null, match: null, source: "traced", age: null },
            { id: "t2", x: 150, y: 60, parent: "n1", textLine: null, label: null, match: null, source: "traced", age: null },
            { id: "t3", x: 150, y: 120, parent: "n1", textLine: null, label: null, match: null, source: "traced", age: null },
        ],
        root: "n1",
        qc: [],
        rejectedVerticals: [],
        branches: [],
        glyphHeight: 10,
        timings: {},
    };
}

/**
 * The flat tree with t2 and t3 grouped under n2 at x=100.
 */
function createNestedTree(): ExtractionDocument
{
    const document = createFlatTree();
    document.nodes.push({ id: "n2", x: 100, y0: 60, y1: 120, attachY: 90, parent: "n1", children: ["t2", "t3"], textLine: null, label: null, source: "traced", age: null });
    document.nodes[0].children = ["t1", "n2"];
    document.tips[1].parent = "n2";
    document.tips[2].parent = "n2";

    return document;
}

test("addNode groups the children whose branches cross the new vertical", () =>
{
    const document = createFlatTree();
    const result = addNode(document, 100, 55, 125);
    assert.ok(result.ok, result.message);
    assert.equal(formatDocumentAsNewick(document), "(t1,(t2,t3));");
    assert.equal(document.nodes[1].source, "manual");
    assert.equal(document.tips[1].parent, result.id);
});

test("addNode refuses when nothing crosses the vertical", () =>
{
    const document = createFlatTree();
    assert.equal(addNode(document, 100, 80, 100).ok, false);
    assert.equal(formatDocumentAsNewick(document), "(t1,t2,t3);");
});

test("addTip hangs from the node to its left and sorts into place", () =>
{
    const document = createFlatTree();
    const result = addTip(document, 150, 90);
    assert.ok(result.ok);
    assert.equal(result.id, "t4");
    assert.equal(formatDocumentAsNewick(document), "(t1,t2,t4,t3);");
});

test("deleteTip collapses a parent left with one child", () =>
{
    const document = createNestedTree();
    assert.equal(formatDocumentAsNewick(document), "(t1,(t2,t3));");
    assert.ok(deleteTip(document, "t2").ok);
    assert.equal(formatDocumentAsNewick(document), "(t1,t3);");
    assert.equal(document.nodes.length, 1);
    assert.equal(document.tips[1].parent, "n1");
});

test("deleteNode dissolves it into a polytomy and refuses a branching root", () =>
{
    const document = createNestedTree();
    assert.ok(deleteNode(document, "n2").ok);
    assert.equal(formatDocumentAsNewick(document), "(t1,t2,t3);");
    assert.equal(deleteNode(document, "n1").ok, false);
});

test("new identifiers are unique among current elements", () =>
{
    const document = createNestedTree();
    deleteTip(document, "t3");
    const first = addTip(document, 150, 100);
    const second = addTip(document, 150, 110);
    assert.notEqual(first.id, second.id);
    assert.equal(document.tips.length, 4);
    const ids = new Set<string>();

    for (const tip of document.tips)
    {
        ids.add(tip.id);
    }

    assert.equal(ids.size, 4);
});

test("moveUnder moves a tip under another node and collapses the parent it leaves", () =>
{
    const document = createNestedTree();
    const result = moveUnder(document, "t1", "n2");
    assert.equal(result.ok, true);
    assert.equal(formatDocumentAsNewick(document), "(t1,t2,t3);");
    assert.equal(document.nodes.length, 1);
    assert.equal(document.nodes[0].id, "n2");
    assert.equal(document.root, "n2");
});

test("moveUnder grows the new parent's vertical to reach the moved element", () =>
{
    const document = createNestedTree();
    moveUnder(document, "t1", "n2");
    const node = document.nodes.find((candidate) => candidate.id === "n2");
    assert.ok(node !== undefined);
    assert.equal(node.y0, 20);
    assert.equal(node.y1, 120);
});

test("moveUnder refuses a node's own descendant, the root and the current parent", () =>
{
    const document = createNestedTree();
    assert.equal(moveUnder(document, "n1", "n2").ok, false);
    assert.equal(moveUnder(document, "n2", "n2").ok, false);
    assert.equal(moveUnder(document, "t2", "n2").ok, false);
    assert.equal(formatDocumentAsNewick(document), "(t1,(t2,t3));");
});

test("moveUnder reattaches the root of a disconnected piece", () =>
{
    const document = createFlatTree();
    document.nodes.push({ id: "n9", x: 80, y0: 130, y1: 145, attachY: null, parent: null, children: ["t8", "t9"], textLine: null, label: null, source: "traced", age: null });
    document.tips.push(
        { id: "t8", x: 150, y: 130, parent: "n9", textLine: null, label: null, match: null, source: "traced", age: null },
        { id: "t9", x: 150, y: 145, parent: "n9", textLine: null, label: null, match: null, source: "traced", age: null },
    );
    const result = moveUnder(document, "n9", "n1");
    assert.equal(result.ok, true);
    assert.equal(formatDocumentAsNewick(document), "(t1,t2,t3,(t8,t9));");
    assert.equal(document.root, "n1");
});

/**
 * The flat tree, and a piece of two tips rooted at n9 below it.
 */
function createTreeWithPiece(): ExtractionDocument
{
    const document = createFlatTree();

    document.nodes.push({ id: "n9", x: 80, y0: 130, y1: 145, attachY: null, parent: null, children: ["t8", "t9"], textLine: null, label: null, source: "traced", age: null });
    document.tips.push(
        { id: "t8", x: 150, y: 130, parent: "n9", textLine: null, label: null, match: null, source: "traced", age: null },
        { id: "t9", x: 150, y: 145, parent: "n9", textLine: null, label: null, match: null, source: "traced", age: null },
    );

    return document;
}

test("moveUnder moves the main tree's root into another tree, whose root is then the document's", () =>
{
    const document = createTreeWithPiece();
    const result = moveUnder(document, "n1", "n9");

    assert.ok(result.ok, result.message);
    assert.equal(document.root, "n9");
    assert.equal(findRootOf(document, "t1"), "n9");
    assert.equal(formatDocumentTreesAsNewick(document, { branchLengths: false }).length, 1);
});

test("joinAtTip puts a tree in the place of the tip that stands for it and keeps the tip's name", () =>
{
    const document = createTreeWithPiece();

    document.tips[1].label = "MANIRAPTORA";

    const result = joinAtTip(document, "n9", "t2");

    assert.ok(result.ok, result.message);
    assert.equal(formatDocumentAsNewick(document, { branchLengths: false }), "(t1,(t8,t9)MANIRAPTORA,t3);");
    assert.equal(document.tips.length, 4);
    assert.equal(document.root, "n1");
});

test("joinAtTip joins the main tree to a tip of the smaller one", () =>
{
    const document = createTreeWithPiece();
    const result = joinAtTip(document, "n1", "t8");

    assert.ok(result.ok, result.message);
    assert.equal(document.root, "n9");
    assert.equal(formatDocumentAsNewick(document, { branchLengths: false }), "((t1,t2,t3),t9);");
});

test("joinAtTip refuses a tip of the same tree, and a node that is no root", () =>
{
    const document = createTreeWithPiece();

    assert.equal(joinAtTip(document, "n1", "t2").ok, false);
    document.nodes[1].parent = "n1";
    document.nodes[0].children.push("n9");
    assert.equal(joinAtTip(document, "n9", "t1").ok, false);
});

test("refreshDisconnectedIssues names the loose pieces that exist now", () =>
{
    const document = createFlatTree();
    document.qc.push({ severity: "warning", code: "disconnected-subtree", message: "node n99 roots a disconnected subtree with 2 tip(s)", subject: "n99" });
    document.nodes.push({ id: "n9", x: 80, y0: 130, y1: 145, attachY: null, parent: null, children: ["t8"], textLine: null, label: null, source: "traced", age: null });
    document.tips.push(
        { id: "t8", x: 150, y: 130, parent: "n9", textLine: null, label: null, match: null, source: "traced", age: null },
        { id: "t9", x: 150, y: 145, parent: null, textLine: null, label: null, match: null, source: "traced", age: null },
    );
    refreshDisconnectedIssues(document);
    assert.deepEqual(document.qc.map((issue) => issue.subject), ["n9", "t9"]);
});

test("assignPixelLengths measures each branch from its parent and the Newick carries it", () =>
{
    const document = createNestedTree();
    document.tips[0].x = 120;
    assert.equal(assignPixelLengths(document), 4);
    assert.equal(formatDocumentAsNewick(document), "(t1:70,(t2:50,t3:50):50);");
    assert.equal(formatDocumentAsNewick(document, { branchLengths: false }), "(t1,(t2,t3));");
});

/**
 * The flat tree with a second tree beside it: five tips under n5, and a scrap of two under
 * n9. Tips of both trees are named, two of them alike.
 */
function createTwoTrees(): ExtractionDocument
{
    const document = createFlatTree();
    const names = ["Alpha", "Beta", "Gamma"];

    for (let index = 0; index < 3; index++)
    {
        document.tips[index].label = names[index];
        document.tips[index].match = { name: names[index], similarity: 1, margin: 1, accepted: true, source: "list" };
    }

    const second = ["Alpha", "Delta", "Epsilon", "Zeta", "Eta"];
    const children = new Array<string>();

    for (let index = 0; index < second.length; index++)
    {
        const id = `t${index + 4}`;
        children.push(id);
        document.tips.push({ id, x: 450, y: 20 + 20 * index, parent: "n5", textLine: null, label: second[index], match: { name: second[index], similarity: 1, margin: 1, accepted: true, source: "list" }, source: "traced", age: null });
    }

    document.nodes.push({ id: "n5", x: 350, y0: 20, y1: 100, attachY: null, parent: null, children, textLine: null, label: null, source: "traced", age: null });
    document.tips.push({ id: "t10", x: 150, y: 140, parent: "n9", textLine: null, label: null, match: null, source: "traced", age: null });
    document.tips.push({ id: "t11", x: 150, y: 148, parent: "n9", textLine: null, label: null, match: null, source: "traced", age: null });
    document.nodes.push({ id: "n9", x: 120, y0: 140, y1: 148, attachY: null, parent: null, children: ["t10", "t11"], textLine: null, label: null, source: "traced", age: null });

    return document;
}

test("every tree of a reading is written, and a scrap is not", () =>
{
    const document = createTwoTrees();

    assert.deepEqual(findTreeRoots(document), ["n1", "n5"]);
    assert.deepEqual(formatDocumentTreesAsNewick(document), ["(Alpha,Beta,Gamma);", "(Alpha,Delta,Epsilon,Zeta,Eta);"]);
    assert.equal(formatDocumentAsNewick(document), "(Alpha,Beta,Gamma);");

    // A piece whose tips have no labels is a legend or a drawing, whatever its size.
    const unnamed = createTwoTrees();

    for (const tip of unnamed.tips)
    {
        tip.label = tip.parent === "n5" ? null : tip.label;
    }

    assert.deepEqual(findTreeRoots(unnamed), ["n1"]);

    // A name the two trees share is one taxon, and is numbered in neither.
    assert.deepEqual(collectTreeTaxa(document), ["Alpha", "Beta", "Gamma", "Delta", "Epsilon", "Zeta", "Eta"]);

    const nexus = formatNexus(formatDocumentTreesAsNewick(document), collectTreeTaxa(document), "extracted", null);
    assert.ok(nexus.includes("NTAX=7;"));
    assert.ok(nexus.includes("TREE extracted = [&R] (Alpha,Beta,Gamma);"));
    assert.ok(nexus.includes("TREE extracted_2 = [&R] (Alpha,Delta,Epsilon,Zeta,Eta);"));
});

test("a reading with several trees says so", () =>
{
    const document = createTwoTrees();
    refreshDisconnectedIssues(document);

    let several = 0;

    for (const issue of document.qc)
    {
        several += issue.code === "several-trees" ? 1 : 0;
    }

    assert.equal(several, 1);

    // Said once, however often the checks are refreshed.
    refreshDisconnectedIssues(document);
    several = 0;

    for (const issue of document.qc)
    {
        several += issue.code === "several-trees" ? 1 : 0;
    }

    assert.equal(several, 1);

    const single = createFlatTree();
    refreshDisconnectedIssues(single);
    assert.equal(single.qc.length, 0);
});
