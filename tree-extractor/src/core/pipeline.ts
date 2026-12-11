/**
 * The extraction pipeline: image in, extraction document out. Pure apart from the injected OCR
 * engine, so it runs in Node and in the browser alike.
 */

import type { Box, ExtractionDocument, RgbaImage, TreeNode } from "./types.ts";
import { createEmptyProfile } from "./profile.ts";
import type { OrientationFind } from "./orientation.ts";
import { extendTipsThroughMarkers, findFatShapes, keepSmallShapes } from "./markers.ts";
import { reduceRgba, enlargeRgba } from "./raster.ts";
import { rotateBox, scaleDocument } from "./geometry.ts";
import type { ExtractOptions } from "./parameters.ts";
import { defaultParameters } from "./parameters.ts";
import { prepareMasks, measureTypeHeight, clearShapesInSlantedRows } from "./masks.ts";
import type { TracedFigure } from "./stages/traced-figure.ts";
import { repairTrace } from "./stages/repair-trace.ts";
import { nameTips } from "./stages/name-tips.ts";
import { measureFigure } from "./stages/measure-figure.ts";
import { readNames } from "./stages/read-names.ts";
import { prepareImage, wedgesForFarRows } from "./stages/prepare-image.ts";
import { findSegments } from "./stages/find-segments.ts";
import { traceTree } from "./stages/trace-tree.ts";
import { findTextRows } from "./stages/find-text-rows.ts";

/**
 * Runs the full pipeline on one image.
 *
 * @param givenImage - Decoded RGBA image, as drawn.
 * @param options - OCR engine, name list, region and threshold overrides.
 * @returns The extraction document.
 */
export async function extractTree(givenImage: RgbaImage, options: Partial<ExtractOptions> = {}): Promise<ExtractionDocument>
{
    const parameters = { ...defaultParameters, ...options.parameters };
    const typeHeights = measureTypeHeight(givenImage, options.region ?? null, parameters);
    const typeHeight = typeHeights.median;

    // The steps that tell letters from lines take a letter for at most 60 pixels tall. A
    // figure enlarged past that is read at the size where its letters are of ordinary height,
    // and the reading put back in the figure's own coordinates (Vickaryous 2002, a small
    // cladogram at 1,900 pixels across with letters 70 to 125 tall).
    const read = options.region ?? { x0: 0, y0: 0, x1: givenImage.width, y1: givenImage.height };
    const shorter = Math.min(read.x1 - read.x0, read.y1 - read.y0);

    // A figure with a number at every mark on its branches has far more digits than
    // letters, and the median is a digit's height: there the tallest tenth of the pieces,
    // the capitals of its names, tell that its type is large (You 2009, a median of 45 and
    // names 63 tall).
    const large = typeHeight >= largeTypeHeight || typeHeights.tallest >= largeTypeHeight;

    // A figure embedded small is read at twice its size as well. With letters under ten
    // pixels tall the strokes of a word can run together into a bar as thick as a branch,
    // and the lines be no thicker than a letter's stroke (Pretto 2018, 20 of 44 names as it
    // stands and 39 enlarged; Dai 2022, 80 of 88 and 88). Most figures of small type read
    // well as they are, and some read worse enlarged (Dalla Vecchia 2006 names 16 of 19 and
    // then none), so the reading as it stands is kept when it placed nearly all its tips,
    // and the enlarged one must place a tenth more to replace it.
    if (typeHeight > 0 && typeHeight <= smallTypeHeight)
    {
        const plain = await extractTreeAtSize(givenImage, options);
        const placed = countPlacedTips(plain);

        // Nearly all of the names of the paper's list too, where it is given: a reading
        // that names all of its 87 tips has still not read a figure of 92 (Moore 2020).
        const wanted = Math.max(plain.tips.length, (options.names ?? []).length);

        if (placed >= 4 && placed >= nearlyAllPlaced * wanted)
        {
            return plain;
        }

        const document = await extractTreeAtSize(enlargeRgba(givenImage, smallTypeFactor), {
            ...options,
            region: options.region === undefined || options.region === null ? null : reduceBox(options.region, 1 / smallTypeFactor),
            exclude: options.exclude === undefined ? undefined : options.exclude.map(function enlargeArea(area: Box): Box
            {
                return reduceBox(area, 1 / smallTypeFactor);
            }),
        });

        // A reading that named nearly all of its own tips is good as far as it went, and the
        // enlarged one replaces it for a twentieth more; a poor one for a tenth.
        const sound = placed >= nearlyAllPlaced * plain.tips.length;

        if (countPlacedTips(document) < placed + Math.max(3, Math.round(placed / (sound ? 20 : 10))))
        {
            return plain;
        }

        scaleDocument(document, 1 / smallTypeFactor, givenImage.width, givenImage.height);
        document.qc.push({ severity: "info", code: "figure-enlarged", message: `the figure's letters are about ${typeHeight} px tall, so it was read at ${smallTypeFactor} times its size; pixel positions in these messages are at that size`, subject: null });

        return document;
    }

    if (!large && (typeHeight < largeTypeForFigure || typeHeight < largeTypeShare * shorter))
    {
        const plain = await extractTreeAtSize(givenImage, options);
        const given = options.parameters ?? {};

        // A figure that gives no tree at all may be drawn in hairlines too pale to count
        // as ink: an old print scanned, its lines a pixel or two of gray on cream (Gauthier
        // 1986, luminance 160 to 220). It is read again with the thresholds just under the
        // paper, and that reading kept when it finds a tree. Thresholds set by the caller
        // are left as they are.
        if (plain.tips.length > 0 || given.inkThreshold !== undefined || given.lineThreshold !== undefined || given.lineThresholdWeak !== undefined)
        {
            return plain;
        }

        const pale = await extractTreeAtSize(givenImage, { ...options, parameters: { ...given, inkThreshold: paleInkThreshold, lineThreshold: paleInkThreshold, lineThresholdWeak: paleInkThreshold + 10 } });

        // A tree, not scraps: three tips placed, and half of those it has. With ink taken
        // that light, the texture of a drawing gives loose ends by the dozen.
        const placed = countPlacedTips(pale);

        if (placed < 3 || 2 * placed < pale.tips.length)
        {
            return plain;
        }

        pale.qc.push({ severity: "info", code: "pale-ink-read", message: `no tree was found at the usual thresholds, so the figure was read again with ink taken up to luminance ${paleInkThreshold}`, subject: null });

        return pale;
    }

    const factor = typeHeight / ordinaryTypeHeight;
    const document = await extractTreeAtSize(reduceRgba(givenImage, factor), {
        ...options,
        region: options.region === undefined || options.region === null ? null : reduceBox(options.region, factor),
        exclude: options.exclude === undefined ? undefined : options.exclude.map(function reduceArea(area: Box): Box
        {
            return reduceBox(area, factor);
        }),
    });

    scaleDocument(document, factor, givenImage.width, givenImage.height);
    document.qc.push({ severity: "info", code: "figure-reduced", message: `the figure's letters are about ${typeHeight} px tall, so it was read at 1/${factor.toFixed(1)} of its size; pixel positions in these messages are at that size`, subject: null });

    return document;
}

/**
 * Luminance under which a pixel is ink when a figure is read again for pale lines.
 */
const paleInkThreshold = 230;

/**
 * Median letter height in pixels up to which a figure is read enlarged.
 */
const smallTypeHeight = 9;

/**
 * Share of its tips a reading must have placed for a figure of small type not to be read
 * enlarged as well.
 */
const nearlyAllPlaced = 0.92;

/**
 * How many times its size a figure with small type is read at.
 */
const smallTypeFactor = 2;

/**
 * Median letter height in pixels from which a figure is read reduced.
 */
const largeTypeHeight = 56;

/**
 * Median letter height in pixels from which a figure is read reduced when its letters are
 * also large for the figure: bold labels of that size on a small tree have strokes as long
 * and as thick as its branches (Brusatte 2008, letters 44 pixels tall in a figure 1,429 high;
 * Bonaparte 2006 has letters of 41 in a figure 2,508 high and reads well as it is).
 */
const largeTypeForFigure = 38;

/**
 * Share of the figure's shorter side that letters must reach to be large for the figure.
 */
const largeTypeShare = 0.02;

/**
 * Median letter height in pixels a reduced figure is brought to.
 */
const ordinaryTypeHeight = 28;

/**
 * Reduces a box by a factor.
 *
 * @param box - Box in the full image.
 * @param factor - Factor the image is reduced by.
 * @returns The box in the reduced image.
 */
function reduceBox(box: Box, factor: number): Box
{
    return { x0: Math.round(box.x0 / factor), y0: Math.round(box.y0 / factor), x1: Math.round(box.x1 / factor), y1: Math.round(box.y1 / factor) };
}

/**
 * Runs the full pipeline on one image at the size given.
 *
 * @param givenImage - Decoded RGBA image, as drawn.
 * @param options - OCR engine, name list, region and threshold overrides.
 * @returns The extraction document.
 */
async function extractTreeAtSize(givenImage: RgbaImage, options: Partial<ExtractOptions> = {}): Promise<ExtractionDocument>
{
    const first = await extractTreeOnce(givenImage, options);
    const find = first.orientationFind;
    const rotation = options.parameters?.rotation ?? defaultParameters.rotation;

    // An undecided figure is read as it stands. Where as many branch ends have their label
    // above or below as beside them, it may be a tree on its side with level notes scattered
    // over it (Funston 2026: 23 ends with a label to the right, 22 with one above), so it is
    // read turned as well, and the reading that names clearly more tips is kept.
    // A figure taken for root-left with much of its lettering on its side is doubtful in the
    // same way: a root-left tree's text is level, and here the level text is the notes, the
    // key and the axis (Penkalski 2018: 17 ends with a label to the right against 7 above,
    // and a third of the glyphs sideways).
    const glyphs = find === null ? 0 : find.uprightGlyphs + find.sidewaysGlyphs;
    const sideways = find !== null && first.document.profile.orientation === "root-left" && glyphs > 0 && find.sidewaysGlyphs >= sidewaysShare * glyphs;
    const undecided = first.document.profile.orientation === "unknown";

    if (rotation !== "auto" || find === null || find.slanted || !(undecided || sideways))
    {
        return first.document;
    }

    let best = first.document;
    let bestScore = countPlacedTips(best);

    // A reading that named half its tips stands the right way up: a turned one would have to
    // name a quarter more again to replace it, and each is a full reading with its own OCR
    // (Fonseca 2024, 161 tips named, was read twice more on its side).
    if (bestScore >= 4 && 2 * bestScore >= best.tips.length)
    {
        return best;
    }

    for (const turned of ["root-bottom", "root-top"] as const)
    {
        const ends = turned === "root-bottom" ? find.topEnds : find.bottomEnds;

        if (ends < 3 || (!sideways && 2 * ends < find.rightEnds))
        {
            continue;
        }

        const other = (await extractTreeOnce(givenImage, { ...options, parameters: { ...options.parameters, rotation: turned } })).document;
        const score = countPlacedTips(other);

        if (score >= bestScore + Math.max(3, Math.round(bestScore / 4)))
        {
            best = other;
            bestScore = score;
        }
    }

    return best;
}

/**
 * Share of a figure's glyphs set on their side from which a root-left reading is doubted.
 */
const sidewaysShare = 0.3;

/**
 * One reading of a figure, with what was found about how it stands.
 */
type Reading = {
    /**
     * The extraction.
     */
    document: ExtractionDocument;

    /**
     * The orientation finder's evidence, or null when it was not asked.
     */
    orientationFind: OrientationFind | null;
};

/**
 * Counts the tips of the main tree that a reading placed: those given an accepted name, or,
 * where no label was read at all, those with a label row.
 *
 * @param document - The extraction.
 * @returns The count.
 */
function countPlacedTips(document: ExtractionDocument): number
{
    const nodes = new Map<string, TreeNode>();

    for (const node of document.nodes)
    {
        nodes.set(node.id, node);
    }

    const inTree = new Set<string>();
    const pending = document.root === null ? [] : [document.root];

    while (pending.length > 0)
    {
        const id = pending.pop() as string;
        const node = nodes.get(id);

        if (node === undefined)
        {
            inTree.add(id);
        }
        else
        {
            pending.push(...node.children);
        }
    }

    let named = 0;
    let rowed = 0;
    let read = false;

    for (const tip of document.tips)
    {
        read = read || tip.label !== null;

        if (inTree.has(tip.id))
        {
            named += tip.match !== null && tip.match.accepted ? 1 : 0;
            rowed += tip.textLine !== null ? 1 : 0;
        }
    }

    return read ? named : rowed;
}

/**
 * Reads a figure once, standing the way the options give or the way it is found to stand.
 *
 * @param givenImage - Decoded RGBA image.
 * @param options - OCR engine, name list, region and threshold overrides.
 * @returns The extraction and the orientation evidence.
 */
async function extractTreeOnce(givenImage: RgbaImage, options: Partial<ExtractOptions> = {}): Promise<Reading>
{
    const parameters = { ...defaultParameters, ...options.parameters };
    const steps = options.stepTimings ?? null;
    let stepClock = performance.now();

    function recordStep(step: string): void
    {
        const now = performance.now();

        if (steps !== null)
        {
            steps[step] = (steps[step] ?? 0) + now - stepClock;
        }

        stepClock = now;
    }

    const prepared = prepareImage(givenImage, options, parameters, recordStep);
    const { image, tintImage, sourceImage, sourceRegion, orientation, orientationFind, orientationStarted, orientationIssues, quarterTurns, slantedFigure, pictured, flattened } = prepared;
    const fullWidth = quarterTurns % 2 === 0 ? sourceImage.width : sourceImage.height;
    const fullHeight = quarterTurns % 2 === 0 ? sourceImage.height : sourceImage.width;
    const region = sourceRegion === null ? null : rotateBox(sourceRegion, sourceImage.width, sourceImage.height, quarterTurns);
    const names = options.names ?? [];
    const knownNames = options.knownNames ?? [];
    const knownClades = options.knownClades ?? [];
    const timings: Record<string, number> = { orientation: Math.round(performance.now() - orientationStarted) };
    let clock = performance.now();

    const progress = options.progress ?? null;

    function recordLap(stage: string): void
    {
        const now = performance.now();
        timings[stage] = Math.round(now - clock);
        clock = now;
        recordStep(stage === "masks" ? "masks, lines" : stage === "segments" ? "segments, after" : stage);
    }

    function announce(stage: string): void
    {
        if (progress !== null)
        {
            progress.report(stage, 0, 0);
        }
    }

    announce("Preparing masks");
    const masks = prepareMasks(image, parameters, flattened.lines >= wedgesForFarRows, !slantedFigure, recordStep);
    const { gray, textInk, lineInk, glyphMask, markers, paleMarkers, fragmented, widened, glyphHeight } = masks;
    recordLap("masks");
    announce("Finding segments");

    const segments = findSegments(prepared, masks, parameters, recordStep);
    const { thickness, minHorizontalRun, horizontals, verticals, bridgedGaps, chartStrips, frameIssues } = segments;
    recordLap("segments");
    announce("Tracing the tree");

    const traced = traceTree(prepared, masks, segments, parameters);
    const { tipMarkers } = traced;
    recordLap("trace");
    announce("Finding labels");

    const { slantedTrace, trace, lineArtMask, text, slanted, textLines, slantIssues } = findTextRows(prepared, masks, segments, traced, parameters);
    recordLap("text");

    const document: ExtractionDocument = {
        version: 1,
        image: pictured.boxes === undefined
            ? { width: fullWidth, height: fullHeight, source: options.source ?? null, region, quarterTurns }
            : { width: fullWidth, height: fullHeight, source: options.source ?? null, region, quarterTurns, foundExclusions: pictured.boxes },
        horizontals,
        verticals,
        textLines,
        nodes: trace.nodes,
        tips: trace.tips,
        root: trace.root,
        qc: [...orientationIssues, ...frameIssues, ...trace.issues, ...slantIssues],
        rejectedVerticals: trace.rejected,
        branches: trace.branches,
        glyphHeight: text.glyphHeight,
        profile: createEmptyProfile(),
        timings,
    };

    // One of the chart's rules carries the ages; they return for the axis reader now that the
    // tracer has had the segments without them.
    horizontals.push(...chartStrips.axisRules);
    verticals.push(...chartStrips.axisTicks);

    // A tip whose branch runs into a solid shape (a collapsed-clade wedge) or a colored marker
    // (a range oval) ends on the far side of it, where its label is.
    if (parameters.extendThroughShapes)
    {
        // A marker is no taller than a label row; its length is a range in time and can be as
        // long as the figure.
        const maxWidth = Infinity;
        const maxHeight = 2.5 * glyphHeight;
        const solidShapes = findFatShapes(lineInk, Math.max(parameters.markerRadius, Math.round(thickness) + 1));
        extendTipsThroughMarkers(document, keepSmallShapes(solidShapes, maxWidth, maxHeight), thickness, 2);
        // A wedge for a collapsed clade can open wider than a label row is tall. A shape up to
        // twice that height is passed through as well, but only where a label begins just
        // past it: a silhouette a branch happens to end at has none (Funston 2026, a wedge
        // three glyphs high at its open end).
        // The wedge is taken at the least radius: it must count as a shape from where it is
        // barely thicker than the branch that runs into it.
        extendTipsThroughMarkers(document, keepSmallShapes(findFatShapes(lineInk, parameters.markerRadius), maxWidth, 2 * maxHeight), thickness, 2, 4 * glyphHeight, 1.3 * glyphHeight);
        extendTipsThroughMarkers(document, keepSmallShapes(markers, maxWidth, maxHeight), thickness, glyphHeight);

        if (parameters.paleMarkers)
        {
            extendTipsThroughMarkers(document, keepSmallShapes(paleMarkers, maxWidth, maxHeight), thickness, glyphHeight, 4 * glyphHeight, 1.3 * glyphHeight);
        }

        if (tipMarkers !== null)
        {
            extendTipsThroughMarkers(document, keepSmallShapes(slanted === null ? tipMarkers : clearShapesInSlantedRows(tipMarkers, slanted), maxWidth, maxHeight), thickness, 3);
        }
    }

    const figure: TracedFigure = { document, parameters, options, image, tintImage, orientation, region, names, knownNames, knownClades, progress, gray, textInk, lineInk, glyphMask, fragmented, widened, glyphHeight, thickness, minHorizontalRun, horizontals, bridgedGaps, slantedTrace, lineArtMask, slanted, recordLap };

    repairTrace(figure);
    nameTips(figure);
    measureFigure(figure);
    await readNames(figure);
    recordStep("finish");

    return { document, orientationFind };
}
