/**
 * The tree traced from its segments, or from the skeleton of its lines where the branches
 * are slanted.
 */

import type { Box, Mask } from "../types.ts";
import { traceSlantedTree } from "../slanted.ts";
import { findFatShapes } from "../markers.ts";
import { subtractMask } from "../raster.ts";
import { squareRoundedCorners } from "../segments/corners.ts";
import { drawRingNodes, dropRimSegments } from "../segments/rings.ts";
import { partAtCrossings } from "../segments/strays.ts";
import { traceRectangularTree } from "../tracer.ts";
import { keepShapesBeyond } from "../masks.ts";
import { wedgesForFarRows } from "./prepare-image.ts";
import type { PreparedMasks } from "../masks.ts";
import type { PreparedImage } from "./prepare-image.ts";
import type { FoundSegments } from "./find-segments.ts";
import type { Parameters } from "../parameters.ts";
import type { TraceResult } from "../tracer.ts";
import type { SlantedTrace } from "../slanted.ts";

/**
 * The trace of a tree, with what a second trace of a slanted tree needs.
 */
export type TreeTrace = {
    /**
     * The boxes of the rough rows of text.
     */
    roughBoxes: Array<Box>;

    /**
     * The markers at the tips of a slanted tree, or null.
     */
    tipMarkers: Mask | null;

    /**
     * The trace of a slanted tree, or null for a rectangular one.
     */
    slantedTrace: SlantedTrace | null;

    /**
     * The tree that was traced.
     */
    trace: TraceResult;
};

/**
 * Traces the tree.
 *
 * @param prepared - The image made ready.
 * @param masks - The masks of its ink.
 * @param segments - The segments of its lines.
 * @param parameters - The thresholds of the run.
 * @returns The trace.
 */
export function traceTree(prepared: PreparedImage, masks: PreparedMasks, segments: FoundSegments, parameters: Parameters): TreeTrace
{
    const { slantedFigure, unnumbered, squared, flattened } = prepared;
    const { textInk, lineInk, glyphHeight, roughLines } = masks;
    const { thickness, reach, labelRows, horizontals, verticals, frameIssues, connectors } = segments;

    // A branch end sits within about one line width of its vertical; anything looser lets a
    // tip's branch reach the wrong node.
    const tolerance = parameters.attachTolerance ?? Math.max(3, Math.round(thickness) + 2);
    const labelBoxes = new Array<Box>();

    for (const line of roughLines)
    {
        labelBoxes.push(line.box);
    }

    // A slanted figure is read from the skeleton of its line art instead of from segments; the
    // rough text rows tell its root stub, which ends in nothing, from leaders, which end at text.
    const roughBoxes = new Array<Box>();

    for (const line of roughLines)
    {
        roughBoxes.push(line.box);
    }

    // A stem run together with the bar of a tip beyond its node is two branches.
    if (!slantedFigure)
    {
        const corners = squareRoundedCorners(verticals, horizontals, textInk, Math.round((unnumbered.grounds > 0 ? 2 : 1.2) * glyphHeight), unnumbered.grounds > 0 ? Math.round(4 * glyphHeight) : undefined);

        if (corners > 0)
        {
            frameIssues.push({ severity: "info", code: "corners-squared", message: `${corners} rounded corner(s) between a node and its branch were squared`, subject: null });
        }

        // A node drawn as an open ring, with a branch leaving its top and one its bottom.
        const rings = drawRingNodes(verticals, horizontals, textInk, glyphHeight, thickness);

        if (rings > 0)
        {
            frameIssues.push({ severity: "info", code: "ring-nodes-read", message: `${rings} open ring(s) that a stem ends on, with a branch over and one under, were read as nodes`, subject: null });
        }

        // The top and the bottom of a large open circle, traced as short branches.
        const rims = dropRimSegments(horizontals, textInk, glyphHeight, thickness);

        if (rims > 0)
        {
            frameIssues.push({ severity: "info", code: "rim-segments-dropped", message: `${rims} short horizontal(s) on the rim of a large open circle were dropped`, subject: null });
        }

        partAtCrossings(horizontals, verticals, lineInk, tolerance);
    }

    // Filled triangles at the tips of a slanted figure read as glyphs and leave the line art;
    // the fat shapes of the text ink at the tip line are what the tips' stubs run into. A first
    // trace without them finds the tip line, so that bold text inside the tree does not pass
    // for a marker.
    const tipMarkers = slantedFigure ? keepShapesBeyond(findFatShapes(subtractMask(textInk, lineInk), Math.max(2, Math.round(thickness / 5))), traceSlantedTree(lineInk, thickness, glyphHeight, roughBoxes).result.tips, 2 * glyphHeight) : null;
    const slantedTrace = slantedFigure ? traceSlantedTree(lineInk, thickness, glyphHeight, roughBoxes, tipMarkers) : null;
    const trace = slantedTrace === null ? traceRectangularTree(horizontals, verticals, tolerance, reach, labelBoxes, 3 * glyphHeight, labelRows, 1.5 * glyphHeight, connectors, flattened.lines >= wedgesForFarRows, squared.ends) : slantedTrace.result;

    return { roughBoxes, tipMarkers, slantedTrace, trace };
}
