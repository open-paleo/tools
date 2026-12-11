/**
 * Tips that are no taxa: specks, numbers and blots read as names.
 */

import type { ExtractionDocument, Tip, TreeNode } from "../types.ts";

/**
 * Length of the horizontal segment that ends at a tip, or infinity when none is found (a tip
 * added by hand has no segment).
 *
 * @param document - Extraction document.
 * @param tip - Tip to measure.
 * @returns Segment length in pixels.
 */
function measureTipPiece(document: ExtractionDocument, tip: Tip): number
{
    for (const segment of document.horizontals)
    {
        const { box } = segment;

        if (Math.abs(box.x1 - tip.x) <= 1 && tip.y >= box.y0 - 1 && tip.y <= box.y1 + 1)
        {
            return box.x1 - box.x0;
        }
    }

    return Infinity;
}

/**
 * Removes tips with no label text whose branch is shorter than a couple of glyphs: the crossbar
 * of a digit touching a vertical, the end of a clipped stub. Nodes left with one child collapse.
 *
 * @param document - Document updated in place.
 * @param maxLength - Longest branch a debris tip can have.
 * @param minPiece - Shortest line piece a real tip can end; shorter pieces are debris whatever their reach.
 */
export function removeDebrisTips(document: ExtractionDocument, maxLength: number, minPiece: number): void
{
    const nodeById = new Map<string, TreeNode>();
    const tipById = new Map<string, Tip>();

    for (const node of document.nodes)
    {
        nodeById.set(node.id, node);
    }

    const debris = new Set<string>();

    for (const tip of document.tips)
    {
        const parent = tip.parent === null ? undefined : nodeById.get(tip.parent);
        // The piece of line that ends at the tip may be far shorter than its reach from the
        // parent when it attached loosely: the tip of a clade bracket, or a fleck.
        const piece = measureTipPiece(document, tip);

        if (tip.textLine === null && parent !== undefined && (tip.x - parent.x < maxLength || piece < minPiece))
        {
            debris.add(tip.id);
        }
        else
        {
            tipById.set(tip.id, tip);
        }
    }

    if (debris.size === 0)
    {
        return;
    }

    document.tips = [...tipById.values()];

    for (const node of document.nodes)
    {
        const kept = new Array<string>();

        for (const child of node.children)
        {
            if (!debris.has(child))
            {
                kept.push(child);
            }
        }

        node.children = kept;
    }

    document.qc.push({ severity: "info", code: "debris-removed", message: `${debris.size} short unlabelled tip(s) dropped as debris`, subject: null });
    let changed = true;

    while (changed)
    {
        changed = false;

        for (const node of [...nodeById.values()])
        {
            if (node.children.length > 1)
            {
                continue;
            }

            const childId = node.children[0];
            const child = childId === undefined ? undefined : (nodeById.get(childId) ?? tipById.get(childId));

            if (child !== undefined)
            {
                child.parent = node.parent;
            }

            const parent = node.parent === null ? undefined : nodeById.get(node.parent);

            if (parent !== undefined)
            {
                const index = parent.children.indexOf(node.id);

                if (index >= 0 && childId === undefined)
                {
                    parent.children.splice(index, 1);
                }
                else if (index >= 0)
                {
                    parent.children[index] = childId;
                }
            }

            if (document.root === node.id)
            {
                document.root = childId !== undefined && nodeById.has(childId) ? childId : null;
            }

            nodeById.delete(node.id);
            changed = true;
        }
    }

    document.nodes = [...nodeById.values()];
}

/**
 * Drops short tips whose label is not a name: a bare number (a fragment of a branch cut by a
 * support value, which then claimed the value as its label) or a scrap of two or three
 * characters that matched nothing, or a drawing on the node's line read as a row. The line
 * goes back to the pool.
 *
 * @param document - Document updated in place.
 * @param maxLength - Longest branch such a tip can have.
 */
export function removeNumericDebrisTips(document: ExtractionDocument, maxLength: number, maxScrapLength = maxLength): void
{
    for (const tip of document.tips)
    {
        // A row read as nothing but strokes, with no letter or digit in it, is line art that
        // was taken for a row: the upright and branch ends of a pair of tips (Cau 2018, "|").
        let strokes = false;

        for (const line of document.textLines)
        {
            strokes = strokes || (tip.label === null && line.id === tip.textLine && line.ocr !== null && line.ocr.text.trim() !== "" && !/[\p{L}\p{N}]/u.test(line.ocr.text));
        }

        if (tip.label === null && !strokes)
        {
            continue;
        }

        // A number that is a name of the paper's list is a name: the tips of a tree of
        // specimens are catalog numbers (Penkalski 2018, "813" on a branch two letters long).
        const listed = tip.match !== null && tip.match.accepted && tip.match.source === "list";
        const numeric = !listed && tip.label !== null && /^[0-9./]+$/.test(tip.label);
        let parentX: number | null = null;

        for (const node of document.nodes)
        {
            if (node.id === tip.parent)
            {
                parentX = node.x;
            }
        }

        // A row that begins before the line of its tip's own node, read with little
        // confidence as no name of the list, is a drawing on that line: a small map or a
        // silhouette set on a node (Hendrickx 2024, a map beside a clade's name).
        let blot = false;

        for (const line of document.textLines)
        {
            blot = blot || (line.id === tip.textLine && parentX !== null && line.box.x0 < parentX - 2 && line.box.x1 > parentX + 2 && line.ocr !== null && line.ocr.confidence < 50 && tip.match !== null && !tip.match.accepted);
        }

        const scrap = strokes || blot || (tip.label !== null && tip.label.length <= 3 && (tip.match === null || !tip.match.accepted));

        if (!numeric && !scrap)
        {
            continue;
        }

        const limit = numeric ? maxLength : maxScrapLength;

        if (parentX !== null && tip.x - parentX < limit)
        {
            for (const line of document.textLines)
            {
                if (line.id === tip.textLine)
                {
                    line.role = "unassigned";
                }
            }

            tip.textLine = null;
            tip.label = null;
            tip.match = null;
        }
    }

    removeDebrisTips(document, maxScrapLength, 0);
}
