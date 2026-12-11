/**
 * The rows of text beside the traced tree, level and slanted; a slanted tree whose names
 * had passed for line art is traced again without them.
 */

import type { Box, Mask, QcIssue, TextLine } from "../types.ts";
import { detectSlantedLabels } from "../slant.ts";
import { traceSlantedTree } from "../slanted.ts";
import type { SlantedLabels } from "../slant.ts";
import { measureInkShare } from "../markers.ts";
import { dilate, subtractMask, unionMask } from "../raster.ts";
import { detectTextLines } from "../text-lines.ts";
import { keepInkInBoxes, blankMaskAreas } from "../masks.ts";
import { wedgesForFarRows } from "./prepare-image.ts";
import type { PreparedMasks } from "../masks.ts";
import type { PreparedImage } from "./prepare-image.ts";
import type { FoundSegments } from "./find-segments.ts";
import type { TreeTrace } from "./trace-tree.ts";
import type { Parameters } from "../parameters.ts";
import type { TraceResult } from "../tracer.ts";
import type { SlantedTrace } from "../slanted.ts";
import type { TextDetection } from "../text-lines.ts";

/**
 * The rows of text of a figure, with the trace as it stands once they are found.
 */
export type TextRows = {
    /**
     * The trace of a slanted tree, or null for a rectangular one.
     */
    slantedTrace: SlantedTrace | null;

    /**
     * The tree that was traced.
     */
    trace: TraceResult;

    /**
     * The line art the trace used.
     */
    lineArtMask: Mask;

    /**
     * The text that was found.
     */
    text: TextDetection;

    /**
     * The slanted labels, or null when the labels are level.
     */
    slanted: SlantedLabels | null;

    /**
     * The rows of text of the document.
     */
    textLines: Array<TextLine>;

    /**
     * Notes on slanted labels.
     */
    slantIssues: Array<QcIssue>;
};

/**
 * Finds the stretches of line ink that continue a horizontal segment beyond either end without
 * leaving its rows: the tail of a range bar or a branch stub that was clipped at a label.
 *
 * @param lineInk - Line ink mask.
 * @param boxes - Segment boxes.
 * @param reach - How far past an end to look.
 * @returns Boxes covering the stubs.
 */
function findStubExtensions(lineInk: Mask, boxes: Array<Box>, reach: number): Array<Box>
{
    const stubs = new Array<Box>();
    const { width, height, data } = lineInk;

    function staysInside(x: number, box: Box): boolean
    {
        if (x < 0 || x >= width)
        {
            return false;
        }

        let inside = 0;

        for (let y = box.y0; y < box.y1; y++)
        {
            inside += data[y * width + x];
        }

        // A range bar is a little thicker than the branch it sits on; a letter is far taller.
        const above = box.y0 - 3 >= 0 ? data[(box.y0 - 3) * width + x] : 0;
        const below = box.y1 + 2 < height ? data[(box.y1 + 2) * width + x] : 0;

        return inside > 0 && above === 0 && below === 0;
    }

    for (const box of boxes)
    {
        if (box.x1 - box.x0 < box.y1 - box.y0)
        {
            continue;
        }

        let right = box.x1;

        while (right < box.x1 + reach && staysInside(right, box))
        {
            right++;
        }

        let left = box.x0 - 1;

        while (left > box.x0 - 1 - reach && staysInside(left, box))
        {
            left--;
        }

        if (right > box.x1 || left < box.x0 - 1)
        {
            stubs.push({ x0: left + 1, y0: box.y0, x1: right, y1: box.y1 });
        }
    }

    return stubs;
}

/**
 * Replaces the level rows that lie in the slanted labels' zone with the rows found in the
 * level frame, numbering the frame's rows on from the rest.
 *
 * @param lines - Rows found in the figure's frame.
 * @param slanted - Rows found in the level frame, with the zone they cover.
 * @returns The combined rows.
 */
function replaceZoneLines(lines: Array<TextLine>, slanted: SlantedLabels): Array<TextLine>
{
    const { zone } = slanted;
    const kept = new Array<TextLine>();
    let highest = 0;

    for (const line of lines)
    {
        const centerX = (line.box.x0 + line.box.x1) / 2;
        const centerY = (line.box.y0 + line.box.y1) / 2;
        highest = Math.max(highest, Number(line.id.slice(1)) || 0);

        if (!(centerX >= zone.x0 && centerX < zone.x1 && centerY >= zone.y0 && centerY < zone.y1))
        {
            kept.push(line);
        }
    }

    // Numbered on from the highest id the figure's rows had, dropped ones included, so that no
    // id is used twice.
    for (const line of slanted.lines)
    {
        highest++;
        line.id = `l${highest}`;
        kept.push(line);
    }

    return kept;
}

/**
 * Finds the rows of text.
 *
 * @param prepared - The image made ready.
 * @param masks - The masks of its ink.
 * @param segments - The segments of its lines.
 * @param traced - The trace of the tree.
 * @param parameters - The thresholds of the run.
 * @returns The rows and the trace.
 */
export function findTextRows(prepared: PreparedImage, masks: PreparedMasks, segments: FoundSegments, traced: TreeTrace, parameters: Parameters): TextRows
{
    const { slantedFigure, flattened } = prepared;
    const { textInk, lineInk, glyphMask, markers, paleMarkers, glyphHeight, rowsFarApart: farRows } = masks;
    const { thickness, smallDiscs, markChains, horizontals, verticals, hollowOutlines } = segments;
    const { roughBoxes, tipMarkers } = traced;
    let { slantedTrace, trace } = traced;

    // Line art is what the trace used; everything else is text or noise. Range bars and branch
    // stubs that run on past a used segment into a label are erased with it.
    const usedBoxes = new Array<Box>();

    for (const segment of horizontals)
    {
        if (trace.usedSegments.has(segment.id))
        {
            usedBoxes.push(segment.box);
        }
    }

    for (const segment of verticals)
    {
        if (trace.usedSegments.has(segment.id))
        {
            usedBoxes.push(segment.box);
        }
    }

    // The outline of a hollow bar read as one branch is line art over its whole box.
    const lineArtBoxes = [...usedBoxes, ...findStubExtensions(lineInk, usedBoxes, glyphHeight), ...hollowOutlines];
    let lineArtMask = slantedTrace === null
        ? dilate(keepInkInBoxes(lineArtBoxes, textInk, glyphMask, thickness), 1)
        : dilate(slantedTrace.skeleton, Math.max(1, Math.round(thickness / 2) + 1));
    let text = detectTextLines(smallDiscs.length + markChains.length === 0 ? textInk : blankMaskAreas(textInk, [...smallDiscs, ...markChains]), { lineArtMask, minY: parameters.textMinY, markerMask: unionMask(markers, paleMarkers), rowsFarApart: farRows || flattened.lines >= wedgesForFarRows, keepRows: !slantedFigure });

    // Labels set at a slant are found again in a level frame of their own; the level rows in
    // that zone, fragments of the same labels, give way to them.
    let slanted = parameters.slantedLabels ? detectSlantedLabels(textInk, lineArtMask, trace.tips, glyphHeight, (parameters.minLabelSlant * Math.PI) / 180) : null;

    // Where whole names of a slanted figure had passed for line art, the skeleton ran on
    // from each tip along its name and forked in it (Calvo 1995, twenty-four tips for
    // fifteen, the names of six no tip's). The tree is traced again without them.
    if (slantedTrace !== null && slanted !== null)
    {
        // How far the first trace ran along such names: a letter height to a tip at the
        // least. Where the names only touch the ends of their branches the trace is right
        // as it is, and traced again it lost two names of thirty-six (Yates 2005).
        let along = 0;

        for (let index = 0; index < slanted.lettering.data.length; index++)
        {
            along += slanted.lettering.data[index] & slantedTrace.skeleton.data[index];
        }

        if (along >= glyphHeight * trace.tips.length)
        {
            slantedTrace = traceSlantedTree(subtractMask(lineInk, slanted.lettering), thickness, glyphHeight, roughBoxes, tipMarkers);
            trace = slantedTrace.result;
            lineArtMask = dilate(slantedTrace.skeleton, Math.max(1, Math.round(thickness / 2) + 1));
            text = detectTextLines(smallDiscs.length + markChains.length === 0 ? textInk : blankMaskAreas(textInk, [...smallDiscs, ...markChains]), { lineArtMask, minY: parameters.textMinY, markerMask: unionMask(markers, paleMarkers), rowsFarApart: farRows || flattened.lines >= wedgesForFarRows, keepRows: !slantedFigure });
            slanted = detectSlantedLabels(textInk, lineArtMask, trace.tips, glyphHeight, (parameters.minLabelSlant * Math.PI) / 180) ?? slanted;
            trace.issues.push({ severity: "info", code: "slanted-retraced", message: "names set at a slant had passed for line art; the tree was traced again without them", subject: null });
        }
    }

    // A row that is one solid piece, long and flat, is a range bar that was too thick for a
    // line and not a word: as a row it would be its own tip's label, and the name set over
    // it would go unpaired (Carr 2010, Cf. Alectrosaurus). Letters run together into one
    // piece fill far less of their box.
    const wordLines = new Array<TextLine>();

    for (const line of text.lines)
    {
        const wide = line.box.x1 - line.box.x0;
        const tall = line.box.y1 - line.box.y0;

        if (line.glyphCount > 1 || wide < 4 * tall || measureInkShare(textInk, line.box) < 0.75)
        {
            wordLines.push(line);
        }
    }

    const textLines = slanted === null ? wordLines : replaceZoneLines(wordLines, slanted);
    const slantIssues = new Array<QcIssue>();

    if (slanted !== null)
    {
        const degrees = Math.round((slanted.measure.angle * 180) / Math.PI);
        slantIssues.push({ severity: "info", code: "labels-slanted", message: `tip labels run at ${degrees} degrees (${slanted.measure.pairs} letter pairs, ${Math.round(100 * slanted.measure.share)}% agreeing); ${slanted.lines.length} row(s) found in a level frame of the label zone`, subject: null });
    }

    return { slantedTrace, trace, lineArtMask, text, slanted, textLines, slantIssues };
}
