/**
 * Finds rows of text in a figure: removes known line art, takes connected components of what
 * remains as glyphs, and clusters glyphs into lines.
 */

import type { Box, Mask, TextLine } from "./types.ts";
import { compareNumbers, computeMedian, createMaskFromComponents, findConnectedComponents, subtractMask } from "./raster.ts";
import type { Component } from "./raster.ts";

/**
 * Tunable thresholds for text detection.
 */
export type TextLineOptions = {
    /**
     * Pixels known to be line art, which are removed before looking for glyphs.
     */
    lineArtMask: Mask;

    /**
     * Rows above this are ignored (scale bars and axes), in pixels.
     */
    minY: number;

    /**
     * Fat colored shapes: range bars and markers. A glyph lying on one is a block, not text,
     * however hollow it reads once the line art is taken out of it.
     */
    markerMask?: Mask;

    /**
     * Whether the labels are known to stand far apart, as the names of collapsed clades do,
     * each a wedge from the next. The spacing of the rows then says nothing of the letters'
     * height and sets no floor for it (Yu 2018, letters of 8 pixels taken for 26).
     */
    rowsFarApart?: boolean;

    /**
     * Whether the floor that the row spacing sets on the glyph height is to be dropped when
     * it loses the rows. For the reading of a figure that is not slanted; the steps that
     * judge a figure's orientation and the slant of its labels take each frame as it is.
     */
    keepRows?: boolean;
};

/**
 * Result of text detection.
 */
export type TextDetection = {
    /**
     * Text lines found.
     */
    lines: Array<TextLine>;

    /**
     * Upper-quartile glyph height in pixels.
     */
    glyphHeight: number;

    /**
     * Pixels belonging to accepted glyphs.
     */
    glyphMask: Mask;

    /**
     * Whether glyph components came out much shorter than the row spacing implies, the sign of a
     * thin font breaking into fragments at the ink threshold.
     */
    fragmented: boolean;
};

/**
 * A row of text while it is being assembled.
 */
type OpenLine = {
    /**
     * Glyphs clustered so far.
     */
    glyphs: Array<Component>;

    /**
     * Vertical centers of those glyphs.
     */
    centers: Array<number>;

    /**
     * Median of the centers.
     */
    center: number;

    /**
     * Left edge.
     */
    x0: number;

    /**
     * Top edge.
     */
    y0: number;

    /**
     * Right edge.
     */
    x1: number;

    /**
     * Bottom edge.
     */
    y1: number;

    /**
     * Where the row begins once it is run back over lettering that was no glyph; unset
     * where it was not.
     */
    backTo?: number;
};

/**
 * Orders components by left edge.
 *
 * @param left - First component.
 * @param right - Second component.
 * @returns Negative when the first is further left.
 */
function compareComponentLeftEdges(left: Component, right: Component): number
{
    return left.box.x0 - right.box.x0;
}

/**
 * Orders open lines by left edge.
 *
 * @param left - First line.
 * @param right - Second line.
 * @returns Negative when the first is further left.
 */
function compareLineLeftEdges(left: OpenLine, right: OpenLine): number
{
    return left.x0 - right.x0;
}

/**
 * The box of a row's text: its glyphs without any solid block among them. A range bar or a
 * wedge touching a label joins the row as a glyph, which keeps the row whole and its pixels
 * out of the line ink, but the box that places the label and clips branches must not reach
 * over the bar. A letter never fills its box; a bar does.
 *
 * @param line - Open row.
 * @param glyphHeight - Glyph height in pixels.
 * @param markerMask - Fat colored shapes, when known.
 * @returns The box of the non-solid glyphs, or of all glyphs when every one is solid.
 */
function measureTextBox(line: OpenLine, glyphHeight: number, markerMask: Mask | undefined): Box
{
    // The row keeps its own height: a fused tall glyph widens a row without stretching it, and
    // the box here only loses the columns of solid blocks.
    let x0 = Infinity;
    let x1 = -Infinity;
    let block: Box | null = null;
    const letters = new Array<Component>();

    for (const glyph of line.glyphs)
    {
        const width = glyph.box.x1 - glyph.box.x0;
        const height = glyph.box.y1 - glyph.box.y0;
        // A block that fills its box: a bar of any height, as long as it is wider than a letter.
        // An outlined range bar reads hollow once its edges are taken out as line art, but its
        // colored fill is a fat marker, and a glyph as wide as a bar lying mostly on one is one,
        // unless the marker goes on all around it: then it is a letter on a colored panel.
        const filled = glyph.area >= 0.85 * width * height && (height >= 0.8 * glyphHeight || width >= 1.5 * glyphHeight);
        // Not a piece taller than a row and mostly white: two letters of names set in bold
        // colored type, one over the other and run together, lie on the "marker" that
        // their own color makes, and are letters (Dalman 2025, the first letters of seven
        // names taken for bars and their rows begun after them).
        // And no broader than two letters: what is left of an outlined bar is as tall and
        // as white, and five letters long (Gonzalez Riga 2018, a name lost with it kept).
        const fused = height > 1.8 * glyphHeight && width <= 2.5 * glyphHeight && 2 * glyph.area < width * height;
        const solid = width >= 1.2 * glyphHeight && (filled || (!fused && markerMask !== undefined && liesOnMarker(markerMask, glyph, glyphHeight)));

        if (!solid)
        {
            letters.push(glyph);
        }
        else if (block === null || glyph.box.x1 > block.x1)
        {
            block = glyph.box;
        }
    }

    // A mark or two before the bar, an arrow or a support value beside the node the bar's
    // branch leaves, or the stub of the branch itself, got into the row across the bar. The
    // label is what follows the bar, and the box must begin there, or the tip is not carried
    // through the bar to it (Dieudonne 2020's Abrictosaurus). Up to four glyphs before the
    // bar, and at least three after.
    let before = 0;
    let after = 0;

    for (const glyph of letters)
    {
        before += block !== null && glyph.box.x1 <= block.x0 ? 1 : 0;
        after += block !== null && glyph.box.x0 >= block.x1 ? 1 : 0;
    }

    const afterOnly = block !== null && before > 0 && before <= 4 && after >= 3;

    for (const glyph of letters)
    {
        if (!afterOnly || glyph.box.x0 >= (block as Box).x1)
        {
            x0 = Math.min(x0, glyph.box.x0);
            x1 = Math.max(x1, glyph.box.x1);
        }
    }

    // Run back over lettering lost before it, where no block stands in the row.
    if (Number.isFinite(x0) && block === null && line.backTo !== undefined)
    {
        x0 = Math.min(x0, line.backTo);
    }

    return Number.isFinite(x0) ? { x0, y0: line.y0, x1, y1: line.y1 } : { x0: line.x0, y0: line.y0, x1: line.x1, y1: line.y1 };
}

/**
 * Whether a glyph lies on a fat colored shape of its own size: the shape covers most of the
 * glyph and little of a margin around it. A letter on a colored panel has the panel all
 * around it as well.
 *
 * @param markerMask - Fat colored shapes.
 * @param glyph - The glyph.
 * @param glyphHeight - Glyph height in pixels.
 * @returns True for a glyph that is itself a bar or a marker.
 */
function liesOnMarker(markerMask: Mask, glyph: Component, glyphHeight: number): boolean
{
    if (countMaskInBox(markerMask, glyph.box) < 0.5 * glyph.area)
    {
        return false;
    }

    const margin = Math.max(3, Math.round(glyphHeight / 3));
    const grown: Box = { x0: glyph.box.x0 - margin, y0: glyph.box.y0 - margin, x1: glyph.box.x1 + margin, y1: glyph.box.y1 + margin };
    const ringArea = (grown.x1 - grown.x0) * (grown.y1 - grown.y0) - (glyph.box.x1 - glyph.box.x0) * (glyph.box.y1 - glyph.box.y0);
    const ringInk = countMaskInBox(markerMask, grown) - countMaskInBox(markerMask, glyph.box);

    return ringInk <= 0.3 * ringArea;
}

/**
 * Counts the set pixels of a mask within a box.
 *
 * @param mask - Mask.
 * @param box - Box.
 * @returns Set pixels.
 */
function countMaskInBox(mask: Mask, box: Box): number
{
    let count = 0;

    for (let y = Math.max(0, box.y0); y < Math.min(mask.height, box.y1); y++)
    {
        for (let x = Math.max(0, box.x0); x < Math.min(mask.width, box.x1); x++)
        {
            count += mask.data[y * mask.width + x];
        }
    }

    return count;
}

/**
 * Starts a new line from one glyph.
 *
 * @param glyph - First glyph.
 * @returns The line.
 */
function openLine(glyph: Component): OpenLine
{
    const center = (glyph.box.y0 + glyph.box.y1) / 2;

    return {
        glyphs: [glyph],
        centers: [center],
        center,
        x0: glyph.box.x0,
        y0: glyph.box.y0,
        x1: glyph.box.x1,
        y1: glyph.box.y1,
    };
}

/**
 * Adds a glyph to a line, updating its extent and center.
 *
 * @param line - Line to extend.
 * @param glyph - Glyph to add.
 */
function addGlyph(line: OpenLine, glyph: Component): void
{
    const center = (glyph.box.y0 + glyph.box.y1) / 2;
    line.glyphs.push(glyph);
    line.centers.push(center);
    line.center = computeMedian(line.centers, center);
    line.x0 = Math.min(line.x0, glyph.box.x0);
    line.x1 = Math.max(line.x1, glyph.box.x1);
    line.y0 = Math.min(line.y0, glyph.box.y0);
    line.y1 = Math.max(line.y1, glyph.box.y1);
}

/**
 * Counts the glyphs in the rows that would be kept as text lines: rows of three glyphs or
 * more, half a glyph height tall.
 *
 * @param lines - Rows from a clustering pass.
 * @param glyphHeight - The glyph height they were clustered with.
 * @returns The number of glyphs in such rows.
 */
function countRows(lines: Array<OpenLine>, glyphHeight: number): number
{
    let rows = 0;

    for (const line of lines)
    {
        rows += line.glyphs.length >= 3 && line.y1 - line.y0 >= 0.5 * glyphHeight ? line.glyphs.length : 0;
    }

    return rows;
}

/**
 * Estimates the vertical spacing of text rows from the gaps between row centers. Tip labels sit
 * on evenly spaced rows in almost every tree figure, and fragments of one row share a center,
 * so the median gap is the spacing even when rows are broken into pieces.
 *
 * @param lines - Rows from a first clustering pass.
 * @param glyphHeight - Provisional glyph height, for telling fragments of one row apart.
 * @returns The spacing in pixels, or null when there are too few rows.
 */
function estimateRowPitch(lines: Array<OpenLine>, glyphHeight: number): number | null
{
    const centers = new Array<number>();

    for (const line of lines)
    {
        if (line.glyphs.length >= 3)
        {
            centers.push(line.center);
        }
    }

    centers.sort(compareNumbers);

    // Fragments of one row (ascender pieces, x-height pieces) have centers a few pixels apart;
    // they are one row for this purpose, so centers closer than a fraction of a glyph merge.
    const rows = new Array<number>();

    for (const center of centers)
    {
        if (rows.length === 0 || center - rows[rows.length - 1] >= 0.6 * glyphHeight)
        {
            rows.push(center);
        }
    }

    const gaps = new Array<number>();

    for (let index = 1; index < rows.length; index++)
    {
        gaps.push(rows[index] - rows[index - 1]);
    }

    return gaps.length < 4 ? null : computeMedian(gaps, 0);
}

/**
 * Glyph components chosen for a glyph height.
 */
type GlyphSelection = {
    /**
     * The glyphs, in left-to-right order.
     */
    glyphs: Array<Component>;

    /**
     * Their 1-based component labels.
     */
    labels: Set<number>;

    /**
     * Thin uprights of about a letter's height: an ascender or a short connector. They join a
     * row that reaches them but never start one, and they are not glyphs for the mask.
     */
    uprights: Array<Component>;
};

/**
 * Keeps the plausible components that are glyph-sized for the given glyph height and are not
 * line-like.
 *
 * @param components - All components of the residue.
 * @param plausible - Which components passed the coarse size filter.
 * @param glyphHeight - Glyph height in pixels.
 * @returns The glyphs and their labels.
 */
function selectGlyphs(components: Array<Component>, plausible: Array<boolean>, glyphHeight: number): GlyphSelection
{
    const labels = new Set<number>();
    const glyphs = new Array<Component>();
    const uprights = new Array<Component>();

    for (let index = 0; index < components.length; index++)
    {
        if (!plausible[index])
        {
            continue;
        }

        const box = components[index].box;
        const glyphWidth = box.x1 - box.x0;
        const componentHeight = box.y1 - box.y0;
        const upright = componentHeight >= 1.5 * glyphHeight && glyphWidth <= 0.4 * glyphHeight;

        if (upright && componentHeight <= 2.5 * glyphHeight)
        {
            uprights.push(components[index]);
        }

        // A dash much longer than a hyphen and no thicker than a line is a branch stub, not a glyph.
        const lineLike = (glyphWidth >= 1.5 * glyphHeight && componentHeight <= 0.4 * glyphHeight)
            || upright
            || (glyphWidth >= 0.75 * glyphHeight && componentHeight <= 0.3 * glyphHeight && glyphWidth >= 3 * componentHeight);

        // Touching letters make one component per word, so a glyph may be a word wide.
        if (!lineLike && componentHeight <= 2.5 * glyphHeight && glyphWidth <= 20 * glyphHeight)
        {
            labels.add(index + 1);
            glyphs.push(components[index]);
        }
    }

    glyphs.sort(compareComponentLeftEdges);

    return { glyphs, labels, uprights };
}

/**
 * Tells whether a rule runs down between two pieces of a row: a column in the gap between
 * them that is ink for nine tenths of the image's height. At half, the backbone of a tall
 * tree was a rule, and a support value left of it was joined to the name right of it
 * (Poropat 2014, Zaher 2011 and Zhou 2026, a name each).
 *
 * @param lineArt - All the ink.
 * @param first - One piece of the row.
 * @param second - The other.
 * @returns True when such a rule stands in the gap.
 */
function isRuledBetween(lineArt: Mask, first: OpenLine, second: OpenLine): boolean
{
    const from = Math.min(first.x1, second.x1);
    const to = Math.max(first.x0, second.x0);
    for (let x = Math.max(0, from); x < Math.min(lineArt.width, to); x++)
    {
        // Counted down the whole column, not followed: a thin rule is gray in places,
        // and broken where it passes a pie.
        let run = 0;

        for (let y = 0; y < lineArt.height; y++)
        {
            run += lineArt.data[y * lineArt.width + x];
        }

        if (10 * run < 9 * lineArt.height)
        {
            continue;
        }

        // And a letter touches it on each side: the rule runs through a word. Two names
        // either side of a rule, with white between each and the rule, are two (Zaher
        // 2011, a name lost with two columns of names joined across a rule).
        let onLeft = false;
        let onRight = false;

        for (let y = Math.max(first.y0, second.y0); y < Math.min(first.y1, second.y1); y++)
        {
            onLeft = onLeft || (x >= 4 && (lineArt.data[y * lineArt.width + x - 3] === 1 || lineArt.data[y * lineArt.width + x - 4] === 1));
            onRight = onRight || (x + 4 < lineArt.width && (lineArt.data[y * lineArt.width + x + 3] === 1 || lineArt.data[y * lineArt.width + x + 4] === 1));
        }

        if (onLeft && onRight)
        {
            return true;
        }
    }

    return false;
}

/**
 * Finds the lettering lost to the rows: pieces of ink too tall for a glyph, up to six
 * glyphs, and under three quarters ink. Letters of rows set close run together into such pieces, one
 * over the other. A bar is as large and solid; the tree itself is far larger. Tried on all
 * the ink, a row ran back over the end of its own branch and two pieces joined across a
 * stub, and 170 names were lost over 40 figures.
 *
 * @param ink - All the ink.
 * @param components - Its connected pieces.
 * @param labels - Component label of every pixel.
 * @param glyphHeight - Glyph height in pixels.
 * @returns A mask of those pieces.
 */
function findLostLettering(ink: Mask, components: Array<Component>, labels: Int32Array, glyphHeight: number): Mask
{
    const lost: Mask = { width: ink.width, height: ink.height, data: new Uint8Array(ink.width * ink.height) };

    for (let index = 0; index < components.length; index++)
    {
        const { box, area } = components[index];
        const wide = box.x1 - box.x0;
        const tall = box.y1 - box.y0;

        if (tall <= 1.8 * glyphHeight || tall > 6 * glyphHeight || wide > 12 * glyphHeight || 4 * area >= 3 * wide * tall)
        {
            continue;
        }

        for (let y = box.y0; y < box.y1; y++)
        {
            for (let x = box.x0; x < box.x1; x++)
            {
                lost.data[y * ink.width + x] = labels[y * ink.width + x] === index + 1 ? 1 : 0;
            }
        }
    }

    return lost;
}

/**
 * Runs a row back over the lettering before it that was no glyph. In rows set close the
 * first letters of a name run into the name above or below, a piece of ink too large for a
 * letter, and the row begins some letters in: too far from the end of its branch to be its
 * name (Dalman 2025, "frons coahuilensis" 109 pixels from the tip of Velafrons).
 *
 * The row runs back while columns of ink half its height tall keep coming, a letter's
 * breadth apart at the most. A branch is a line's breadth tall and ends the run; a bar
 * before a name is tall for longer than any letter is broad, and the row is then left
 * where it was.
 *
 * @param line - The row, changed in place.
 * @param ink - The ink of lettering lost to the rows.
 * @param glyphHeight - Glyph height in pixels.
 */
function extendOverLettering(line: OpenLine, ink: Mask, glyphHeight: number): void
{
    const top = Math.max(0, line.y0);
    const bottom = Math.min(ink.height, line.y1);
    const band = bottom - top;
    let start = line.x0;
    let gap = 0;
    let solid = 0;

    if (band < 0.6 * glyphHeight || line.glyphs.length < 3)
    {
        return;
    }

    for (let x = line.x0 - 1; x >= Math.max(0, line.x0 - 10 * glyphHeight); x--)
    {
        let inked = 0;

        for (let y = top; y < bottom; y++)
        {
            inked += ink.data[y * ink.width + x];
        }

        solid = 10 * inked >= 9 * band ? solid + 1 : 0;

        if (solid > 1.2 * glyphHeight)
        {
            return;
        }

        if (2 * inked >= band)
        {
            start = x;
            gap = 0;
        }
        else if (++gap > 0.8 * glyphHeight)
        {
            break;
        }
    }

    if (start < line.x0)
    {
        line.backTo = start;
        line.x0 = start;
    }
}

/**
 * Tells whether the gap between two pieces of a row holds lettering: in most of its columns
 * the ink stands half the row's height or more. A branch between a value and a name is ink
 * all the way too, and a line's breadth tall.
 *
 * @param ink - The ink of lettering lost to the rows.
 * @param first - One piece of the row.
 * @param second - The other.
 * @returns True when the gap is lettered.
 */
function isLetteredBetween(ink: Mask, first: OpenLine, second: OpenLine): boolean
{
    const from = Math.min(first.x1, second.x1);
    const to = Math.max(first.x0, second.x0);
    const top = Math.max(0, Math.min(first.y0, second.y0));
    const bottom = Math.min(ink.height, Math.max(first.y1, second.y1));
    let tall = 0;

    for (let x = Math.max(0, from); x < Math.min(ink.width, to); x++)
    {
        let inked = 0;

        for (let y = top; y < bottom; y++)
        {
            inked += ink.data[y * ink.width + x];
        }

        tall += 2 * inked >= bottom - top ? 1 : 0;
    }

    return to > from && 2 * tall >= to - from;
}

/**
 * Clusters glyphs into rows of text.
 *
 * @param glyphs - Glyphs sorted left to right.
 * @param uprights - Thin uprights that may extend a row but never start one.
 * @param glyphHeight - Glyph height in pixels, which scales every tolerance.
 * @param lineArt - All the ink, for the rules that run through a row; null to skip.
 * @param lost - Ink of pieces too tall for a glyph and mostly white, letters run together
 *   over several rows, for the rows they were lost from; null to skip.
 * @returns Open lines, merged where a tall fused component bridges two pieces of a row.
 */
function clusterIntoLines(glyphs: Array<Component>, uprights: Array<Component>, glyphHeight: number, lineArt: Mask | null = null, lost: Mask | null = null): Array<OpenLine>
{
    const lines = new Array<OpenLine>();
    const tallGlyphs = new Array<Component>();

    // A descender touching an ascender in the row below fuses two letters into one tall
    // component. Such components are clustered last, into every row they overlap, so neither
    // row is left with a hole wide enough to split a word.
    for (const glyph of glyphs)
    {
        if (glyph.box.y1 - glyph.box.y0 > 1.8 * glyphHeight)
        {
            tallGlyphs.push(glyph);
            continue;
        }

        const center = (glyph.box.y0 + glyph.box.y1) / 2;
        let best: OpenLine | null = null;
        let bestGap = Infinity;

        for (const line of lines)
        {
            const gap = glyph.box.x0 - line.x1;

            // A row that begins with a quotation mark has two small glyphs high on the
            // line before its first letter, and their centers are the row's: the lowercase
            // letter after the capital then lies too far under it and began a row of its
            // own (Averianov 2018, a name in quotation marks cut after its first letter).
            // While a row has four glyphs or fewer, a glyph that stands within the height
            // of a full letter already in it belongs to it too.
            // Only where the row's center does stand high: over the middle of the row's
            // own height by a fifth of a letter. A digit beside a name, or a row of type so
            // large that its letters differ by more than the allowance, has its center in
            // the middle, and joining glyphs to those rows by their height cost Sen 2025
            // nine names.
            const high = (line.y0 + line.y1) / 2 - line.center >= 0.2 * glyphHeight;
            const begun = high && line.glyphs.length <= 4 && line.y1 - line.y0 >= 0.8 * glyphHeight && line.y1 - line.y0 <= 1.5 * glyphHeight;
            const within = begun && glyph.box.y0 >= line.y0 - 2 && glyph.box.y1 <= line.y1 + 2;

            if ((Math.abs(center - line.center) < 0.5 * glyphHeight || within) && gap < 1.6 * glyphHeight && gap > -8 && gap < bestGap)
            {
                best = line;
                bestGap = gap;
            }
        }

        if (best === null)
        {
            lines.push(openLine(glyph));
        }
        else
        {
            addGlyph(best, glyph);
        }
    }

    for (const glyph of tallGlyphs)
    {
        for (const line of lines)
        {
            const overlap = Math.min(glyph.box.y1, line.y1) - Math.max(glyph.box.y0, line.y0);
            const gap = Math.max(glyph.box.x0 - line.x1, line.x0 - glyph.box.x1);

            if (overlap >= 0.5 * (line.y1 - line.y0) && gap < 1.6 * glyphHeight)
            {
                line.glyphs.push(glyph);
                line.x0 = Math.min(line.x0, glyph.box.x0);
                line.x1 = Math.max(line.x1, glyph.box.x1);
            }
        }
    }

    // An ascender in a tall-lettered font looks like a short connector and is kept out of the
    // glyphs. One with text on both sides is a letter in a word, so the row takes it in rather
    // than being cut there; a connector has text on its right at most.
    for (const upright of uprights)
    {
        let left: OpenLine | null = null;
        let right: OpenLine | null = null;

        for (const line of lines)
        {
            const overlap = Math.min(upright.box.y1, line.y1) - Math.max(upright.box.y0, line.y0);

            if (overlap < 0.5 * (line.y1 - line.y0))
            {
                continue;
            }

            if (line.x1 <= upright.box.x1 && upright.box.x0 - line.x1 < 1.6 * glyphHeight)
            {
                left = line;
            }
            else if (line.x0 >= upright.box.x0 && line.x0 - upright.box.x1 < 1.6 * glyphHeight)
            {
                right = line;
            }
        }

        if (left !== null && right !== null)
        {
            left.glyphs.push(upright);
            left.x0 = Math.min(left.x0, upright.box.x0);
            left.x1 = Math.max(left.x1, upright.box.x1);
        }
    }

    // Rows that a tall component now bridges are joined, and so are pieces of one row whose
    // centers only agree once a piece seeded by a dot or a serif has taken in real letters.
    // Joining shifts centers, so the pass repeats until nothing joins.
    lines.sort(compareLineLeftEdges);
    let joined = true;

    while (joined)
    {
        joined = false;

        for (let index = 0; index < lines.length; index++)
        {
            for (let other = index + 1; other < lines.length; other++)
            {
                const first = lines[index];
                const second = lines[other];
                const gap = Math.max(second.x0 - first.x1, first.x0 - second.x1);

                // A rule ruled down the figure through a name takes the letter it runs
                // through with it, and leaves a gap a letter wider than a word's (Poole
                // 2022 fig. 9, Orodromeus read as "Or" with "dromeus" left over, 44
                // pixels apart where 43 join).
                const ruled = lineArt !== null && gap >= 1.6 * glyphHeight && gap < 2.6 * glyphHeight && Math.abs(first.center - second.center) < 0.5 * glyphHeight && isRuledBetween(lineArt, first, second);

                // Or the gap is lettering that was no glyph: in rows set close, a letter runs
                // into the one under it and the two are one piece of ink three rows tall,
                // which belongs to no row (Dalman 2025, "Cor" and "osaurus intermedius"
                // with the letters between them lost so, and nine names with no tip).
                // The pieces are on one line by their heights, three fifths of the lower piece
                // within the taller: a piece of three letters has its center where those
                // letters happen to stand.
                const shared = Math.min(first.y1, second.y1) - Math.max(first.y0, second.y0);
                const level = 5 * shared >= 3 * Math.min(first.y1 - first.y0, second.y1 - second.y0);
                const lettered = lost !== null && gap >= 1.6 * glyphHeight && gap < 4 * glyphHeight && level && isLetteredBetween(lost, first, second);

                if ((Math.abs(first.center - second.center) < 0.5 * glyphHeight && (gap < 1.6 * glyphHeight || ruled)) || lettered)
                {
                    first.glyphs.push(...second.glyphs);
                    first.centers.push(...second.centers);
                    first.center = computeMedian(first.centers, first.center);
                    first.x0 = Math.min(first.x0, second.x0);
                    first.x1 = Math.max(first.x1, second.x1);
                    first.y0 = Math.min(first.y0, second.y0);
                    first.y1 = Math.max(first.y1, second.y1);
                    lines.splice(other, 1);
                    other = index;
                    joined = true;
                }
            }
        }
    }

    if (lost !== null)
    {
        for (const line of lines)
        {
            extendOverLettering(line, lost, glyphHeight);
        }
    }

    return splitLeadingValues(lines, glyphHeight);
}

/**
 * Whether a glyph is a filled dot about as large as a letter: round in outline and nearly
 * all ink, which no letter is.
 *
 * @param glyph - The glyph.
 * @param glyphHeight - Glyph height in pixels.
 * @returns True for a dot.
 */
function isDisc(glyph: Component, glyphHeight: number): boolean
{
    const width = glyph.box.x1 - glyph.box.x0;
    const height = glyph.box.y1 - glyph.box.y0;
    const round = width <= 1.25 * height && height <= 1.25 * width;
    const sized = height >= 0.5 * glyphHeight && height <= 1.6 * glyphHeight;

    return round && sized && glyph.area >= 0.7 * width * height;
}

/**
 * Splits a support value off the start of the label it stands before. A value printed beside
 * a node whose tip branch is short comes within a letter's height of the tip's label, and the
 * two cluster into one row; the branch between them then lies inside a text row and is cut
 * away, tip and all (Fonseca 2024's "79 Plateosaurus trossingensis"). The value is told by
 * its size and its place: one to three glyphs at the start, each the size of a small digit
 * beside the letters that follow, clear of the row's middle where the branch runs, and set
 * off from them by a gap wider than any within the label. A dash, a dot or a range bar before a label is none of these.
 *
 * @param lines - Rows of text.
 * @param glyphHeight - Glyph height in pixels.
 * @returns The rows, with such values in rows of their own.
 */
function splitLeadingValues(lines: Array<OpenLine>, glyphHeight: number): Array<OpenLine>
{
    const result = new Array<OpenLine>();

    for (const line of lines)
    {
        const glyphs = [...line.glyphs].sort(compareComponentLeftEdges);
        let cut = -1;

        // The widest gap among the first three, where the row would be cut.
        let widest = 0;
        let reach = glyphs.length === 0 ? 0 : glyphs[0].box.x1;

        for (let index = 1; index < glyphs.length && index <= 3 && glyphs.length >= 8; index++)
        {
            const gap = glyphs[index].box.x0 - reach;

            if (gap > widest)
            {
                widest = gap;
                cut = index;
            }

            reach = Math.max(reach, glyphs[index].box.x1);
        }

        // A filled dot before the label marks the end of the tip's branch and is no letter:
        // it goes whatever the gap, so that the branch may reach it (Mateus and others 2011).
        if (glyphs.length >= 5 && isDisc(glyphs[0], glyphHeight) && glyphs[1].box.x0 > glyphs[0].box.x1)
        {
            const mark = openLine(glyphs[0]);
            const rest = openLine(glyphs[1]);

            for (let index = 2; index < glyphs.length; index++)
            {
                addGlyph(rest, glyphs[index]);
            }

            result.push(mark, rest);
            continue;
        }

        if (cut < 0 || widest < 0.6 * glyphHeight)
        {
            result.push(line);
            continue;
        }

        // Every other gap of the row must be clearly narrower, and the letters taller.
        let nextWidest = 0;
        let tallestValue = 0;
        let shortestValue = Infinity;
        let digitShaped = true;
        let beside = true;
        const heights = new Array<number>();
        reach = glyphs[cut].box.x1;

        for (let index = 0; index < glyphs.length; index++)
        {
            const height = glyphs[index].box.y1 - glyphs[index].box.y0;

            if (index < cut)
            {
                const width = glyphs[index].box.x1 - glyphs[index].box.x0;
                tallestValue = Math.max(tallestValue, height);
                shortestValue = Math.min(shortestValue, height);

                // A digit, or two that touch: not a dash, a range bar or a dot.
                digitShaped = digitShaped && width >= 0.3 * height && width <= 2 * height;

                // The value stands over or under the branch, not on it as the label does.
                beside = beside && (glyphs[index].box.y1 <= line.center + 1 || glyphs[index].box.y0 >= line.center - 1);
                continue;
            }

            heights.push(height);

            if (index > cut)
            {
                nextWidest = Math.max(nextWidest, glyphs[index].box.x0 - reach);
                reach = Math.max(reach, glyphs[index].box.x1);
            }
        }

        heights.sort(compareNumbers);
        const tallLetters = heights[Math.floor(0.75 * heights.length)];

        const small = tallestValue <= 0.7 * Math.min(tallLetters, glyphHeight) && shortestValue >= 0.4 * tallLetters;

        if (widest < 1.3 * nextWidest || !small || !digitShaped || !beside)
        {
            result.push(line);
            continue;
        }

        const value = openLine(glyphs[0]);
        const label = openLine(glyphs[cut]);

        for (let index = 1; index < glyphs.length; index++)
        {
            if (index !== cut)
            {
                addGlyph(index < cut ? value : label, glyphs[index]);
            }
        }

        result.push(value, label);
    }

    return result;
}

/**
 * Detects text lines in a dark-pixel mask.
 *
 * @param ink - Mask of dark pixels, including colored text.
 * @param options - Thresholds.
 * @returns Text lines, glyph statistics and helper masks.
 */
export function detectTextLines(ink: Mask, options: TextLineOptions): TextDetection
{
    const { width, height } = ink;
    const residue = subtractMask(ink, options.lineArtMask);
    const { components, labels } = findConnectedComponents(residue);
    const plausible = new Array<boolean>(components.length);
    const heights = new Array<number>();

    for (let index = 0; index < components.length; index++)
    {
        const box = components[index].box;
        const glyphWidth = box.x1 - box.x0;
        const componentHeight = box.y1 - box.y0;
        plausible[index] = components[index].area >= 6 && componentHeight >= 3 && componentHeight <= 60 && glyphWidth <= 400 && box.y0 >= options.minY;

        if (plausible[index])
        {
            heights.push(componentHeight);
        }
    }

    // Upper-quartile height: digits, capitals and ascenders set the scale, not dots and dashes.
    // Thin fonts break into fragments shorter than a letter, which drags that down, so the
    // spacing of the label rows, which fragmentation cannot change, sets a floor.
    heights.sort(compareNumbers);
    let glyphHeight = heights.length === 0 ? 12 : heights[Math.floor(heights.length * 0.7)];
    let selected = selectGlyphs(components, plausible, glyphHeight);
    let lines = clusterIntoLines(selected.glyphs, selected.uprights, glyphHeight, ink, findLostLettering(ink, components, labels, glyphHeight));
    // TODO: this floor has been the cause of three faults, each mended at the caller and not
    // here. Rows that simply stand far apart, one name to a tip, look like one row broken
    // in pieces; the letter height is raised to 0.45 of their spacing and the names are
    // then no rows. Callers that know their rows stand apart now say so with
    // `rowsFarApart`: prepareMasks, where the printed type height is a quarter of what
    // the pass found (Prieto-Marquez 2011, 22 pixels read as 105); detectSlantedLabels (Ji
    // 1998, 18 read as 50); and pairLevelNames gets by only because its rows are close.
    // Any other caller is still exposed. At a fourth case, look at the rule itself: the
    // floor could be refused wherever the rows it would mend are whole words by their
    // own measure, instead of being switched off from outside.
    const pitch = estimateRowPitch(lines, glyphHeight);
    const floor = pitch === null ? 0 : Math.round(0.45 * pitch);
    let fragmented = floor > glyphHeight + 1 && options.rowsFarApart !== true;

    if (fragmented)
    {
        // The floor mends rows broken into pieces: with it the same letters stand in rows,
        // fewer and whole. A tree whose rows simply stand far apart has a floor well over
        // its letters' height, and read with it loses its rows, the letters being under
        // half the height asked of a row (Paulina-Carabajal 2019: rows five letter heights
        // apart, 2 rows found of 17, and 1 name of 12). So the floor is kept only where
        // most of the letters are still in rows. Not on a slanted figure: its level frame
        // has pieces of slanted names for rows, and read without the floor two slanted
        // trees lost every name (Turner 2012 figs. 1 and 5).
        const before = countRows(lines, glyphHeight);
        const floored = selectGlyphs(components, plausible, floor);
        const flooredLines = clusterIntoLines(floored.glyphs, floored.uprights, floor, ink, findLostLettering(ink, components, labels, floor));

        if (options.keepRows !== true || 2 * countRows(flooredLines, floor) >= before)
        {
            glyphHeight = floor;
            selected = floored;
            lines = flooredLines;
        }
        else
        {
            fragmented = false;
        }
    }

    const textLines = new Array<TextLine>();

    for (const line of lines)
    {
        if (line.y1 - line.y0 >= 0.5 * glyphHeight)
        {
            textLines.push({
                id: `l${textLines.length + 1}`,
                box: measureTextBox(line, glyphHeight, options.markerMask),
                glyphCount: line.glyphs.length,
                role: "unassigned",
                ocr: null,
            });
        }
    }

    return {
        lines: textLines,
        glyphHeight,
        glyphMask: createMaskFromComponents(labels, selected.labels, width, height),
        fragmented,
    };
}
