/**
 * Manual edits to an extraction document: adding and removing tips and nodes. Each edit keeps
 * the tree consistent (children ordered top to bottom, parents updated, degenerate nodes
 * collapsed) and records that the element was made by hand.
 */

import type { ExtractionDocument, Tip, TreeNode } from "./types.ts";
import { cleanTaxonText, isLabelSized } from "./labels.ts";
import { mapPointToFrame } from "./geometry.ts";

/**
 * Outcome of an edit.
 */
export type EditResult = {
    /**
     * Whether the edit was applied.
     */
    ok: boolean;

    /**
     * What happened, for the status line.
     */
    message: string;

    /**
     * Identifier of the element created, when one was.
     */
    id: string | null;
};

/**
 * Finds a tip by identifier.
 *
 * @param document - Document to search.
 * @param id - Tip identifier.
 * @returns The tip, or null.
 */
export function findTipById(document: ExtractionDocument, id: string): Tip | null
{
    for (const tip of document.tips)
    {
        if (tip.id === id)
        {
            return tip;
        }
    }

    return null;
}

/**
 * Finds a node by identifier.
 *
 * @param document - Document to search.
 * @param id - Node identifier.
 * @returns The node, or null.
 */
export function findNodeById(document: ExtractionDocument, id: string): TreeNode | null
{
    for (const node of document.nodes)
    {
        if (node.id === id)
        {
            return node;
        }
    }

    return null;
}

/**
 * Height at which a child hangs off its parent: a tip's branch, or a node's junction.
 *
 * @param document - Document.
 * @param id - Tip or node identifier.
 * @returns Image y.
 */
export function getChildHeight(document: ExtractionDocument, id: string): number
{
    const tip = findTipById(document, id);

    if (tip !== null)
    {
        return tip.y;
    }

    const node = findNodeById(document, id);

    if (node !== null)
    {
        return node.attachY ?? (node.y0 + node.y1) / 2;
    }

    return 0;
}

/**
 * Horizontal position of a child: a tip's end, or a node's vertical.
 *
 * @param document - Document.
 * @param id - Tip or node identifier.
 * @returns Image x.
 */
function getChildX(document: ExtractionDocument, id: string): number
{
    const tip = findTipById(document, id);

    if (tip !== null)
    {
        return tip.x;
    }

    return findNodeById(document, id)?.x ?? 0;
}

/**
 * Orders a node's children top to bottom.
 *
 * @param document - Document.
 * @param node - Node whose children are sorted in place.
 */
export function sortChildren(document: ExtractionDocument, node: TreeNode): void
{
    function compareHeights(left: string, right: string): number
    {
        return getChildHeight(document, left) - getChildHeight(document, right);
    }

    node.children.sort(compareHeights);
}

/**
 * Makes an identifier that no element of the document uses.
 *
 * @param document - Document.
 * @param prefix - "t" for tips, "n" for nodes.
 * @returns A fresh identifier.
 */
export function createId(document: ExtractionDocument, prefix: string): string
{
    let highest = 0;

    for (const tip of document.tips)
    {
        highest = Math.max(highest, readNumber(tip.id, prefix));
    }

    for (const node of document.nodes)
    {
        highest = Math.max(highest, readNumber(node.id, prefix));
    }

    return `${prefix}${highest + 1}`;
}

/**
 * Reads the number from an identifier with the given prefix.
 *
 * @param id - Identifier such as "t12".
 * @param prefix - Expected prefix.
 * @returns The number, or 0 when the prefix does not match.
 */
function readNumber(id: string, prefix: string): number
{
    if (!id.startsWith(prefix))
    {
        return 0;
    }

    const value = Number(id.slice(prefix.length));

    return Number.isFinite(value) ? value : 0;
}

/**
 * Removes a child from a node's list.
 *
 * @param node - Parent node.
 * @param childId - Child to remove.
 */
function removeChild(node: TreeNode, childId: string): void
{
    const index = node.children.indexOf(childId);

    if (index >= 0)
    {
        node.children.splice(index, 1);
    }
}

/**
 * Removes a node that has lost its children: with none it disappears, with one its child takes
 * its place. Repeats upward while parents become degenerate.
 *
 * @param document - Document updated in place.
 * @param nodeId - Node to check.
 */
export function collapseDegenerateNode(document: ExtractionDocument, nodeId: string): void
{
    const node = findNodeById(document, nodeId);

    if (node === null || node.children.length >= 2)
    {
        return;
    }

    const parent = node.parent === null ? null : findNodeById(document, node.parent);
    const childId = node.children.length === 1 ? node.children[0] : null;

    if (childId !== null)
    {
        const child = findTipById(document, childId) ?? findNodeById(document, childId);

        if (child !== null)
        {
            child.parent = node.parent;
        }
    }

    if (parent !== null)
    {
        const index = parent.children.indexOf(node.id);

        if (index >= 0 && childId !== null)
        {
            parent.children[index] = childId;
        }
        else if (index >= 0)
        {
            parent.children.splice(index, 1);
        }
    }

    if (document.root === node.id)
    {
        document.root = childId !== null && findNodeById(document, childId) !== null ? childId : null;
    }

    const remaining = new Array<TreeNode>();

    for (const candidate of document.nodes)
    {
        if (candidate.id !== node.id)
        {
            remaining.push(candidate);
        }
    }

    document.nodes = remaining;

    if (parent !== null)
    {
        collapseDegenerateNode(document, parent.id);
    }
}

/**
 * Deletes a tip. A parent left with one child collapses.
 *
 * @param document - Document updated in place.
 * @param id - Tip identifier.
 * @returns The outcome.
 */
export function deleteTip(document: ExtractionDocument, id: string): EditResult
{
    const tip = findTipById(document, id);

    if (tip === null)
    {
        return { ok: false, message: `no tip ${id}`, id: null };
    }

    const remaining = new Array<Tip>();

    for (const candidate of document.tips)
    {
        if (candidate.id !== id)
        {
            remaining.push(candidate);
        }
    }

    document.tips = remaining;

    for (const line of document.textLines)
    {
        if (line.id === tip.textLine)
        {
            line.role = "unassigned";
        }
    }

    const parent = tip.parent === null ? null : findNodeById(document, tip.parent);

    if (parent !== null)
    {
        removeChild(parent, id);
        collapseDegenerateNode(document, parent.id);
    }

    return { ok: true, message: `deleted tip ${id}`, id: null };
}

/**
 * Deletes a node, handing its children to its parent (a polytomy there). The root can only be
 * deleted when it has a single node child, which becomes the root.
 *
 * @param document - Document updated in place.
 * @param id - Node identifier.
 * @returns The outcome.
 */
export function deleteNode(document: ExtractionDocument, id: string): EditResult
{
    const node = findNodeById(document, id);

    if (node === null)
    {
        return { ok: false, message: `no node ${id}`, id: null };
    }

    const parent = node.parent === null ? null : findNodeById(document, node.parent);

    if (parent === null)
    {
        const onlyChild = node.children.length === 1 ? findNodeById(document, node.children[0]) : null;

        if (onlyChild === null)
        {
            return { ok: false, message: `${id} is the root; delete its children first or add a node above it`, id: null };
        }

        onlyChild.parent = null;
        document.root = document.root === id ? onlyChild.id : document.root;
    }
    else
    {
        removeChild(parent, id);

        for (const childId of node.children)
        {
            const child = findTipById(document, childId) ?? findNodeById(document, childId);

            if (child !== null)
            {
                child.parent = parent.id;
            }

            parent.children.push(childId);
        }

        sortChildren(document, parent);
    }

    for (const line of document.textLines)
    {
        if (line.id === node.textLine)
        {
            line.role = "unassigned";
        }
    }

    const remaining = new Array<TreeNode>();

    for (const candidate of document.nodes)
    {
        if (candidate.id !== id)
        {
            remaining.push(candidate);
        }
    }

    document.nodes = remaining;

    return { ok: true, message: `deleted node ${id}; its children now hang from ${parent === null ? "the root" : parent.id}`, id: null };
}

/**
 * Finds the node whose vertical lies nearest to the left of a position and overlaps a span of
 * heights: the parent that a branch or connector at that position would hang from.
 *
 * @param document - Document.
 * @param x - Position whose parent is wanted.
 * @param y0 - Top of the span.
 * @param y1 - Bottom of the span.
 * @param slack - How far beyond a node's span the heights may lie.
 * @returns The parent, or null.
 */
export function findParentForPosition(document: ExtractionDocument, x: number, y0: number, y1: number, slack: number): TreeNode | null
{
    let best: TreeNode | null = null;

    for (const node of document.nodes)
    {
        const overlaps = y1 >= node.y0 - slack && y0 <= node.y1 + slack;

        if (node.x < x - 1 && overlaps && (best === null || node.x > best.x))
        {
            best = node;
        }
    }

    return best;
}

/**
 * Gives a new tip the nearest unassigned text line to its right, if there is one.
 *
 * @param document - Document.
 * @param tip - Tip updated in place.
 */
function assignNearestTextLine(document: ExtractionDocument, tip: Tip): void
{
    const glyph = document.glyphHeight;
    let bestDistance = Infinity;
    let bestIndex = -1;

    for (let index = 0; index < document.textLines.length; index++)
    {
        const line = document.textLines[index];
        const point = line.frame === undefined ? tip : mapPointToFrame(line.frame, tip.x, tip.y);
        const rowHeight = line.box.y1 - line.box.y0;
        const rise = line.frame === undefined ? (line.box.y0 + line.box.y1) / 2 - point.y : line.box.y1 - point.y;
        const fits = line.frame === undefined ? Math.abs(rise) <= 0.8 * glyph : rise <= 0.7 * rowHeight && rise >= -(1.8 * glyph + 0.4 * rowHeight);
        const offset = line.box.x0 - point.x;

        if (line.role !== "unassigned" || !isLabelSized(line, glyph) || !fits || offset < -1.5 * glyph || offset > 5 * glyph)
        {
            continue;
        }

        const distance = Math.abs(offset) + Math.abs(rise);

        if (distance < bestDistance)
        {
            bestDistance = distance;
            bestIndex = index;
        }
    }

    if (bestIndex < 0)
    {
        return;
    }

    const line = document.textLines[bestIndex];
    line.role = "tip";
    tip.textLine = line.id;

    if (line.ocr !== null)
    {
        const cleaned = cleanTaxonText(line.ocr.text);
        tip.label = cleaned.length > 0 ? cleaned : null;
    }
}

/**
 * Adds a tip at a position, hanging from the node whose vertical is nearest on the left.
 *
 * @param document - Document updated in place.
 * @param x - Branch end x.
 * @param y - Branch height.
 * @returns The outcome, with the new tip's identifier.
 */
export function addTip(document: ExtractionDocument, x: number, y: number): EditResult
{
    const parent = findParentForPosition(document, x, y, y, document.glyphHeight);
    const tip: Tip = {
        id: createId(document, "t"),
        x,
        y,
        parent: parent === null ? null : parent.id,
        textLine: null,
        label: null,
        match: null,
        source: "manual",
        age: null,
    };
    assignNearestTextLine(document, tip);
    document.tips.push(tip);

    if (parent === null)
    {
        return { ok: true, message: `added tip ${tip.id}, but no node lies to its left; it is not connected`, id: tip.id };
    }

    parent.children.push(tip.id);
    sortChildren(document, parent);

    return { ok: true, message: `added tip ${tip.id} under ${parent.id}`, id: tip.id };
}

/**
 * Adds a node whose vertical runs from y0 to y1 at x. It takes over the children of the node to
 * its left whose branches cross the new vertical, which is what drawing the missing connector
 * on the figure means.
 *
 * @param document - Document updated in place.
 * @param x - Position of the vertical.
 * @param y0 - Top of the vertical.
 * @param y1 - Bottom of the vertical.
 * @returns The outcome, with the new node's identifier.
 */
export function addNode(document: ExtractionDocument, x: number, y0: number, y1: number): EditResult
{
    const slack = document.glyphHeight;
    const parent = findParentForPosition(document, x, y0, y1, slack);

    if (parent === null)
    {
        return { ok: false, message: "no node lies to the left of that position to hang the new node from", id: null };
    }

    const taken = new Array<string>();
    const kept = new Array<string>();

    for (const childId of parent.children)
    {
        const height = getChildHeight(document, childId);

        if (height >= y0 - slack && height <= y1 + slack && getChildX(document, childId) > x)
        {
            taken.push(childId);
        }
        else
        {
            kept.push(childId);
        }
    }

    if (taken.length === 0)
    {
        return { ok: false, message: `no branches of ${parent.id} cross that vertical`, id: null };
    }

    const node: TreeNode = {
        id: createId(document, "n"),
        x,
        y0: Math.min(y0, y1),
        y1: Math.max(y0, y1),
        attachY: (y0 + y1) / 2,
        parent: parent.id,
        children: taken,
        textLine: null,
        label: null,
        source: "manual",
        age: null,
    };

    for (const childId of taken)
    {
        const child = findTipById(document, childId) ?? findNodeById(document, childId);

        if (child !== null)
        {
            child.parent = node.id;
        }
    }

    document.nodes.push(node);
    sortChildren(document, node);
    kept.push(node.id);
    parent.children = kept;
    sortChildren(document, parent);

    return { ok: true, message: `added node ${node.id} under ${parent.id} with ${taken.length} child(ren)`, id: node.id };
}

/**
 * Moves a tip or node under another node. The element leaves its parent, which collapses
 * when left with one child, and joins the new parent's children in order of height; the new
 * parent's vertical grows to reach the element when it does not already. Moving an element
 * under itself or one of its own descendants is refused. The root of a tree may be moved
 * under a node of another tree of the reading: that is how a piece the trace could not
 * connect is restored, and how two trees are joined.
 *
 * @param document - Document updated in place.
 * @param id - Tip or node to move.
 * @param parentId - Node to move it under.
 * @returns Outcome.
 */
export function moveUnder(document: ExtractionDocument, id: string, parentId: string): EditResult
{
    const tip = findTipById(document, id);
    const node = tip === null ? findNodeById(document, id) : null;
    const element = tip ?? node;

    if (element === null)
    {
        return { ok: false, message: `no tip or node ${id}`, id: null };
    }

    const parent = findNodeById(document, parentId);

    if (parent === null)
    {
        return { ok: false, message: `no node ${parentId}`, id: null };
    }

    if (element.parent === parentId)
    {
        return { ok: false, message: `${id} already hangs from ${parentId}`, id: null };
    }

    if (node !== null && (node.id === parentId || isDescendant(document, parentId, node.id)))
    {
        return { ok: false, message: `${parentId} lies under ${id}; a node cannot hang from its own descendant`, id: null };
    }

    // The root of the main tree may be moved into another tree of the reading: the trees
    // are then one, and its root is the other's (a tree drawn in two columns, where the
    // column read as the larger is the one that hangs from the other). Within its own tree
    // every node lies under it, and the move was refused above.
    if (node !== null && node.id === document.root)
    {
        document.root = findRootOf(document, parentId);
    }

    const oldParentId = element.parent;
    element.parent = parentId;
    parent.children.push(id);
    sortChildren(document, parent);
    const height = getChildHeight(document, id);
    parent.y0 = Math.min(parent.y0, height);
    parent.y1 = Math.max(parent.y1, height);

    if (oldParentId !== null)
    {
        const oldParent = findNodeById(document, oldParentId);

        if (oldParent !== null)
        {
            removeChild(oldParent, id);
            collapseDegenerateNode(document, oldParent.id);
        }
    }

    return { ok: true, message: `moved ${id} under ${parentId}`, id };
}

/**
 * Finds the root of the tree a tip or node belongs to.
 *
 * @param document - Document.
 * @param id - Tip or node.
 * @returns The identifier of its tree's root; the element's own when it has no parent.
 */
export function findRootOf(document: ExtractionDocument, id: string): string
{
    let current = id;

    for (let steps = 0; steps <= document.nodes.length; steps++)
    {
        const element = findTipById(document, current) ?? findNodeById(document, current);

        if (element === null || element.parent === null)
        {
            return current;
        }

        current = element.parent;
    }

    return current;
}

/**
 * Joins a tree to another at a tip that stands for it. A tree drawn in two columns ends a
 * branch of the first in an arrow or a name, "MANIRAPTORA", and begins the second column
 * with that clade's root; read, they are two trees, and the tip is the place of the second.
 * The root takes the tip's place under the tip's parent and the tip is removed. Its name
 * becomes the node's clade name where the node has none.
 *
 * Refused unless the element joined is the root of a tree and the tip belongs to another
 * tree and hangs from a node.
 *
 * @param document - Document updated in place.
 * @param rootId - Root of the tree to join.
 * @param tipId - Tip of another tree that stands for it.
 * @returns Outcome.
 */
export function joinAtTip(document: ExtractionDocument, rootId: string, tipId: string): EditResult
{
    const root = findNodeById(document, rootId);
    const tip = findTipById(document, tipId);

    if (root === null || tip === null)
    {
        return { ok: false, message: root === null ? `no node ${rootId}` : `no tip ${tipId}`, id: null };
    }

    if (root.parent !== null)
    {
        return { ok: false, message: `${rootId} is not the root of a tree; move it under a node instead`, id: null };
    }

    const parent = tip.parent === null ? null : findNodeById(document, tip.parent);

    if (parent === null)
    {
        return { ok: false, message: `${tipId} hangs from no node`, id: null };
    }

    if (findRootOf(document, tipId) === rootId)
    {
        return { ok: false, message: `${tipId} is a tip of the tree ${rootId} roots; a tree cannot be joined to itself`, id: null };
    }

    if (root.id === document.root)
    {
        document.root = findRootOf(document, tipId);
    }

    const children = new Array<string>();

    for (const child of parent.children)
    {
        children.push(child === tipId ? rootId : child);
    }

    parent.children = children;
    root.parent = parent.id;
    root.attachY = tip.y;

    // The tip's name is the clade's.
    const name = tip.match !== null && tip.match.accepted ? tip.match.name : tip.label;

    if ((root.name === undefined || root.name === null) && name !== null && name.length > 0)
    {
        root.name = name;
        root.nameLine = tip.textLine;
    }
    else
    {
        for (const line of document.textLines)
        {
            if (line.id === tip.textLine)
            {
                line.role = "unassigned";
            }
        }
    }

    const remaining = new Array<Tip>();

    for (const candidate of document.tips)
    {
        if (candidate.id !== tipId)
        {
            remaining.push(candidate);
        }
    }

    document.tips = remaining;
    sortChildren(document, parent);

    return { ok: true, message: `joined the tree ${rootId} at ${tipId}${root.name === name && name !== null ? `, as ${name}` : ""}`, id: rootId };
}

/**
 * Whether a node lies under another.
 *
 * @param document - Document.
 * @param id - Node to test.
 * @param ancestorId - Candidate ancestor.
 * @returns True when the ancestor is on the node's path to the root.
 */
function isDescendant(document: ExtractionDocument, id: string, ancestorId: string): boolean
{
    let current = findNodeById(document, id);

    while (current !== null && current.parent !== null)
    {
        if (current.parent === ancestorId)
        {
            return true;
        }

        current = findNodeById(document, current.parent);
    }

    return false;
}
