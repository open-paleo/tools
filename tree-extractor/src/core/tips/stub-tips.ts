/**
 * Tips for names that stand beside a node's upright with only the mark of their range
 * between.
 */

import type { BranchRecord, ExtractionDocument, QcIssue, RgbaImage, Segment, TextLine, Tip, TreeNode } from "../types.ts";
import { createId } from "../edit.ts";
import { stubColored, stubDarkest } from "./tones.ts";

/**
 * Gives a tip to a name that stands beside a node's upright with only the mark of its
 * range between: a dash and a small bar run together, too short for a branch and taken for
 * lettering, a hollow box, or a bar that leaves the upright itself (Tortosa 2014: Elaphrosaurus,
 * Ekrixinatosaurus and the Pourcieux abelisaurid, each a dash and a square off its node's
 * line).
 *
 * The name's row has no tip. A node's upright stands a little to the left of where the
 * name begins, the row's middle between its ends. From within a glyph and a half of the
 * upright, ink runs unbroken toward the name for a glyph's height or more, as no letter
 * does at mid-height, and ends in a block half a glyph tall, before the name's last two
 * glyphs. Nothing leaves the node at that height already.
 *
 * @param document - Extraction document, after labels were assigned; changed in place.
 * @param image - The figure in the document's frame.
 * @returns A note when tips were made.
 */
export function recoverStubTips(document: ExtractionDocument, image: RgbaImage): Array<QcIssue>
{
    const { width, height, data } = image;
    const glyph = document.glyphHeight;
    const thickness = Math.max(1, Math.round(document.profile.lineThickness));
    let made = 0;

    // The node of an identifier.
    function findNode(id: string): TreeNode | undefined
    {
        for (const node of document.nodes)
        {
            if (node.id === id)
            {
                return node;
            }
        }

        return undefined;
    }

    function isInk(x: number, y: number): boolean
    {
        if (x < 0 || y < 0 || x >= width || y >= height)
        {
            return false;
        }

        const offset = 4 * (y * width + x);
        const red = data[offset];
        const green = data[offset + 1];
        const blue = data[offset + 2];

        // Dark, or a strong color: the bar of a range may be orange or yellow, as pale as
        // paper by its luminance and as much a mark as a black one (Diez Diaz 2025, five
        // tips on orange bars that hang on their nodes' lines).
        return 0.299 * red + 0.587 * green + 0.114 * blue < stubDarkest || Math.max(red, green, blue) - Math.min(red, green, blue) >= stubColored;
    }

    function isInkNear(x: number, y: number): boolean
    {
        return isInk(x, y) || isInk(x, y - 1) || isInk(x, y + 1);
    }

    // How tall the ink of a column stands about a height.
    function measureColumn(x: number, y: number): number
    {
        let tall = isInkNear(x, y) ? 1 : 0;

        for (const way of [-1, 1])
        {
            for (let offset = 1; tall > 0 && offset <= glyph && isInk(x, y + way * offset); offset++)
            {
                tall++;
            }
        }

        return tall;
    }

    // Whether ink lies over or under a place, within a glyph's height of it.
    function hasEdge(x: number, y: number, way: number): boolean
    {
        for (let offset = 2; offset <= glyph; offset++)
        {
            if (isInk(x, y + way * offset))
            {
                return true;
            }
        }

        return false;
    }

    // Whether a wall closes a hollow at a column: ink there, or a pixel or two on, all the
    // way from the line over the hollow to the line under it, as those stand just inside.
    // Two branches that leave a node a little apart have white between them as a box has,
    // and what ends that white is the first letter of a name, not a wall from one to the
    // other.
    function isWalled(x: number, inside: number, y: number): boolean
    {
        let over = 2;
        let under = 2;

        while (over <= glyph && !isInk(inside, y - over))
        {
            over++;
        }

        while (under <= glyph && !isInk(inside, y + under))
        {
            under++;
        }

        for (let at = y - over; at <= y + under; at++)
        {
            if (!isInk(x, at) && !isInk(x + 1, at) && !isInk(x + 2, at))
            {
                return false;
            }
        }

        return true;
    }

    // Where the mark that leaves an upright at a height ends, or -1 when there is none.
    // Its dash may stand a little off the upright and off the block: gaps under half a
    // glyph are passed, which is less than the space before the name.
    function findMarkEnd(upright: number, y: number, rowStart: number): number
    {
        const whole = measureMark(upright, y, width);

        // Read as it stands first. Failing that, stopped where the name's row begins: a
        // name set five pixels after its bar is closer than the gaps passed within a mark,
        // and the mark ran on into its letters (Gonzalez Riga 2018).
        const stopped = whole >= 0 ? whole : measureMark(upright, y, rowStart);

        // Failing that too where the row took in the mark and begins at the upright: a
        // framed box with a fill too pale to be ink and a symbol inside it, a third of a
        // glyph before its name (Hendrickx 2024, the one tip of its node whose branch is
        // a stub at the upright's end).
        return stopped >= 0 || rowStart > upright + 1.5 * glyph ? stopped : findFrameEnd(upright, y);
    }

    // Where the framed box that leaves an upright at a height ends, or -1: a wall most of
    // a glyph tall within a glyph and a half, a second as tall eight tenths of a glyph to
    // six glyphs on, a line over and one under all the way between them, and a quarter of
    // a glyph of ground after the second. Most of what lies between is lower than the walls.
    function findFrameEnd(upright: number, y: number): number
    {
        let first = upright + thickness + 1;

        while (first <= upright + 1.5 * glyph && measureColumn(first, y) < 0.8 * glyph)
        {
            first++;
        }

        const tall = measureColumn(first, y);
        let last = -1;
        let blank = 0;
        let full = 0;

        for (let x = first; x < width && x <= first + 6 * glyph && 4 * blank < glyph; x++)
        {
            const column = measureColumn(x, y);

            blank = column === 0 && !hasEdge(x, y, -1) && !hasEdge(x, y, 1) ? blank + 1 : 0;
            last = Math.abs(column - tall) <= 2 ? x : last;
            full += Math.abs(column - tall) <= 2 ? 1 : 0;

            // Between the walls the frame's two lines run on.
            if (blank === 0 && column < tall - 2 && (!hasEdge(x, y, -1) || !hasEdge(x, y, 1)) && !isInkNear(x, y))
            {
                return -1;
            }
        }

        // A frame, and no band of color: as tall as its walls at under half of its columns
        // (Poole 2022, a clade's name after a band of blue beside a node's line).
        if (first > upright + 1.5 * glyph || last - first < 0.8 * glyph || 4 * blank < glyph || 2 * full > last - first)
        {
            return -1;
        }

        // The ground begins at the second wall.
        for (let x = last + 1; x <= last + glyph / 4; x++)
        {
            if (measureColumn(x, y) > 0)
            {
                return -1;
            }
        }

        return last + 1;
    }

    // The same, with the mark stopped at a column: the width of the image for none.
    function measureMark(upright: number, y: number, stop: number): number
    {
        const widest = Math.floor(0.4 * glyph);
        let start = upright + thickness + 1;

        while (start <= upright + 1.5 * glyph && !isInkNear(start, y))
        {
            start++;
        }

        let end = start;
        let blank = 0;

        // A stop is used when it lies a glyph or more past the mark's start.
        const limit = stop < width && stop >= start + glyph ? stop : width;

        if (stop < width && limit === width)
        {
            return -1;
        }

        for (let x = start; x < limit && blank <= widest; x++)
        {
            blank = isInkNear(x, y) ? 0 : blank + 1;
            end = blank === 0 ? x + 1 : end;
        }

        // Stopped there, the mark must have ended before the name: two pixels of ground at
        // the least between them. Ink that runs right up to a row is under the row or part
        // of it, a band of color behind a clade's name or a line a support value sits on
        // (Poole 2022, a support value and a clade's name each given a tip without this).
        if (limit < width && end > limit - 2)
        {
            return -1;
        }

        // And it must end in a bar: for a glyph and a half before its end, half a glyph
        // tall at every column with its upper edge level. The end of a slanted branch
        // stops before a name as well, as thick by its height and not level, and so does
        // a dash (Sues 2016, a name given to the node its neighbor's branch leaves).
        if (limit < width)
        {
            const from = Math.round(end - 1.5 * glyph);
            let highest = Infinity;
            let lowest = -Infinity;

            if (from < start)
            {
                return -1;
            }

            for (let x = from; x < end - 2; x++)
            {
                if (2 * measureColumn(x, y) < glyph)
                {
                    return -1;
                }

                let top = y;

                while (top > 0 && isInk(x, top - 1))
                {
                    top--;
                }

                highest = Math.min(highest, top);
                lowest = Math.max(lowest, top);
            }

            return lowest - highest <= 2 ? end : -1;
        }

        // Or the mark is an outlined box, the range of a tip drawn hollow: past the ink a
        // stretch white at this height with a line over it and a line under it, each
        // within a glyph, as far as the box's far wall (Boyd 2015, Callovosaurus, a
        // hollow box set against the dot of its node).
        // The box may begin at the upright itself, which is then its near wall.
        const first = upright + thickness + 1;
        let hollow = !isInkNear(first, y) && hasEdge(first, y, -1) && hasEdge(first, y, 1) ? first : end;
        const opening = hollow;

        while (hollow < width && !isInkNear(hollow, y) && hasEdge(hollow, y, -1) && hasEdge(hollow, y, 1))
        {
            hollow++;
        }

        if (hollow - opening >= 0.5 * glyph && hollow - opening <= 6 * glyph && hollow < width && isInkNear(hollow, y) && isWalled(hollow, hollow - 1, y))
        {
            return hollow + thickness;
        }

        if (start > upright + 1.5 * glyph || end - start < glyph)
        {
            return -1;
        }

        // The block it ends in: solid, half a glyph tall for most of half a glyph's
        // length. The stroke of a letter is as tall and a quarter as long.
        for (let x = end - 2; x >= end - 1 - widest; x--)
        {
            if (2 * measureColumn(x, y) < glyph)
            {
                return -1;
            }
        }

        return end;
    }

    // Whether a node's upright reaches a height: within its span, or past its end by ink
    // that runs on, where the name would be its first or last child.
    function reaches(node: TreeNode, y: number): boolean
    {
        const x = Math.round(node.x);

        if (y < node.y0 - 2 * glyph || y > node.y1 + 2 * glyph)
        {
            return false;
        }

        // Past the upright's end the ink must run on in one column: the upright's own, or
        // that of a second upright a few pixels right of it, the next step of a ladder
        // with the bar on its foot. The last half glyph before the height need not be
        // ink: the upright ends on the bar's upper or lower part, short of its middle
        // (Diez Diaz 2025, where one such upright ends two pixels short).
        const from = y < node.y0 ? Math.ceil(y + 0.5 * glyph) : Math.round(node.y1) + thickness + 1;
        const to = y < node.y0 ? Math.round(node.y0) - thickness - 1 : Math.floor(y - 0.5 * glyph);

        // Within the upright's own span, or a line's thickness past it, nothing is asked.
        if (y >= node.y0 - thickness && y <= node.y1 + thickness)
        {
            return true;
        }

        // Past it, some ink must run on, three rows of it at the least: a name half a glyph beyond
        // an upright's end with nothing between is no child of it (Sanchez-Fenollosa 2026).
        const last = Math.max(from + 2, to);

        for (let column = x - 1; column <= x + 0.6 * glyph; column++)
        {
            let whole = true;

            for (let at = from; whole && at <= last; at++)
            {
                // An upright: ink a few pixels broad with ground after it. The near edge
                // of the bar itself is ink at every row too, and runs on for the bar's
                // length (Sanchez-Fenollosa 2026, a name given to the node over its own).
                whole = (isInk(column, at) || isInk(column + 1, at)) && !isInk(column + 2 * thickness + 4, at) && !isInk(column + 2 * thickness + 5, at);
            }

            if (whole)
            {
                return true;
            }
        }

        return false;
    }

    // A node whose every child is such a mark has no branch leaving it, and is no node of
    // the trace: its stem ends on its upright as a tip with no name. Where two names or
    // more stand beside that upright with their marks, the tip is made the node (Gonzalez
    // Riga 2018, two orange bars on one upright).
    const promoted = new Map<TreeNode, Tip>();

    for (const tip of [...document.tips])
    {
        const parent = tip.parent === null ? undefined : findNode(tip.parent);

        if (tip.textLine !== null || parent === undefined)
        {
            continue;
        }

        let upright: Segment | null = null;

        for (const vertical of document.verticals)
        {
            const { box } = vertical;
            const stands = tip.x >= box.x0 - 2 && tip.x <= box.x1 + 2 && tip.y >= box.y0 - thickness && tip.y <= box.y1 + thickness && box.y1 - box.y0 >= glyph;

            upright = stands && (upright === null || box.y1 - box.y0 > upright.box.y1 - upright.box.y0) ? vertical : upright;
        }

        if (upright === null)
        {
            continue;
        }

        const x = Math.round((upright.box.x0 + upright.box.x1) / 2);
        let names = 0;

        for (const row of document.textLines)
        {
            const middle = Math.round((row.box.y0 + row.box.y1) / 2);

            if (row.role !== "unassigned" || row.glyphCount < 4 || row.frame !== undefined || middle < upright.box.y0 - 0.5 * glyph || middle > upright.box.y1 + 0.5 * glyph)
            {
                continue;
            }

            const end = findMarkEnd(x, middle, row.box.x0);

            // A bar of some length, two glyphs or more: a dash before a name is found on
            // any upright that lettering stands beside.
            names += end >= x + 2 * glyph && end >= row.box.x0 - 2 * glyph && end <= row.box.x1 - 2 * glyph && end <= row.box.x0 + 12 * glyph ? 1 : 0;
        }

        if (names < 2)
        {
            continue;
        }

        const node: TreeNode = { id: createId(document, "n"), x, y0: upright.box.y0, y1: upright.box.y1, attachY: tip.y, parent: parent.id, children: [], textLine: null, label: null, source: "traced", age: null };

        parent.children[parent.children.indexOf(tip.id)] = node.id;
        document.nodes.push(node);
        document.tips.splice(document.tips.indexOf(tip), 1);
        promoted.set(node, tip);
    }

    // A node with one branch and one such mark was left with a single child and dissolved:
    // its upright stands, a stem ends on it and one branch leaves it, and the name with the
    // mark is beside it (Diez Diaz 2025, the sister of a tip on a long branch). The node is
    // made again for the tip that branch ends in, and takes the name's tip below.
    const restored = new Map<TreeNode, Tip>();

    for (const upright of document.verticals)
    {
        const x = Math.round((upright.box.x0 + upright.box.x1) / 2);
        let isNode = false;

        for (const node of document.nodes)
        {
            isNode = isNode || (Math.abs(node.x - x) <= thickness + 2 && node.y0 <= upright.box.y1 && node.y1 >= upright.box.y0);
        }

        if (isNode || upright.box.y1 - upright.box.y0 < glyph)
        {
            continue;
        }

        let stem: BranchRecord | null = null;
        let leaving: BranchRecord | null = null;
        let several = false;

        for (const branch of document.branches)
        {
            if (branch.right === upright.id)
            {
                several = several || stem !== null;
                stem = branch;
            }
            else if (branch.left === upright.id)
            {
                several = several || leaving !== null;
                leaving = branch;
            }
        }

        if (stem === null || leaving === null || several)
        {
            continue;
        }

        let names = 0;

        for (const row of document.textLines)
        {
            const middle = Math.round((row.box.y0 + row.box.y1) / 2);

            if (row.role !== "unassigned" || row.glyphCount < 4 || row.frame !== undefined || middle < upright.box.y0 - 0.5 * glyph || middle > upright.box.y1 + 0.5 * glyph)
            {
                continue;
            }

            const end = findMarkEnd(x, middle, row.box.x0);

            names += end >= x + 2 * glyph && end >= row.box.x0 - 2 * glyph && end <= row.box.x1 - 2 * glyph && end <= row.box.x0 + 12 * glyph ? 1 : 0;
        }

        // The tip the branch ends in: on its level, at its end or carried on past it.
        let held: Tip | null = null;

        for (const tip of document.tips)
        {
            if (tip.parent !== null && Math.abs(tip.y - leaving.y) <= thickness + 3 && tip.x >= leaving.x1 - 2 && (held === null || tip.x < held.x))
            {
                held = tip;
            }
        }

        const parent = held === null || held.parent === null ? undefined : findNode(held.parent);

        if (names !== 1 || held === null || parent === undefined || parent.x >= x)
        {
            continue;
        }

        const node: TreeNode = { id: createId(document, "n"), x, y0: upright.box.y0, y1: upright.box.y1, attachY: stem.y, parent: parent.id, children: [held.id], textLine: null, label: null, source: "traced", age: null };

        parent.children[parent.children.indexOf(held.id)] = node.id;
        held.parent = node.id;
        document.nodes.push(node);
        restored.set(node, held);
    }

    for (const row of document.textLines)
    {
        if (row.role !== "unassigned" || row.glyphCount < 4 || row.frame !== undefined)
        {
            continue;
        }

        const middle = Math.round((row.box.y0 + row.box.y1) / 2);
        let best: TreeNode | null = null;
        let bestEnd = -1;

        for (const node of document.nodes)
        {
            // The upright may stand inside the row's first two glyphs: a row takes in the
            // stem that arrives at the node's line with the mark that leaves it (Boyd
            // 2015, Notohypsilophodon and Callovosaurus on a ladder a few pixels apart).
            if (node.x > row.box.x0 + 2 * glyph || !reaches(node, middle))
            {
                continue;
            }

            const end = findMarkEnd(Math.round(node.x), middle, row.box.x0);

            // The mark ends where the name begins, or is the first of the row.
            if (end < 0 || end < row.box.x0 - 2 * glyph || end > row.box.x1 - 2 * glyph || end > row.box.x0 + 12 * glyph)
            {
                continue;
            }

            if (best === null || node.x > best.x)
            {
                best = node;
                bestEnd = end;
            }
        }

        if (best === null)
        {
            continue;
        }

        // Nothing leaves the node at that height already.
        let taken = false;

        for (const tip of document.tips)
        {
            taken = taken || (tip.parent === best.id && Math.abs(tip.y - middle) <= 0.6 * glyph);
        }

        for (const node of document.nodes)
        {
            taken = taken || (node.parent === best.id && Math.abs((node.attachY ?? (node.y0 + node.y1) / 2) - middle) <= 0.6 * glyph);
        }

        if (taken)
        {
            continue;
        }

        // A branch may end at the name already, its tip left without it: the end of a
        // thick branch stands at its upper edge, most of a glyph over the name's middle
        // (Sues 2016, a branch as thick as a bar). That tip takes the name, and no second
        // one is made beside it.
        let standing: Tip | null = null;
        let several = false;

        for (const candidate of document.tips)
        {
            if (candidate.textLine === null && candidate.parent !== null && candidate.x >= row.box.x0 - 2 * glyph && candidate.x <= row.box.x0 + 0.5 * glyph && candidate.y >= row.box.y0 - 0.5 * glyph && candidate.y <= row.box.y1 + 0.5 * glyph)
            {
                several = standing !== null;
                standing = candidate;
            }
        }

        if (standing !== null && !several)
        {
            standing.textLine = row.id;
            row.role = "tip";
            made++;

            continue;
        }

        const tip: Tip = { id: createId(document, "t"), x: bestEnd, y: middle, parent: best.id, textLine: row.id, label: null, match: null, source: "traced", age: null };

        document.tips.push(tip);
        row.role = "tip";
        made++;

        // The mark may leave a second upright a little right of the node's, one that
        // runs on to a child of the node: the name's own node, which the trace took for
        // a corner of that child's branch (Tortosa 2014, Elaphrosaurus with Limusaurus).
        let column = -1;
        let far = middle;

        for (let x = Math.round(best.x) + thickness + 2; x <= Math.min(bestEnd, best.x + 1.5 * glyph); x++)
        {
            for (const way of [-1, 1])
            {
                let y = middle;

                // The upright may end on the bar's upper or lower part, short of its
                // middle: it is looked for up to half a glyph off, and followed from there.
                while (!isInkNear(x, y) && Math.abs(y - middle) < 0.5 * glyph && y > 1 && y < height - 2)
                {
                    y += way;
                }

                while (isInkNear(x, y) && y > 0 && y < height - 1 && Math.abs(y - middle) <= 6 * glyph && isInk(x, y + way))
                {
                    y += way;
                }

                if (Math.abs(y - middle) > Math.abs(far - middle))
                {
                    far = y;
                    column = x;
                }
            }
        }

        let sister: Tip | TreeNode | null = null;

        // An upright that runs on clear of the name's own height: the wall of a hollow
        // box is as tall as the box, and no upright of the tree.
        if (Math.abs(far - middle) >= glyph && (far < row.box.y0 - thickness - 2 || far > row.box.y1 + thickness + 2))
        {
            let found = 0;

            for (const child of [...document.tips, ...document.nodes])
            {
                // A tip's branch leaves the upright's far end; a node's own upright
                // stands across it.
                const low = "children" in child ? child.y0 : child.y;
                const high = "children" in child ? child.y1 : child.y;

                if (child.parent === best.id && child !== tip && child.x > column && far >= low - thickness - 2 && far <= high + thickness + 2)
                {
                    sister = child;
                    found++;
                }
            }

            sister = found === 1 ? sister : null;
        }

        if (sister === null)
        {
            best.children.push(tip.id);
            continue;
        }

        const node: TreeNode = {
            id: createId(document, "n"),
            x: column,
            y0: Math.min(middle, far),
            y1: Math.max(middle, far),
            attachY: (middle + far) / 2,
            parent: best.id,
            children: far < middle ? [sister.id, tip.id] : [tip.id, sister.id],
            textLine: null,
            label: null,
            source: "traced",
            age: null,
        };

        best.children[best.children.indexOf(sister.id)] = node.id;
        sister.parent = node.id;
        tip.parent = node.id;
        document.nodes.push(node);
    }

    // A node made above that got fewer than two tips is the tip it was.
    for (const [node, tip] of promoted)
    {
        if (node.children.length >= 2)
        {
            continue;
        }

        const parent = node.parent === null ? undefined : findNode(node.parent);

        for (const child of node.children)
        {
            for (const candidate of document.tips)
            {
                if (candidate.id === child)
                {
                    for (const row of document.textLines)
                    {
                        row.role = row.id === candidate.textLine ? "unassigned" : row.role;
                    }
                }
            }
        }

        made -= node.children.length;

        const kept = new Array<Tip>();

        for (const candidate of document.tips)
        {
            if (!node.children.includes(candidate.id))
            {
                kept.push(candidate);
            }
        }

        document.tips = kept;
        document.nodes.splice(document.nodes.indexOf(node), 1);

        if (parent !== undefined)
        {
            parent.children[parent.children.indexOf(node.id)] = tip.id;
        }

        document.tips.push(tip);
    }

    // A node made again that got no second child is taken out, and its tip put back.
    for (const [node, tip] of restored)
    {
        if (node.children.length >= 2)
        {
            continue;
        }

        const parent = node.parent === null ? undefined : findNode(node.parent);

        if (parent !== undefined)
        {
            parent.children[parent.children.indexOf(node.id)] = tip.id;
            tip.parent = parent.id;
        }

        document.nodes.splice(document.nodes.indexOf(node), 1);
    }

    if (made === 0)
    {
        return [];
    }

    return [{ severity: "info", code: "stub-tips-recovered", message: `${made} tip(s) added for a name beside a node's upright with only the mark of its range between`, subject: null }];
}

/**
 * Gives a tip to a name that stands under or over a named tip's name, where a short
 * upright joins the two rows' heights and a stub leaves it toward the name: the second tip
 * of a node too short to be traced, whose first tip was found at the corner before it
 * (Poole 2022z, Zalmoxes shqiperorum under Zalmoxes robustus, Iyuku under Dysalotosaurus,
 * each pair on a node twenty pixels tall with a support value printed beside it).
 *
 * The name's row has no tip and is the next row to a tip's, one to two and a half glyphs
 * off. Within three glyphs right of that tip's end an upright of ink runs unbroken from the
 * one row's middle to the other's, and from it ink runs on toward the name for half a
 * glyph or more. The two tips then share a new node on that upright.
 *
 * @param document - Extraction document, after labels were assigned; changed in place.
 * @param image - The figure in the document's frame.
 * @returns A note when tips were made.
 */
export function recoverSisterStubTips(document: ExtractionDocument, image: RgbaImage): Array<QcIssue>
{
    const { width, height, data } = image;
    const glyph = document.glyphHeight;
    const thickness = Math.max(1, Math.round(document.profile.lineThickness));
    let made = 0;

    function isInk(x: number, y: number): boolean
    {
        const offset = 4 * (y * width + x);

        return x >= 0 && y >= 0 && x < width && y < height && 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2] < stubDarkest;
    }

    // Where the stub that leaves a column at a height ends, or -1 when it is under half a
    // glyph long.
    // A stub is drawn at its branch's height, which is the middle of the name's row to
    // within a few pixels.
    function findStubEnd(column: number, y: number): number
    {
        let end = column;

        while (end < width && (isInk(end, y) || isInk(end, y - 1) || isInk(end, y + 1) || isInk(end, y - 2) || isInk(end, y + 2) || isInk(end, y - 3) || isInk(end, y + 3)))
        {
            end++;
        }

        return end - column >= 0.5 * glyph ? end : -1;
    }

    // The same for a stub up to a third of a glyph off the height: a row's middle lies
    // lower than its branch where the name has letters that go below the line.
    function findStubNear(column: number, y: number): number
    {
        const reach = Math.round(glyph / 3);

        for (let offset = 0; offset <= reach; offset += 3)
        {
            if (isInk(column, y - offset))
            {
                return findStubEnd(column, y - offset);
            }

            if (isInk(column, y + offset))
            {
                return findStubEnd(column, y + offset);
            }
        }

        return -1;
    }

    for (const row of document.textLines)
    {
        if (row.role !== "unassigned" || row.glyphCount < 4 || row.frame !== undefined)
        {
            continue;
        }

        const middle = Math.round((row.box.y0 + row.box.y1) / 2);
        let sister: Tip | null = null;
        let column = -1;
        let stubEnd = -1;
        let sisterMiddle = 0;

        for (const tip of document.tips)
        {
            let own: TextLine | null = null;

            for (const line of document.textLines)
            {
                own = line.id === tip.textLine ? line : own;
            }

            if (own === null || tip.parent === null || own.frame !== undefined)
            {
                continue;
            }

            const other = Math.round((own.box.y0 + own.box.y1) / 2);
            const apart = Math.abs(other - middle);

            // The next row, and a name: one that runs well past the tip, whatever stands
            // at its start.
            if (apart < 0.8 * glyph || apart > 2.5 * glyph || row.box.x1 < tip.x + 4 * glyph || row.box.x0 > tip.x + 4 * glyph)
            {
                continue;
            }

            for (let x = Math.round(tip.x) - thickness - 2; x <= tip.x + 3 * glyph && column < 0; x++)
            {
                let whole = true;

                for (let y = Math.min(other, middle) + 3; y <= Math.max(other, middle) - 3 && whole; y++)
                {
                    whole = isInk(x, y);
                }

                const end = whole ? findStubEnd(x, middle) : -1;

                if (end >= 0 && findStubEnd(x, other) >= 0)
                {
                    column = x;
                    stubEnd = end;
                    sister = tip;
                    sisterMiddle = other;
                }
            }

            // A node drawn with rounded corners: the upright stops short of both rows'
            // middles by the corner's radius, and each stub begins that far right of it
            // (Zhou 2026, pairs of tips on a bracket the size of a letter, the whole of it
            // taken for lettering). The upright must still cross the gap between the two
            // rows, which no letter's stroke does.
            const radius = Math.round(Math.min(0.6 * glyph, apart / 3));
            const gapTop = Math.min(own.box.y1, row.box.y1);
            const gapBottom = Math.max(own.box.y0, row.box.y0);

            for (let x = Math.round(tip.x) + thickness + 2; x <= tip.x + 3 * glyph && column < 0 && gapBottom - gapTop >= 2; x++)
            {
                let whole = true;

                for (let y = Math.min(Math.min(other, middle) + radius, gapTop); y <= Math.max(Math.max(other, middle) - radius, gapBottom) && whole; y++)
                {
                    whole = isInk(x, y);
                }

                let ownStub = -1;
                let otherStub = -1;

                for (let start = x; whole && start <= x + radius && (ownStub < 0 || otherStub < 0); start++)
                {
                    ownStub = ownStub < 0 ? findStubNear(start, middle) : ownStub;
                    otherStub = otherStub < 0 ? findStubNear(start, other) : otherStub;
                }

                // A bracket's upright ends at its stubs, and nothing stands before the
                // bracket on the stubs' levels. The stems of letters in two rows of bold
                // names, one over the other, have the names' other letters there (Dalman
                // 2025, fig. 32), and the letters of a time scale run on (Maidment 2020).
                const upper = Math.min(other, middle) - Math.round(glyph / 3) - thickness - 2;
                const lower = Math.max(other, middle) + Math.round(glyph / 3) + thickness + 2;
                let bracket = !isInk(x, upper) && !isInk(x, lower);

                for (let before = x - thickness - 2; before >= x - glyph / 2 && bracket; before--)
                {
                    bracket = !isInk(before, middle) && !isInk(before, other);
                }

                if (ownStub >= 0 && otherStub >= 0 && bracket)
                {
                    column = x;
                    stubEnd = ownStub;
                    sister = tip;
                    sisterMiddle = other;
                }
            }
        }

        if (sister === null)
        {
            continue;
        }

        let parent: TreeNode | null = null;

        for (const node of document.nodes)
        {
            parent = node.id === sister.parent ? node : parent;
        }

        if (parent === null)
        {
            continue;
        }

        const tip: Tip = { id: createId(document, "t"), x: stubEnd, y: middle, parent: null, textLine: row.id, label: null, match: null, source: "traced", age: null };
        const node: TreeNode = {
            id: createId(document, "n"),
            x: column,
            y0: Math.min(sisterMiddle, middle),
            y1: Math.max(sisterMiddle, middle),
            attachY: (sisterMiddle + middle) / 2,
            parent: parent.id,
            children: sisterMiddle < middle ? [sister.id, tip.id] : [tip.id, sister.id],
            textLine: null,
            label: null,
            source: "traced",
            age: null,
        };

        tip.parent = node.id;
        parent.children[parent.children.indexOf(sister.id)] = node.id;
        sister.parent = node.id;
        document.tips.push(tip);
        document.nodes.push(node);
        row.role = "tip";
        made++;
    }

    if (made === 0)
    {
        return [];
    }

    return [{ severity: "info", code: "sister-stub-tips-recovered", message: `${made} tip(s) added for a name under or over a named tip's, on a node too short to trace`, subject: null }];
}
