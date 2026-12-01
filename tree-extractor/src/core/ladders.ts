/**
 * Ladders of nodes a few pixels apart. Where the line of a second node stands just right of
 * the first, joined to it by a connector a few pixels long, the tracer may hang the second
 * node's children on the first, and a pair comes out as part of a polytomy.
 */

import type { ExtractionDocument, QcIssue, RgbaImage, Tip, TreeNode } from "./types.ts";
import { createId, sortChildren } from "./edit.ts";

/**
 * Darkest a line's ink is not: at or above this luminance a pixel is ground.
 */
const lineDarkest = 128;

/**
 * Gives the height at which a child leaves its parent.
 *
 * @param child - A tip or a node.
 * @returns Its branch's height.
 */
function readLevel(child: Tip | TreeNode): number
{
    return "children" in child ? (child.attachY ?? (child.y0 + child.y1) / 2) : child.y;
}

/**
 * Takes apart a node of three children or more where a second upright stands within two
 * glyphs right of its own, running unbroken from one child's height to another's and no
 * further: those children, and any between them, hang from the second upright, which is a
 * node of its own (Qiu 2025, Compsognathus with the pair of Sinosauropteryx; Pol 2020,
 * Jobaria with Diplodocoid and Macronaria).
 *
 * At least one child is left on the first upright, clear of the second's span; a line that
 * spans all of them is the node's own, drawn double. The second upright is a line for
 * most of its length: the ink of a fan of slanted branches near their node is not.
 *
 * @param document - Extraction document; changed in place.
 * @param image - The figure in the document's frame.
 * @returns A note when nodes were added.
 */
export function splitLadderNodes(document: ExtractionDocument, image: RgbaImage): Array<QcIssue>
{
    const { width, height, data } = image;
    const glyph = document.glyphHeight;
    const thickness = Math.max(1, Math.round(document.profile.lineThickness));
    const slack = thickness + 2;
    let added = 0;

    function isInk(x: number, y: number): boolean
    {
        const offset = 4 * (y * width + x);

        return x >= 0 && y >= 0 && x < width && y < height && 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2] < lineDarkest;
    }

    for (const node of [...document.nodes])
    {
        if (node.children.length < 3)
        {
            continue;
        }

        const children = new Array<Tip | TreeNode>();

        for (const id of node.children)
        {
            for (const child of [...document.tips, ...document.nodes])
            {
                if (child.id === id)
                {
                    children.push(child);
                }
            }
        }

        let moved: Array<Tip | TreeNode> | null = null;
        let column = -1;
        let top = 0;
        let bottom = 0;

        for (let x = Math.round(node.x) + thickness + 2; x <= node.x + 2 * glyph && moved === null; x++)
        {
            for (const first of children)
            {
                for (const last of children)
                {
                    const from = Math.round(readLevel(first));
                    const to = Math.round(readLevel(last));

                    if (to - from < glyph || moved !== null)
                    {
                        continue;
                    }

                    // Ink all the way between the two heights, and none a little past either.
                    let whole = true;

                    for (let y = from; y <= to && whole; y++)
                    {
                        whole = isInk(x, y);
                    }

                    if (!whole || isInk(x, from - slack - 2) || isInk(x, to + slack + 2))
                    {
                        continue;
                    }

                    // A line, and not the thick of a fan: where slanted branches leave
                    // one point their ink runs together near it, and a column through
                    // that is ink from one branch to another (Averianov 2021, nine
                    // branches fanned from a node). Away from its ends the ink through
                    // the column is no broader than five lines: branches drawn thick in
                    // color are two or three times the figure's line (Cau 2018).
                    let thin = 0;
                    let rows = 0;

                    // Clear of the branches at its two ends, which are as broad as they are
                    // long; on an upright too short for that, a third of the way in.
                    const inset = to - from > 3 * (slack + 2) ? slack + 2 : Math.floor((to - from) / 3);

                    for (let y = from + inset; y <= to - inset; y++)
                    {
                        let left = x;
                        let right = x;

                        while (x - left <= 6 * thickness && isInk(left - 1, y))
                        {
                            left--;
                        }

                        while (right - x <= 6 * thickness && isInk(right + 1, y))
                        {
                            right++;
                        }

                        rows++;
                        thin += right - left + 1 <= 5 * thickness ? 1 : 0;
                    }

                    if (rows === 0 || 5 * thin < 4 * rows)
                    {
                        continue;
                    }

                    const inside = new Array<Tip | TreeNode>();
                    let clear = 0;
                    let fits = true;

                    for (const child of children)
                    {
                        const level = readLevel(child);

                        if (level >= from - slack && level <= to + slack)
                        {
                            inside.push(child);
                            // A node's own line stands right of the second upright. A tip
                            // may end before it: the connector into the second upright,
                            // read as that tip's branch.
                            fits = fits && (!("children" in child) || child.x > x);
                        }
                        else
                        {
                            clear += level < from - glyph / 2 || level > to + glyph / 2 ? 1 : 0;
                        }
                    }

                    if (fits && inside.length >= 2 && clear === children.length - inside.length && clear >= 1)
                    {
                        moved = inside;
                        column = x;
                        top = from;
                        bottom = to;
                    }
                }
            }
        }

        if (moved === null)
        {
            continue;
        }

        const second: TreeNode = {
            id: createId(document, "n"),
            x: column,
            y0: top,
            y1: bottom,
            attachY: (top + bottom) / 2,
            parent: node.id,
            children: [],
            textLine: null,
            label: null,
            source: "traced",
            age: null,
        };

        for (const child of moved)
        {
            node.children.splice(node.children.indexOf(child.id), 1);
            second.children.push(child.id);
            child.parent = second.id;
        }

        node.children.push(second.id);
        document.nodes.push(second);
        sortChildren(document, second);
        sortChildren(document, node);
        added++;
    }

    if (added === 0)
    {
        return [];
    }

    return [{ severity: "info", code: "ladder-nodes-split", message: `${added} node(s) were added where a second upright a few pixels right of a node's own held some of its branches`, subject: null }];
}
