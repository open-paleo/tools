/**
 * Tips recovered at a node's disc or at the middle of its upright, and tips joined to
 * their sister or dropped at the edge of a frame.
 */

import type { ExtractionDocument, QcIssue, RgbaImage, TextLine, Tip, TreeNode } from "../types.ts";
import { createId, deleteTip } from "../edit.ts";
import { discDarkest } from "./tones.ts";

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
