/**
 * Range bars too pale to be ink. A time tree draws each tip's range as a colored bar from
 * the end of its branch to its name; a bar near the ground's tone leaves the two apart.
 */

import type { ExtractionDocument, QcIssue, RgbaImage, TextLine, Tip, TreeNode } from "./types.ts";
import { createId } from "./edit.ts";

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

    function isInk(x: number, y: number): boolean
    {
        const offset = 4 * (y * width + x);

        return x >= 0 && y >= 0 && x < width && y < height && 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2] < stubDarkest;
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
    function findMarkEnd(upright: number, y: number): number
    {
        const widest = Math.floor(0.4 * glyph);
        let start = upright + thickness + 1;

        while (start <= upright + 1.5 * glyph && !isInkNear(start, y))
        {
            start++;
        }

        let end = start;
        let blank = 0;

        for (let x = start; x < width && blank <= widest; x++)
        {
            blank = isInkNear(x, y) ? 0 : blank + 1;
            end = blank === 0 ? x + 1 : end;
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

        for (let at = Math.min(y, Math.round(node.y0)); at <= Math.max(y, Math.round(node.y1)); at++)
        {
            if ((at < node.y0 - thickness || at > node.y1 + thickness) && !isInk(x, at) && !isInk(x - 1, at) && !isInk(x + 1, at))
            {
                return false;
            }
        }

        return true;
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

            const end = findMarkEnd(Math.round(node.x), middle);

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

                while (isInkNear(x, middle) && y > 0 && y < height - 1 && Math.abs(y - middle) <= 6 * glyph && isInk(x, y + way))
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
