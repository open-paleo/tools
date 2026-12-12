/**
 * Extracts straight horizontal and vertical segments from a line-art mask. Each direction is
 * taken as the connected components of the mask of long runs in that direction only.
 */

import type { Box, Mask, Point, Segment } from "../types.ts";
import { createDirectionalRunMask, findConnectedComponents, compareNumbers } from "../raster.ts";
import { measureJoinedHeights, measureColumnHeights, findLinePieces, fitToInkRows } from "./line-pieces.ts";
import { joinUnderLetters, clipToTextRows } from "./lettering.ts";
import { hasInkCorner, mergeCollinearBoxes } from "./merge.ts";
import { findColumnRun, findUprightsBesideBars, joinVerticalsAcrossText, isInsideAny, dropVerticalBreadth } from "./uprights.ts";

/**
 * The segments found in a mask.
 */
export type SegmentSet = {
    /**
     * Horizontal segments (branches).
     */
    horizontals: Array<Segment>;

    /**
     * Vertical segments (node connectors).
     */
    verticals: Array<Segment>;

    /**
     * Collinear pairs joined across a gap with ink in it.
     */
    bridgedGaps: number;
};

/**
 * Extracts horizontal and vertical segments from a line-art mask. Each direction is taken from
 * a mask of long runs in that direction only, so a thick horizontal cannot masquerade as a short
 * vertical and a vertical cannot be swallowed by the horizontal it crosses. Broken pieces of one
 * line on neighboring rows join through connectivity, and stretches where the ink is glyph-high
 * are cut away. Verticals must be at least twice as tall as they are wide.
 *
 * @param lineArt - Mask of line-art pixels (glyphs already removed).
 * @param minHorizontalRun - Shortest horizontal run that counts as a branch.
 * @param minVerticalRun - Shortest vertical run that counts as a connector.
 * @param maxGap - Largest gap bridged between collinear pieces of one horizontal.
 * @param maxVerticalGap - Largest gap bridged between collinear pieces of one vertical; kept
 * small because nodes at the same depth stack vertically.
 * @param ink - All dark pixels, used to cut text off branches by its height; null to skip.
 * @param window - How far above and below a run to look for ink when measuring height.
 * @param textRows - Boxes of text rows; horizontals are clipped out of them and verticals inside
 * them are dropped.
 * @param knownLines - Ink known for line by its color, which a text row does not clip.
 * @param shortVerticalRun - A shorter run to look for uprights with as well, where solid bars
 *   made the shortest upright longer than a node of two tips; 0 for none.
 * @param tipEnds - Points known to be the ends of tips' branches.
 * @returns The segments found.
 */
export function extractSegments(
    lineArt: Mask,
    minHorizontalRun: number,
    minVerticalRun: number,
    maxGap = 0,
    maxVerticalGap = maxGap,
    ink: Mask | null = null,
    window = 0,
    textRows: Array<Box> = [],
    gapInkShare = 0.4,
    letterRows: Array<Box> | null = null,
    reachRows: Array<Box> | null = null,
    knownLines: Mask | null = null,
    shortVerticalRun = 0,
    tipEnds: Array<Point> = [],
): SegmentSet
{
    const horizontalMask = dropVerticalBreadth(createDirectionalRunMask(lineArt, minHorizontalRun, true), lineArt, minHorizontalRun);
    const components = findConnectedComponents(horizontalMask).components;
    let pieces = new Array<Box>();
    // The run each piece was cut from.
    const runOf = new Map<Box, Box>();

    if (ink === null)
    {
        for (const component of components)
        {
            pieces.push(component.box);
        }
    }
    else
    {
        const heightsByComponent = new Array<Array<number>>();
        const allHeights = new Array<number>();

        for (const component of components)
        {
            const heights = measureColumnHeights(ink, component.box, window);
            heightsByComponent.push(heights);

            for (const height of heights)
            {
                if (height > 0)
                {
                    allHeights.push(height);
                }
            }
        }

        allHeights.sort(compareNumbers);
        const lineWidth = allHeights[Math.floor(allHeights.length / 2)] ?? 1;
        const limit = Math.max(2.5 * lineWidth + 1, lineWidth + 5);

        for (let index = 0; index < components.length; index++)
        {
            // The figure's line width is taken from all the ink around each run, as it always
            // was; where a run is cut for being too thick, only ink joined to it counts.
            const found = joinUnderLetters(findLinePieces(measureJoinedHeights(ink, components[index].box, window), components[index].box, limit, minHorizontalRun), components[index].box, lineArt, ink, Math.round(0.7 * window), limit);
            pieces.push(...found);

            for (const piece of found)
            {
                runOf.set(piece, components[index].box);
            }
        }
    }

    const verticalBoxes = new Array<Box>();

    // Where solid bars set the shortest upright, the node of two tips a row apart is shorter
    // than that and is looked for again with the shorter run, where it stands against a
    // bar's end.
    if (shortVerticalRun > 0 && shortVerticalRun < minVerticalRun)
    {
        const shortMask = createDirectionalRunMask(lineArt, shortVerticalRun, false);

        for (const component of findConnectedComponents(shortMask).components)
        {
            const whole = component.box;
            let found = findUprightsBesideBars(shortMask, whole, minVerticalRun);

            // Or it stands a pixel or two clear of the bars, with their ends just after it.
            if (found.length === 0 && whole.y1 - whole.y0 >= 2 * (whole.x1 - whole.x0))
            {
                let barred = 0;

                for (let x = whole.x1; x < Math.min(shortMask.width, whole.x1 + 4); x++)
                {
                    const run = findColumnRun(shortMask, { x0: x, y0: Math.max(0, whole.y0 - 2 * shortVerticalRun), x1: x + 1, y1: Math.min(shortMask.height, whole.y1 + 2 * shortVerticalRun) }, x);

                    // A run that begins and ends with the upright is the bar this upright is
                    // the end of, where bars are drawn in outline (Sanchez-Fenollosa 2026).
                    const own = Math.abs(run.y0 - whole.y0) <= 3 && Math.abs(run.y1 - whole.y1) <= 3;

                    barred += run.y0 >= 0 && run.y0 < whole.y1 && run.y1 > whole.y0 && !own ? 1 : 0;
                }

                found = barred >= 2 ? [whole] : [];
            }

            for (const upright of found)
            {
                if (upright.y1 - upright.y0 < minVerticalRun && upright.x1 - upright.x0 >= 3 && upright.x1 - upright.x0 <= shortVerticalRun && !isInsideAny(upright, letterRows ?? textRows))
                {
                    verticalBoxes.push(upright);
                }
            }
        }
    }

    for (const component of findConnectedComponents(createDirectionalRunMask(lineArt, minVerticalRun, false)).components)
    {
        const box = component.box;

        // A stroke inside a row of text is a letter's. Not one taller than the letters that
        // turns a corner into a branch at each end: the upright of a pair of tips, in a row
        // that ran from the value printed before it to the names after (Cau 2018, an age
        // set against the upright of two tips).
        const bracket = window > 0 && 4 * (box.y1 - box.y0) >= 5 * window && hasInkCorner(lineArt, box, false) && hasInkCorner(lineArt, box, true);

        if (box.y1 - box.y0 >= 2 * (box.x1 - box.x0) && (bracket || !isInsideAny(box, letterRows ?? textRows)))
        {
            verticalBoxes.push(box);
        }
    }

    const clipped = new Array<Box>();

    // A range bar clipped at its label can be short and thick, so a horizontal need only be at
    // least as long as it is thick; text has already been cut away.
    for (const piece of pieces)
    {
        for (const part of clipToTextRows(piece, textRows, minHorizontalRun, lineArt, reachRows, knownLines, verticalBoxes, reachRows === null ? 0 : window, ink))
        {
            if (part.x1 - part.x0 >= part.y1 - part.y0)
            {
                clipped.push(part);
                continue;
            }

            // A piece cut from a run that also holds something thick, a dot on the node the
            // branch runs to, has the height of the whole run and looks taller than it is
            // long (Sen 2025, 29 pixels of stem beside a dot of 31). Its own rows are the
            // ones its ink fills.
            // The thick part of the run is a dot or a small mark, no longer than three times
            // its height. Beside a range bar the piece is the stub of the bar's branch, which
            // is found in its own way (Perez-Pueyo 2019, Gonzalez Riga 2018).
            const run = runOf.get(piece);
            const beside = run !== undefined && (run.x1 - run.x0) - (part.x1 - part.x0) <= 3 * (run.y1 - run.y0);
            const fitted = beside ? fitToInkRows(lineArt, part) : null;
            let own: Box | null = null;

            // And the piece runs from a vertical: its other end stands on one. A stroke of
            // a drawing beside a blot has no line to come from (Gomez 2024).
            for (const vertical of verticalBoxes)
            {
                if (fitted !== null && vertical.y0 <= fitted.y0 && vertical.y1 >= fitted.y1 && ((vertical.x1 >= fitted.x0 - 2 && vertical.x0 <= fitted.x0 + 2) || (vertical.x0 <= fitted.x1 + 2 && vertical.x1 >= fitted.x1 - 2)))
                {
                    own = fitted;
                }
            }

            if (own !== null && own.x1 - own.x0 >= minHorizontalRun && own.x1 - own.x0 >= 2 * (own.y1 - own.y0))
            {
                clipped.push(own);
            }
        }
    }

    pieces = clipped;
    const horizontals = new Array<Segment>();
    const verticals = new Array<Segment>();

    // Two pieces on one level are joined across a gap that holds enough ink. In a figure
    // with thick colored branches a number printed between two branches is such ink, and
    // joined the stub of a tip to a branch a hundred pixels to its left, across the vertical
    // between them (Cau 2018); there a vertical that crosses the gap keeps the two apart.
    const mergedHorizontals = mergeCollinearBoxes(pieces, true, maxGap, ink, Math.round(window / 2), gapInkShare, null, knownLines === null ? null : verticalBoxes, knownLines, tipEnds);
    const mergedVerticals = mergeCollinearBoxes(verticalBoxes, false, maxVerticalGap, ink, Math.round(window / 2), gapInkShare, mergedHorizontals.boxes);
    mergedVerticals.bridged += joinVerticalsAcrossText(mergedVerticals.boxes, textRows, mergedHorizontals.boxes, ink);

    for (const box of mergedHorizontals.boxes)
    {
        horizontals.push({ id: `h${horizontals.length + 1}`, orientation: "horizontal", box });
    }

    for (const box of mergedVerticals.boxes)
    {
        verticals.push({ id: `v${verticals.length + 1}`, orientation: "vertical", box });
    }

    return { horizontals, verticals, bridgedGaps: mergedHorizontals.bridged + mergedVerticals.bridged };
}
