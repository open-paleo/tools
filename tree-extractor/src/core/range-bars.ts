/**
 * Range bars too pale to be ink. A time tree draws each tip's range as a colored bar from
 * the end of its branch to its name; a bar near the ground's tone leaves the two apart.
 */

import type { BranchRecord, ExtractionDocument, Mask, QcIssue, RgbaImage, Segment, TextLine, Tip, TreeNode } from "./types.ts";
import { createId, deleteTip } from "./edit.ts";

/**
 * Least difference in color, summed over the channels, between a bar and the ground above
 * and below it.
 */
const barContrast = 40;

/**
 * Carries a tip through a colored bar to the name beyond it. From the end of each branch
 * that has no name, or whose name's row begins on the branch's end, the image is followed
 * to the right for as long as the row of pixels at the branch's height differs in color from
 * the rows above and below: a bar. The name that begins where the bar ends is the tip's, and
 * a row that took the bar in with its letters is cut back to the letters.
 *
 * @param document - Extraction document, after labels were assigned; changed in place.
 * @param image - The figure in the document's frame, in color.
 * @returns A note when tips were carried.
 */
export function carryTipsThroughBars(document: ExtractionDocument, image: RgbaImage): Array<QcIssue>
{
    const { width, height, data } = image;
    const glyph = document.glyphHeight;
    const apart = Math.max(4, Math.round(0.6 * glyph));
    let carried = 0;

    function differ(x: number, y: number, otherY: number): boolean
    {
        const first = 4 * (y * width + x);
        const second = 4 * (otherY * width + x);

        return Math.abs(data[first] - data[second]) + Math.abs(data[first + 1] - data[second + 1]) + Math.abs(data[first + 2] - data[second + 2]) >= barContrast;
    }

    // Where the bar that begins at a point ends, or the point itself with no bar there. A
    // bar is of one color from end to end; lettering differs from the ground too, but
    // changes from letter to gap.
    function findBarEnd(x: number, y: number): number
    {
        let end = x;
        let misses = 0;
        let first = -1;
        let last = -1;

        if (y - apart < 0 || y + apart >= height)
        {
            return x;
        }

        // A bar may be shaded: white at the branch's end, darkening to black and fading to
        // white again before the name (Herne 2019, four tips whose names stand past such
        // bars). It is then of no one color, but changes little from one pixel to the
        // next, where lettering changes at once; and it begins a little way past the
        // branch's end, where its shade first tells from the ground.
        for (let column = x + 2; column < width && misses <= (first < 0 ? apart : 2); column++)
        {
            const offset = 4 * (y * width + column);
            const steady = first < 0 || Math.abs(data[offset] - data[last]) + Math.abs(data[offset + 1] - data[last + 1]) + Math.abs(data[offset + 2] - data[last + 2]) < barContrast;

            if (steady && differ(column, y, y - apart) && differ(column, y, y + apart))
            {
                first = first < 0 ? offset : first;
                last = offset;
                end = column;
                misses = 0;
            }
            else
            {
                misses++;
            }
        }

        return end;
    }

    for (const tip of document.tips)
    {
        if (tip.parent === null)
        {
            continue;
        }

        let own: TextLine | null = null;

        for (const row of document.textLines)
        {
            own = row.id === tip.textLine ? row : own;
        }

        // A tip with a name a little way off is as it should be: only a row that begins on
        // the branch's very end may have taken a bar in (Otero 2015, where a row beginning
        // a letter's breadth off was cut and a split was lost).
        if (own !== null && own.box.x0 > tip.x + 3)
        {
            continue;
        }

        // The bar may sit a pixel or two off the branch's middle.
        let end = Math.round(tip.x);
        const level = Math.round(tip.y);

        for (let offset = -2; offset <= 2; offset++)
        {
            end = Math.max(end, findBarEnd(Math.round(tip.x), level + offset));
        }

        if (end - tip.x < 2 * glyph)
        {
            continue;
        }

        if (own !== null)
        {
            // The row took the bar in: it is cut back to what stands past the bar.
            if (own.box.x1 - end >= 3 * glyph && end > own.box.x0)
            {
                own.box = { ...own.box, x0: end + 1 };
                tip.x = end;
                carried++;
            }

            continue;
        }

        let best: TextLine | null = null;

        for (const row of document.textLines)
        {
            const middle = (row.box.y0 + row.box.y1) / 2;
            const gap = row.box.x0 - end;

            if (row.role === "unassigned" && row.frame === undefined && row.glyphCount >= 3 && Math.abs(middle - tip.y) <= 0.6 * glyph && gap >= -glyph && gap <= 1.5 * glyph && (best === null || row.box.x0 < best.box.x0))
            {
                best = row;
            }
        }

        if (best !== null)
        {
            tip.textLine = best.id;
            tip.x = end;
            best.role = "tip";
            carried++;
        }
    }

    if (carried === 0)
    {
        return [];
    }

    return [{ severity: "info", code: "tips-carried-through-bars", message: `${carried} tip(s) were carried through a colored bar, too pale to be ink, to the name at its end`, subject: null }];
}

/**
 * Darkest a stub's ink is not: at or above this luminance a pixel is ground.
 */
const stubDarkest = 128;

/**
 * Brightest channel a pixel of a node's black disc may have.
 */
const discDarkest = 100;

/**
 * Least spread between a pixel's channels for it to be a mark by its color alone.
 */
const stubColored = 100;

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

/**
 * Gives a tip to a name that stands under or over a named tip's name with a disc midway
 * between the two rows, before them: the disc on the node the two tips share, whose arms
 * are too thin and pale to follow (Fonseca 2024, pairs of tips on a numbered black disc
 * with arms one pixel thick). The disc stands for the node.
 *
 * Run after the other steps that find a tip for a name left over: a name next to a disc
 * that belongs to the row on its other side is theirs to place (Cau 2018, fig. 3).
 *
 * @param document - Extraction document, after labels were assigned; changed in place.
 * @param image - The figure in the document's frame.
 * @returns A note when tips were made.
 */
export function recoverDiscTips(document: ExtractionDocument, image: RgbaImage): Array<QcIssue>
{
    const { width, height, data } = image;
    const glyph = document.glyphHeight;
    let made = 0;

    // Only on lines thin against the type: a line as thick as a letter is tall is a blot
    // of that size wherever it ends (Yu 2018, fig. 4).
    if (3 * document.profile.lineThickness > glyph)
    {
        return [];
    }

    // Black ink: a disc on a node is drawn in black, and the end of a bar in a dark color
    // is not one (Zanno 2009, fig. 2, a navy bar with a legend's two rows beside it).
    function isInk(x: number, y: number): boolean
    {
        const offset = 4 * (y * width + x);

        return x >= 0 && y >= 0 && x < width && y < height && Math.max(data[offset], data[offset + 1], data[offset + 2]) < discDarkest;
    }

    // Whether a round blot of ink the size of a letter is centered on a point: six
    // tenths of the square inside it dark, a number in white being printed on some, and
    // each side of the square around it, three quarters of a glyph out, a third dark at the
    // most. The end of a dark bar has the bar on one side (Zanno 2009, fig. 2), and so
    // has a line as thick as the type (Yu 2018, fig. 4).
    function isDisc(x: number, y: number): boolean
    {
        const inner = Math.max(2, Math.round(0.3 * glyph));
        const outer = Math.round(0.75 * glyph) + 1;
        let dark = 0;
        let above = 0;
        let below = 0;
        let before = 0;
        let after = 0;

        for (let dy = -inner; dy <= inner; dy++)
        {
            for (let dx = -inner; dx <= inner; dx++)
            {
                dark += isInk(x + dx, y + dy) ? 1 : 0;
            }
        }

        for (let step = -outer; step <= outer; step++)
        {
            above += isInk(x + step, y - outer) ? 1 : 0;
            below += isInk(x + step, y + outer) ? 1 : 0;
            before += isInk(x - outer, y + step) ? 1 : 0;
            after += isInk(x + outer, y + step) ? 1 : 0;
        }

        return dark >= 0.6 * (2 * inner + 1) * (2 * inner + 1) && 3 * Math.max(above, below, before, after) <= 2 * outer + 1;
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

            // The next row, and a name that begins where the tip's does, or two glyphs
            // after it: a row may have taken in the arm that leads to it.
            if (apart < 1.2 * glyph || apart > 2.5 * glyph || Math.abs(row.box.x0 - own.box.x0) > 2 * glyph || row.box.x0 > tip.x + 4 * glyph)
            {
                continue;
            }

            // A row's middle lies a pixel or two off its branch's height, so the disc is
            // looked for that far up and down.
            const center = Math.round((other + middle) / 2);

            // From a glyph before the tip: a branch that crosses the disc ends at its far side.
            for (let x = Math.round(tip.x - glyph); x <= tip.x + 2 * glyph && x < Math.max(row.box.x0, own.box.x0) - glyph / 2 && column < 0; x++)
            {
                if (isDisc(x, center) || isDisc(x, center - 2) || isDisc(x, center + 2))
                {
                    column = x;
                    sister = tip;
                    sisterMiddle = other;
                }
            }
        }

        let parent: TreeNode | null = null;

        for (const node of document.nodes)
        {
            parent = sister !== null && node.id === sister.parent ? node : parent;
        }

        if (sister === null || parent === null)
        {
            continue;
        }

        const tip: Tip = { id: createId(document, "t"), x: row.box.x0 - 2, y: middle, parent: null, textLine: row.id, label: null, match: null, source: "traced", age: null };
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

    return made === 0 ? [] : [{ severity: "info", code: "disc-tips-recovered", message: `${made} tip(s) added for a name under or over a named tip's, with the disc of their node between the two`, subject: null }];
}

/**
 * Gives a tip to the middle name of three on a node, level with the stem that comes to the
 * node: its stub is the stem carried on past the node's line, a few pixels of it, and no
 * branch is seen to leave there (Fonseca 2024, the second of three species on one node).
 *
 * The name's row has no tip and stands at the height the node's stem arrives at, between
 * the rows of two tips of the node, one over and one under it, and begins where they do.
 * Ink as dark as the stem runs on past the node's line for three pixels or more.
 *
 * @param document - Extraction document, after labels were assigned; changed in place.
 * @param image - The figure in the document's frame.
 * @returns A note when tips were made.
 */
export function recoverMiddleTips(document: ExtractionDocument, image: RgbaImage): Array<QcIssue>
{
    const { width, height, data } = image;
    const glyph = document.glyphHeight;
    const thickness = Math.max(1, Math.round(document.profile.lineThickness));
    let made = 0;

    function measureLuminance(x: number, y: number): number
    {
        const offset = 4 * (y * width + x);

        return x >= 0 && y >= 0 && x < width && y < height ? 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2] : 255;
    }

    // The row of a tip of a node that begins where a row does, or null. A row that took in
    // the disc on the node and the stub after it begins at the node's line or before it
    // and runs well past where the tip's row begins (Sen 2025, the middle of three).
    function findRowOfChild(node: TreeNode, tip: Tip, row: TextLine): TextLine | null
    {
        if (tip.parent !== node.id)
        {
            return null;
        }

        for (const line of document.textLines)
        {
            const together = Math.abs(line.box.x0 - row.box.x0) <= glyph / 2;
            const through = row.box.x0 <= node.x + glyph && row.box.x0 < line.box.x0 && row.box.x1 >= line.box.x0 + 4 * glyph;

            if (line.id === tip.textLine && (together || through))
            {
                return line;
            }
        }

        return null;
    }

    for (const row of document.textLines)
    {
        if (row.role !== "unassigned" || row.glyphCount < 4 || row.frame !== undefined)
        {
            continue;
        }

        const middle = (row.box.y0 + row.box.y1) / 2;

        for (const node of document.nodes)
        {
            const level = node.attachY === null ? -1 : Math.round(node.attachY);
            const lead = row.box.x0 - node.x;

            if (row.role !== "unassigned" || level < 0 || Math.abs(level - middle) > glyph / 3 || lead < -glyph || lead > 2.5 * glyph)
            {
                continue;
            }

            // A tip of the node on each side, a row or two off, and none at this height.
            let upper: Tip | null = null;
            let lower: Tip | null = null;
            let taken = false;
            let names = row.box.x0;

            for (const tip of document.tips)
            {
                const own = findRowOfChild(node, tip, row);
                const offset = own === null ? 0 : (own.box.y0 + own.box.y1) / 2 - middle;

                names = own === null ? names : Math.max(names, own.box.x0);

                taken = taken || (tip.parent === node.id && Math.abs(tip.y - level) <= glyph / 2);
                upper = own !== null && offset < -0.8 * glyph && offset >= -2.5 * glyph ? tip : upper;
                lower = own !== null && offset > 0.8 * glyph && offset <= 2.5 * glyph ? tip : lower;
            }

            for (const child of document.nodes)
            {
                taken = taken || (child.parent === node.id && child.attachY !== null && Math.abs(child.attachY - level) <= glyph / 2);
            }

            if (upper === null || lower === null || taken)
            {
                continue;
            }

            // The stem before the node's line, and the same ink after it.
            const stem = measureLuminance(Math.round(node.x) - thickness - 2, level);
            let end = Math.round(node.x) + thickness + 1;

            while (stem < 200 && end < names && Math.min(measureLuminance(end, level), measureLuminance(end, level - 1), measureLuminance(end, level + 1)) <= stem + 40)
            {
                end++;
            }

            if (end - (Math.round(node.x) + thickness + 1) < 3)
            {
                continue;
            }

            const tip: Tip = { id: createId(document, "t"), x: end, y: level, parent: node.id, textLine: row.id, label: null, match: null, source: "traced", age: null };

            // The row begins after the stub, as its neighbors' do.
            row.box.x0 = Math.max(row.box.x0, Math.min(end + 1, row.box.x1 - 1));
            node.children.splice(node.children.indexOf(lower.id), 0, tip.id);
            document.tips.push(tip);
            row.role = "tip";
            made++;
        }
    }

    return made === 0 ? [] : [{ severity: "info", code: "middle-tips-recovered", message: `${made} tip(s) added for the middle name of three on a node, level with the node's stem`, subject: null }];
}

/**
 * Joins a named tip that hangs on nothing to the named tip of the next row, where pieces of
 * one upright stand between the two: the node of a pair whose line is pale and came out
 * broken, with the one tip left at its foot and the other handed to the node behind
 * (Fonseca 2024, the last pair of a ladder, on lines one pixel thick).
 *
 * The two rows are neighbors and begin together. Uprights in one column, right of the
 * joined tip's end and no more than two glyphs before the names, cover six tenths of the
 * height between the two rows' middles.
 *
 * @param document - Extraction document, after labels were assigned; changed in place.
 * @returns A note when tips were joined.
 */
export function joinLooseSisterTips(document: ExtractionDocument): Array<QcIssue>
{
    const glyph = document.glyphHeight;
    let made = 0;

    // The row of a tip, or null.
    function findRow(tip: Tip): TextLine | null
    {
        for (const line of document.textLines)
        {
            if (line.id === tip.textLine)
            {
                return line;
            }
        }

        return null;
    }

    for (const loose of document.tips)
    {
        const row = findRow(loose);

        if (loose.parent !== null || row === null || row.frame !== undefined)
        {
            continue;
        }

        const middle = (row.box.y0 + row.box.y1) / 2;
        const column = Math.round(loose.x);

        for (const sister of document.tips)
        {
            const own = findRow(sister);
            const other = own === null ? 0 : (own.box.y0 + own.box.y1) / 2;
            const apart = Math.abs(other - middle);

            if (loose.parent !== null || own === null || sister.parent === null || apart < 0.8 * glyph || apart > 2.5 * glyph || Math.abs(own.box.x0 - row.box.x0) > glyph / 2 || sister.x > column || row.box.x0 - column > 2 * glyph)
            {
                continue;
            }

            let covered = 0;

            for (const vertical of document.verticals)
            {
                const { box } = vertical;

                if (box.x0 <= column + 2 && box.x1 >= column - 2)
                {
                    covered += Math.max(0, Math.min(box.y1, Math.max(other, middle)) - Math.max(box.y0, Math.min(other, middle)));
                }
            }

            let parent: TreeNode | null = null;

            for (const node of document.nodes)
            {
                parent = node.id === sister.parent ? node : parent;
            }

            if (covered < 0.6 * apart || parent === null)
            {
                continue;
            }

            const node: TreeNode = {
                id: createId(document, "n"),
                x: column,
                y0: Math.min(other, middle),
                y1: Math.max(other, middle),
                attachY: (other + middle) / 2,
                parent: parent.id,
                children: other < middle ? [sister.id, loose.id] : [loose.id, sister.id],
                textLine: null,
                label: null,
                source: "traced",
                age: null,
            };

            parent.children[parent.children.indexOf(sister.id)] = node.id;
            sister.parent = node.id;
            loose.parent = node.id;
            document.nodes.push(node);
            made++;
        }
    }

    return made === 0 ? [] : [{ severity: "info", code: "loose-sister-tips-joined", message: `${made} named tip(s) that hung on nothing were joined to the tip of the next row, on the broken line of their node`, subject: null }];
}

/**
 * Makes one tip of the two that the upper and the lower line of a framed range box end
 * in. A range drawn as a box with a fill and a symbol inside it is no hollow bar to the
 * segment pass, and its two long lines are traced as two branches from the box's near
 * wall or from the node's line it hangs on: one tip takes the name and the other has none
 * (Hendrickx 2024, five tips each read as two).
 *
 * Two tips end within half a glyph of one column, 0.4 to 1.5 glyphs apart, and dark ink
 * runs from one's end to the other's: the box's far wall. Sister tips end at their names
 * with nothing between their ends. One of the two was read as a name of four glyphs or
 * more and the other as nothing, or as a scrap under four glyphs: the step runs once the
 * labels are read, since a sister tip with no row yet may be given its name later
 * (Sanchez-Fenollosa 2025). The named one is kept; a node left with one child collapses.
 *
 * @param document - Extraction document with its labels read; changed in place.
 * @param image - The figure in the document's frame.
 * @returns A note when tips were joined.
 */
export function joinFrameEdgeTips(document: ExtractionDocument, image: RgbaImage): Array<QcIssue>
{
    const { width, height, data } = image;
    const glyph = document.glyphHeight;
    const thickness = Math.max(1, Math.round(document.profile.lineThickness));
    let joined = 0;

    function isDark(x: number, y: number): boolean
    {
        const offset = 4 * (y * width + x);

        return x >= 0 && y >= 0 && x < width && y < height && 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2] < discDarkest;
    }

    // Whether a wall stands between two heights at a column or a few pixels off it.
    function hasWall(x: number, top: number, bottom: number): boolean
    {
        for (let column = x - thickness - 2; column <= x + thickness + 2; column++)
        {
            let whole = true;

            for (let y = top; whole && y <= bottom; y++)
            {
                whole = isDark(column, y) || isDark(column + 1, y);
            }

            if (whole)
            {
                return true;
            }
        }

        return false;
    }

    // How many glyphs the row of a tip holds.
    function countGlyphs(tip: Tip): number
    {
        for (const row of document.textLines)
        {
            if (row.id === tip.textLine)
            {
                return row.glyphCount;
            }
        }

        return 0;
    }

    // Where the row of a tip begins; the image's width with no row.
    function findRowStart(tip: Tip): number
    {
        for (const row of document.textLines)
        {
            if (row.id === tip.textLine)
            {
                return row.box.x0;
            }
        }

        return width;
    }

    // Whether two tips are children of one node, next to each other.
    function areNeighbors(first: Tip, second: Tip): boolean
    {
        for (const node of document.nodes)
        {
            const at = node.id === first.parent ? node.children.indexOf(first.id) : -1;

            if (at >= 0 && (node.children[at + 1] === second.id || node.children[at - 1] === second.id))
            {
                return true;
            }
        }

        return false;
    }

    const dropped = new Set<Tip>();

    for (const kept of document.tips)
    {
        // The tip that was read: a name of four glyphs or more.
        if (kept.label === null || kept.label === "" || countGlyphs(kept) < 4)
        {
            continue;
        }

        for (const other of document.tips)
        {
            const apart = Math.abs(kept.y - other.y);
            // A line of the kept tip's own name is no name of its own: a name of two
            // lines beside a box, one line at each of the box's lines, where the second
            // is nearest in the list to the name the first was accepted as (Hendrickx
            // 2024).
            const repeated = kept.match?.accepted === true && other.match !== null && other.match !== undefined && other.match.name === kept.match.name;
            const named = other.match?.accepted === true || (other.label !== null && other.label !== "" && countGlyphs(other) >= 4 && !repeated);

            // One line may have been cut a little short of the wall by the name's row. Or
            // the name's row took in the box, and its tip was made at a line inside the
            // box, the side of the symbol there: the two are then neighbors on that line,
            // and the unnamed one ends at the wall, inside the row.
            const inside = areNeighbors(kept, other) && other.x > kept.x && findRowStart(kept) <= other.x && other.x - kept.x <= 6 * glyph;

            if (other === kept || named || dropped.has(other) || (Math.abs(kept.x - other.x) > glyph / 2 && !inside) || apart < 0.4 * glyph || apart > 1.5 * glyph)
            {
                continue;
            }

            if (!hasWall(Math.round(Math.max(kept.x, other.x)), Math.round(Math.min(kept.y, other.y)), Math.round(Math.max(kept.y, other.y))))
            {
                continue;
            }

            kept.x = Math.max(kept.x, other.x);
            kept.y = areNeighbors(kept, other) ? (kept.y + other.y) / 2 : kept.y;
            dropped.add(other);
        }
    }

    for (const tip of dropped)
    {
        deleteTip(document, tip.id);
        joined++;
    }

    return joined === 0 ? [] : [{ severity: "info", code: "frame-edge-tips-joined", message: `${joined} pair(s) of tips at the two lines of a framed range box were made one tip`, subject: null }];
}

/**
 * Gives a tip to a name at the rounded end of a node's line: the line stops, turns through
 * a quarter circle and runs a glyph or so to the name, and the turn and the stub, the size
 * of a letter, are taken for lettering with the name (Zhou 2026, the first and the last
 * tip of two nodes).
 *
 * The name's row has no tip and begins within a glyph of a node's line. Its middle lies
 * past the line's end, by no more than six tenths of a glyph, and no tip of the node ends
 * that far out already. Ink runs on from the line's end, column by column, to a stub at
 * the row's middle half a glyph long or more.
 *
 * @param document - Extraction document, after labels were assigned; changed in place.
 * @param image - The figure in the document's frame.
 * @returns A note when tips were made.
 */
export function recoverRoundedEndTips(document: ExtractionDocument, image: RgbaImage): Array<QcIssue>
{
    const { width, height, data } = image;
    const glyph = document.glyphHeight;
    const reach = Math.round(0.6 * glyph);
    const thickness = Math.max(1, Math.round(document.profile.lineThickness));
    let made = 0;

    function isInk(x: number, y: number): boolean
    {
        const offset = 4 * (y * width + x);

        return x >= 0 && y >= 0 && x < width && y < height && 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2] < stubDarkest;
    }

    // Whether a column holds ink between two heights.
    function isInkedBetween(x: number, from: number, to: number): boolean
    {
        for (let y = Math.min(from, to) - 2; y <= Math.max(from, to) + 2; y++)
        {
            if (isInk(x, y))
            {
                return true;
            }
        }

        return false;
    }

    // Where the level run of ink that begins at a column ends.
    function findRunEnd(column: number, y: number): number
    {
        let end = column;

        while (end < width && (isInk(end, y) || isInk(end, y - 1) || isInk(end, y + 1)))
        {
            end++;
        }

        return end;
    }

    for (const row of document.textLines)
    {
        if (row.role !== "unassigned" || row.glyphCount < 4 || row.frame !== undefined)
        {
            continue;
        }

        const middle = Math.round((row.box.y0 + row.box.y1) / 2);

        for (const node of document.nodes)
        {
            const above = node.y0 - middle;
            const below = middle - node.y1;
            const past = Math.max(above, below);
            const end = above > below ? Math.round(node.y0) : Math.round(node.y1);
            const column = Math.round(node.x);

            if (row.role !== "unassigned" || node.parent === null || Math.abs(row.box.x0 - node.x) > glyph || past < 2 || past > reach || node.children.length < 2)
            {
                continue;
            }

            // The stub, at the height of the row's middle or up to a third of a glyph
            // nearer the line: the middle lies low where letters go below the line.
            let stubStart = -1;
            let stubEnd = -1;
            let level = middle;

            for (let shift = 0; shift <= glyph / 3 && stubStart < 0; shift++)
            {
                const y = above > below ? middle + shift : middle - shift;

                for (let x = column; x <= column + reach + 2 && stubStart < 0; x++)
                {
                    const runEnd = isInk(x, y) ? findRunEnd(x, y) : x;

                    if (runEnd - x >= 0.5 * glyph)
                    {
                        stubStart = x;
                        stubEnd = runEnd;
                        level = y;
                    }
                }
            }

            let joined = stubStart >= 0 && stubEnd - stubStart <= 3 * glyph;

            // From the line's far edge: the turn leaves the line's middle a few rows early.
            for (let x = column + thickness; joined && x < stubStart; x++)
            {
                joined = isInkedBetween(x, end, level);
            }

            // Nothing of the node ends out here already.
            for (const tip of document.tips)
            {
                joined = joined && !(node.children.includes(tip.id) && Math.abs(tip.y - level) <= glyph / 2);
            }

            if (!joined)
            {
                continue;
            }

            const tip: Tip = { id: createId(document, "t"), x: stubEnd, y: level, parent: node.id, textLine: row.id, label: null, match: null, source: "traced", age: null };

            if (above > below)
            {
                node.children.unshift(tip.id);
                node.y0 = level;
            }
            else
            {
                node.children.push(tip.id);
                node.y1 = level;
            }

            document.tips.push(tip);
            row.role = "tip";
            made++;
        }
    }

    return made === 0 ? [] : [{ severity: "info", code: "rounded-end-tips-recovered", message: `${made} tip(s) added for a name at the rounded end of a node's line`, subject: null }];
}

/**
 * Cuts a row of text back past a solid block at its start: the bar of a tip's range set
 * hard against its name, dark as ink and as tall as a letter, which the text pass took for
 * the name's first glyph. The row then begins before the branch's end, the tip at the bar's
 * far side stands inside it, and the name goes to no tip (Gonzalez Riga 2018, two names on
 * dark bars).
 *
 * A block is a stretch at the row's start where ink fills seven tenths of the row's height
 * at every column, eight tenths of a glyph long or more. No letter is that: the stem of a
 * bold capital is a fifth as long. Three glyphs of row must be left after it.
 *
 * @param document - Extraction document, before labels are assigned; changed in place.
 * @param textInk - Text ink, the bars with it.
 * @returns A note when rows were cut.
 */
export function cutRowsPastBlocks(document: ExtractionDocument, textInk: Mask): Array<QcIssue>
{
    const glyph = document.glyphHeight;
    let cut = 0;

    for (const row of document.textLines)
    {
        const { box } = row;
        const tall = box.y1 - box.y0;

        if (row.frame !== undefined || tall < 0.6 * glyph || box.x1 - box.x0 < 4 * glyph)
        {
            continue;
        }

        let end = box.x0;
        let started = -1;

        for (let x = box.x0; x < box.x1; x++)
        {
            let inked = 0;

            for (let y = box.y0; y < box.y1; y++)
            {
                inked += textInk.data[y * textInk.width + x];
            }

            if (10 * inked >= 7 * tall)
            {
                started = started < 0 ? x : started;
                end = x + 1;
            }
            else if (started >= 0 || x - box.x0 > 0.5 * glyph)
            {
                break;
            }
        }

        if (started < 0 || end - started < 0.8 * glyph || box.x1 - end < 3 * glyph)
        {
            continue;
        }

        row.box = { x0: end + 1, y0: box.y0, x1: box.x1, y1: box.y1 };
        cut++;
    }

    return cut === 0 ? [] : [{ severity: "info", code: "rows-cut-past-bars", message: `${cut} row(s) of text that began with the solid bar of a range were cut back to their letters`, subject: null }];
}

/**
 * Gives a tip with no name the part of a tall row it stands in. A clade's name in capitals
 * may be set level with the gap between two tips, an arrow before it, and is found as one
 * row with the name of the tip over it: two lines deep, and no tip's row (Cau 2018, a
 * genus, a bracket's arrow and its family's name, with an age under the genus).
 *
 * A tip with no row stands in the first four glyphs of an unassigned row 1.8 glyphs tall
 * or more. On the tip's own level, six tenths of a glyph over and under it, lettering
 * begins within two glyphs and a half after the tip and runs to a gap a glyph wide or to
 * an upright that crosses the level, a glyph and a half tall. Three glyphs of it or more
 * are made a row of the tip's own, where they are lettering with spaces in it and four
 * glyphs or more of the row lie beyond; the tall row is left as it was.
 *
 * @param document - Extraction document, before labels are read; changed in place.
 * @param textInk - Text ink, the lines with it.
 * @returns A note when rows were made.
 */
export function partTallRowsAtTips(document: ExtractionDocument, textInk: Mask): Array<QcIssue>
{
    const glyph = document.glyphHeight;
    const made = new Array<TextLine>();
    let highest = 0;

    for (const row of document.textLines)
    {
        highest = Math.max(highest, Number(row.id.slice(1)) || 0);
    }

    // Whether a column holds ink between two heights.
    function hasInk(x: number, y0: number, y1: number): boolean
    {
        for (let y = y0; y < y1; y++)
        {
            if (textInk.data[y * textInk.width + x] === 1)
            {
                return true;
            }
        }

        return false;
    }

    // The first upright after a column that crosses a level, or the image's width.
    function findUprightAfter(x: number, level: number): number
    {
        let first = textInk.width;

        for (const vertical of document.verticals)
        {
            const { box } = vertical;

            if (box.x0 > x && box.x0 < first && box.y0 <= level && box.y1 >= level && box.y1 - box.y0 >= 1.5 * glyph)
            {
                first = box.x0;
            }
        }

        return first;
    }

    for (const tip of document.tips)
    {
        if (tip.textLine !== null || tip.parent === null)
        {
            continue;
        }

        for (const row of document.textLines)
        {
            const { box } = row;

            if (row.role !== "unassigned" || row.frame !== undefined || row.glyphCount < 12 || box.y1 - box.y0 < 1.8 * glyph || tip.x < box.x0 || tip.x > box.x0 + 4 * glyph || tip.y < box.y0 || tip.y > box.y1)
            {
                continue;
            }

            const top = Math.max(box.y0, Math.round(tip.y - 0.6 * glyph));
            const bottom = Math.min(box.y1, Math.round(tip.y + 0.6 * glyph));
            const stop = Math.min(box.x1, findUprightAfter(Math.round(tip.x), Math.round(tip.y)) - 1);
            let start = Math.round(tip.x) + 2;

            while (start < stop && start <= tip.x + 2.5 * glyph && !hasInk(start, top, bottom))
            {
                start++;
            }

            let end = start;
            let blank = 0;
            let letters = 0;

            for (let x = start; x < stop && blank < glyph; x++)
            {
                letters += blank > 0 && hasInk(x, top, bottom) ? 1 : 0;
                blank = hasInk(x, top, bottom) ? 0 : blank + 1;
                end = blank === 0 ? x + 1 : end;
            }

            // Lettering, with the spaces between its letters, and more of the row after
            // it: the bar of a range is one piece, and a name alone in its row needs no
            // parting (Hendrickx 2024, the lines of range boxes given rows of their own).
            if (start > tip.x + 2.5 * glyph || end - start < 3 * glyph || letters < 4 || box.x1 - end < 4 * glyph)
            {
                continue;
            }

            highest++;

            const own: TextLine = { id: `l${highest}`, box: { x0: start, y0: top, x1: end, y1: bottom }, glyphCount: Math.max(4, Math.round((end - start) / (0.6 * glyph))), role: "tip", ocr: null };

            made.push(own);
            tip.textLine = own.id;

            break;
        }
    }

    document.textLines.push(...made);

    return made.length === 0 ? [] : [{ severity: "info", code: "tall-rows-parted", message: `${made.length} tip(s) with no name were given the part of a tall row on their own level`, subject: null }];
}

/**
 * Cuts a row of text back to where its own tip stands. On a ladder of short nodes with
 * large type, a support value, the node's line, the branch of a tip and the tip's name
 * stand on one level a few pixels apart and are found as one row: the tip then stands
 * inside the row that names it, and is paired with nothing (Sen 2025).
 *
 * A tip with no name stands inside a row, its node's line inside the row as well, with
 * nothing but the branch between the two, ink far lower than a letter, and letters
 * beginning within two glyphs and a half after the tip: a branch is cut a glyph short of
 * its name where it was found. The row is cut to begin after the tip. Three glyphs of
 * row must be left.
 *
 * @param document - Extraction document, before labels are assigned; changed in place.
 * @param textInk - Text ink, the lines with it.
 * @returns A note when rows were cut.
 */
export function cutRowsAtOwnBranches(document: ExtractionDocument, textInk: Mask): Array<QcIssue>
{
    const glyph = document.glyphHeight;
    const nodes = new Map<string, TreeNode>();
    let cut = 0;

    for (const node of document.nodes)
    {
        nodes.set(node.id, node);
    }

    // How tall the ink of a column stands within a row.
    function measureInk(x: number, y0: number, y1: number): number
    {
        let inked = 0;

        for (let y = y0; y < y1; y++)
        {
            inked += textInk.data[y * textInk.width + x];
        }

        return inked;
    }

    // How tall the stroke through one level stands at a column, within a row.
    function measureStroke(x: number, level: number, y0: number, y1: number): number
    {
        let top = level;
        let bottom = level;

        if (level < y0 || level >= y1 || textInk.data[level * textInk.width + x] === 0)
        {
            return 0;
        }

        while (top - 1 >= y0 && textInk.data[(top - 1) * textInk.width + x] === 1)
        {
            top--;
        }

        while (bottom + 1 < y1 && textInk.data[(bottom + 1) * textInk.width + x] === 1)
        {
            bottom++;
        }

        return bottom - top + 1;
    }

    // Whether a tip's node holds another tip within two glyphs of it: the two arms of a
    // pair's bracket.
    function hasSisterTip(tip: Tip, parent: TreeNode): boolean
    {
        for (const other of document.tips)
        {
            if (other !== tip && parent.children.includes(other.id) && Math.abs(other.y - tip.y) <= 2 * glyph)
            {
                return true;
            }
        }

        return false;
    }

    for (const row of document.textLines)
    {
        const { box } = row;

        if (row.frame !== undefined || row.role !== "unassigned")
        {
            continue;
        }

        for (const tip of document.tips)
        {
            const parent = tip.parent === null ? undefined : nodes.get(tip.parent);
            let end = Math.round(tip.x);

            if (tip.textLine !== null || parent === undefined || tip.y < box.y0 || tip.y > box.y1 || parent.x <= box.x0)
            {
                continue;
            }

            // A tip set on the node's line itself, for a name glued to it, has its branch
            // still in the row: the low ink that runs on from the line (Wang 2024,
            // a tip on a branch of 19 pixels, in a row that began at the support
            // value before the node).
            const glued = end <= parent.x + 0.3 * glyph;

            if (glued)
            {
                end = Math.round(parent.x) + 1;

                while (end < box.x1 && 10 * measureInk(end, box.y0, box.y1) >= 6 * (box.y1 - box.y0))
                {
                    end++;
                }

                let inked = end < box.x1 ? measureInk(end, box.y0, box.y1) : 0;

                while (end < box.x1 && inked > 0 && 10 * inked < 4 * (box.y1 - box.y0))
                {
                    end++;
                    inked = end < box.x1 ? measureInk(end, box.y0, box.y1) : 0;
                }
            }

            if (end <= parent.x + 0.3 * glyph || box.x1 - end < 3 * glyph)
            {
                continue;
            }

            // The branch alone between the node's line and the tip: ink under four tenths
            // of the row's height at nine columns in ten. A letter is taller, and the first
            // of the name may lean over the branch's end.
            // From past the node's own line, which a disc may make broad: the columns that
            // are ink for most of the row's height just after it are the line's.
            let from = Math.round(parent.x) + 1;

            while (from < end - 2 && 10 * measureInk(from, box.y0, box.y1) >= 6 * (box.y1 - box.y0))
            {
                from++;
            }

            let low = 0;

            for (let x = from; x < end - 2; x++)
            {
                const inked = measureInk(x, box.y0, box.y1);

                low += inked > 0 && 10 * inked < 4 * (box.y1 - box.y0) ? 1 : 0;
            }

            // Inside the bracket of a pair of tips the node's age is printed between the
            // arms, under this branch and in the row with it: the branch alone is then
            // the stroke through the tip's own level (Cau 2018, an age between the arms
            // of a pair, the upper tip dropped with no name).
            if (!glued && 10 * low < 9 * (end - 2 - from) && hasSisterTip(tip, parent))
            {
                low = 0;

                for (let x = from; x < end - 2; x++)
                {
                    const stroke = measureStroke(x, Math.round(tip.y), box.y0, box.y1);

                    low += stroke > 0 && 10 * stroke < 4 * (box.y1 - box.y0) ? 1 : 0;
                }
            }

            const thin = end - 2 - from >= 4 && 10 * low >= 9 * (end - 2 - from);

            // Letters soon after it: a column of ink a quarter of the row tall, which the
            // leaning stroke of an italic capital is and the rest of the branch is not.
            let lettered = false;

            for (let x = end + 1; !lettered && x <= end + 2.5 * glyph && x < box.x1; x++)
            {
                lettered = 4 * measureInk(x, box.y0, box.y1) >= box.y1 - box.y0;
            }

            if (thin && lettered)
            {
                tip.x = glued ? end : tip.x;
                row.box = { x0: end + 1, y0: box.y0, x1: box.x1, y1: box.y1 };
                cut++;

                break;
            }
        }
    }

    return cut === 0 ? [] : [{ severity: "info", code: "rows-cut-at-branches", message: `${cut} row(s) of text that took in their tip's node and branch were cut back to the name`, subject: null }];
}
