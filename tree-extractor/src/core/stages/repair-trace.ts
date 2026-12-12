/**
 * Mends the traced tree before names are paired: junctions that are no splits, ladders of
 * nodes read as one, and tips that belong to another node than the one they hang from.
 */

import type { Box, Tip, TreeNode } from "../types.ts";
import { pruneDegenerateNodes } from "../tree.ts";
import { createDarkMask } from "../raster.ts";
import { resolveStaircases } from "../staircase.ts";
import { createId, sortChildren } from "../edit.ts";
import type { TracedFigure } from "./traced-figure.ts";

/**
 * Hands a tip to the sister node whose line it ends on.
 *
 * A tip that ends on the line of a sister node, a connector's length from its parent,
 * is that node's stem read twice: on a ladder of nodes a few pixels apart the next node
 * is joined to its parent by the short connector between their lines, and the same
 * few pixels, traced as a branch, end on the node's line as a tip with the node beside
 * it. The name printed there belongs to a tip of that node, so the tip is handed to
 * the node: left with its parent it sat one node too high (Boyd 2015, Callovosaurus).
 *
 * @param figure - The traced figure; its document is changed in place.
 */
function moveLadderTips(figure: TracedFigure): void
{
    const { document, glyphHeight, thickness } = figure;

    for (const tip of document.tips)
    {
        let parent: TreeNode | null = null;
        let sister: TreeNode | null = null;

        for (const node of document.nodes)
        {
            parent = node.id === tip.parent ? node : parent;
        }

        for (const node of document.nodes)
        {
            if (parent !== null && node.parent === parent.id && tip.x - parent.x <= 2 * glyphHeight && Math.abs(tip.x - node.x) <= thickness + 2 && tip.y >= node.y0 - thickness && tip.y <= node.y1 + thickness)
            {
                sister = node;
            }
        }

        if (parent === null || sister === null)
        {
            continue;
        }

        parent.children.splice(parent.children.indexOf(tip.id), 1);
        sister.children.push(tip.id);
        tip.parent = sister.id;
        sortChildren(document, sister);
    }
}

/**
 * Hands a tip beyond a frame's line back to the node its branch left.
 *
 * A branch that runs through a line of another piece of the drawing, the frame of a
 * chart beside the tree, ends for the tracer on that line, and the few pixels of it
 * beyond are a tip of the frame's piece. The tip is the branch's own: it is handed to
 * the node the branch left, where the two are on one level, the tip's stub is short,
 * the branch is long, the two nodes are of different pieces and nothing else leaves
 * that node there (Pol 2020, Jobaria, whose bar ends ten pixels past the right edge of
 * the plot).
 *
 * @param figure - The traced figure; its document is changed in place.
 */
function moveFrameTips(figure: TracedFigure): void
{
    const { document, glyphHeight, thickness, horizontals } = figure;

    function findPieceRoot(node: TreeNode): TreeNode
    {
        let top = node;
        let climbing = true;

        while (climbing)
        {
            climbing = false;

            for (const other of document.nodes)
            {
                if (other.id === top.parent)
                {
                    top = other;
                    climbing = true;
                }
            }
        }

        return top;
    }

    for (const tip of document.tips)
    {
        let frame: TreeNode | null = null;

        for (const node of document.nodes)
        {
            frame = node.id === tip.parent ? node : frame;
        }

        // With a name beside its end: a row that begins within two glyphs of it, at its
        // height. An end past a frame with nothing by it is a mark of the frame's.
        let named = false;

        for (const row of document.textLines)
        {
            named = named || (row.frame === undefined && row.glyphCount >= 4 && row.box.x0 >= tip.x - 2 && row.box.x0 <= tip.x + 2 * glyphHeight && row.box.y0 <= tip.y && row.box.y1 >= tip.y);
        }

        if (frame === null || !named || tip.x - frame.x > 3 * glyphHeight || tip.x < frame.x)
        {
            continue;
        }

        let source: TreeNode | null = null;

        for (const horizontal of horizontals)
        {
            const { box } = horizontal;
            const level = (box.y0 + box.y1) / 2;

            // The branch reaches the frame's line, or runs on through it to the tip,
            // from six glyphs before it or more.
            if (Math.abs(level - tip.y) > thickness + 1 || box.x1 < frame.x - thickness - 2 || frame.x - box.x0 < 6 * glyphHeight)
            {
                continue;
            }

            // It left the nearest node whose line it starts at or crosses: a stem
            // that arrives at a node's middle and a branch that leaves there are one
            // run of ink.
            for (const node of document.nodes)
            {
                if (node !== frame && node.x >= box.x0 - thickness - 2 && node.x <= frame.x - 6 * glyphHeight && level >= node.y0 - thickness && level <= node.y1 + thickness && (source === null || node.x > source.x))
                {
                    source = node;
                }
            }
        }

        if (source === null || findPieceRoot(source) === findPieceRoot(frame))
        {
            continue;
        }

        let taken = false;

        for (const other of document.tips)
        {
            taken = taken || (other.parent === source.id && Math.abs(other.y - tip.y) <= thickness + 2);
        }

        for (const other of document.nodes)
        {
            taken = taken || (other.parent === source.id && Math.abs((other.attachY ?? (other.y0 + other.y1) / 2) - tip.y) <= thickness + 2);
        }

        if (taken)
        {
            continue;
        }

        frame.children.splice(frame.children.indexOf(tip.id), 1);
        source.children.push(tip.id);
        tip.parent = source.id;
        sortChildren(document, source);
    }
}

/**
 * Reads a root line that lies on the image's edge.
 *
 * A tree whose root line is the frame of the figure: the line along the image's edge
 * spans the figure and is dropped as a frame, and a branch that leaves it beside the
 * tree's own stem has nothing to hang from. Where the root's stem and one other
 * branch both begin on a line of ink at the left edge that runs from the one to the
 * other, that stretch of the line is the root, with the branch's end as a tip (Pol
 * 2020, Plateosaurus, sister to all the rest).
 *
 * @param figure - The traced figure; its document is changed in place.
 */
function readEdgeRoot(figure: TracedFigure): void
{
    const { document, image, lineInk, glyphHeight, thickness, horizontals } = figure;

    let root: TreeNode | null = null;

    for (const node of document.nodes)
    {
        root = node.id === document.root ? node : root;
    }

    const margin = Math.max(4, Math.round(0.02 * image.width));
    let stem: Box | null = null;
    const loose = new Array<Box>();

    for (const horizontal of horizontals)
    {
        const { box } = horizontal;
        const level = (box.y0 + box.y1) / 2;

        if (root === null || box.x0 > margin)
        {
            continue;
        }

        if (Math.abs(box.x1 - root.x) <= thickness + 2 && level >= root.y0 - thickness && level <= root.y1 + thickness)
        {
            stem = box;
            continue;
        }

        // The branch begins left of the root node's own line, be it by a pixel or two:
        // one that begins at that line is the node's (Carr 2010, whose root stands
        // fifteen pixels in, with a long branch of its own).
        if (box.x0 > root.x - thickness / 2 - 2)
        {
            continue;
        }

        let ended = false;

        for (const tip of document.tips)
        {
            ended = ended || (Math.abs(tip.x - box.x1) <= thickness + 2 && Math.abs(tip.y - level) <= thickness + 2);
        }

        for (const node of document.nodes)
        {
            ended = ended || (Math.abs(node.x - box.x1) <= thickness + 2 && level >= node.y0 - thickness && level <= node.y1 + thickness);
        }

        // A branch, not a rule of a chart: it stops well short of the far edge.
        if (!ended && box.x1 - box.x0 >= 4 * glyphHeight && box.x1 <= 0.8 * image.width && Math.abs(level - (root.y0 + root.y1) / 2) <= 12 * glyphHeight)
        {
            loose.push(box);
        }
    }

    if (root !== null && stem !== null && loose.length === 1)
    {
        const branch = loose[0];
        const from = Math.round(Math.min((stem.y0 + stem.y1) / 2, (branch.y0 + branch.y1) / 2));
        const to = Math.round(Math.max((stem.y0 + stem.y1) / 2, (branch.y0 + branch.y1) / 2));
        let joined = true;

        for (let y = from; y <= to && joined; y++)
        {
            let inked = false;

            for (let x = 0; x <= Math.max(stem.x0, branch.x0) + thickness && !inked; x++)
            {
                inked = lineInk.data[y * lineInk.width + x] === 1;
            }

            joined = inked;
        }

        if (joined)
        {
            const tip: Tip = { id: createId(document, "t"), x: branch.x1, y: (branch.y0 + branch.y1) / 2, parent: null, textLine: null, label: null, match: null, source: "traced", age: null };
            const base: TreeNode = {
                id: createId(document, "n"),
                x: Math.min(stem.x0, branch.x0),
                y0: from,
                y1: to,
                attachY: null,
                parent: null,
                children: (branch.y0 + branch.y1) / 2 < (stem.y0 + stem.y1) / 2 ? [tip.id, root.id] : [root.id, tip.id],
                textLine: null,
                label: null,
                source: "traced",
                age: null,
            };

            tip.parent = base.id;
            root.parent = base.id;
            root.attachY = (stem.y0 + stem.y1) / 2;
            document.tips.push(tip);
            document.nodes.push(base);
            document.root = base.id;
            document.qc.push({ severity: "info", code: "edge-root-read", message: "the tree's root line lies on the image's edge; a branch that leaves it beside the tree's stem was read as the root's other child", subject: null });
        }
    }
}

/**
 * Mends the traced tree before names are paired.
 *
 * @param figure - The traced figure; its document is changed in place.
 */
export function repairTrace(figure: TracedFigure): void
{
    const { document, parameters, image, thickness, slantedTrace } = figure;

    // A junction the trace found nothing beyond, or one whose other children were lost, is
    // no split; it goes before the labels, so a tip never hangs from an empty node.
    const dissolved = pruneDegenerateNodes(document);

    if (dissolved > 0)
    {
        document.qc.push({ severity: "info", code: "degenerate-node-dissolved", message: `${dissolved} node(s) with fewer than two children were dissolved`, subject: null });
    }

    // A node whose vertical is several close verticals read as one is taken apart again.
    if (slantedTrace === null)
    {
        document.qc.push(...resolveStaircases(document, createDarkMask(image, parameters.lineThreshold, true, parameters.maxChroma), thickness));
    }

    // Tips that hang from the wrong node, on a ladder of nodes or beyond a frame's line,
    // are handed to their own.
    if (slantedTrace === null)
    {
        moveLadderTips(figure);
        moveFrameTips(figure);
    }

    // A root line on the image's edge was dropped as a frame, and is read again.
    if (slantedTrace === null && document.root !== null)
    {
        readEdgeRoot(figure);
    }
}
