/**
 * The extraction pipeline: image in, extraction document out. Pure apart from the injected OCR
 * engine, so it runs in Node and in the browser alike.
 */

import type { Box, ExtractionDocument, Mask, Orientation, QcIssue, RgbaImage, Segment, TextLine, Tip, TreeNode } from "./types.ts";
import { applyProfileOverrides, createEmptyProfile, measureProfile, measureTextMarks } from "./profile.ts";
import { checkTipAlignment, recoverAlignedTips } from "./alignment.ts";
import { dropLooseTips, pruneDecorations } from "./decorations.ts";
import { assignPixelLengths, chooseRoot, pruneDegenerateNodes, refreshDisconnectedIssues } from "./tree.ts";
import { detectOrientation } from "./orientation.ts";
import { detectSlantedLabels } from "./slant.ts";
import { traceSlantedTree } from "./slanted.ts";
import type { SlantedLabels } from "./slant.ts";
import type { OrientationFind } from "./orientation.ts";
import { assignAges, calibrateAxis } from "./timescale.ts";
import type { ChartStripFind } from "./markers.ts";
import { findBranchMarks, findMarkChains, extendTipsThroughMarkers, findFatShapes, findNodeDiscs, joinThroughNumbers, keepSmallShapes, measureInkShare, paintCrosses, removeChartLines, removeChartStrips, removeFrameSegments } from "./markers.ts";
import { compareNumbers, createDarkMask, dilate, estimateLineThickness, paintMask, rotateRgbaQuarter, subtractMask, unionMask, findConnectedComponents, reduceRgba, enlargeRgba, transposeMask } from "./raster.ts";
import { detectTextLines } from "./text-lines.ts";
import { dropCrossedRules, drawHollowBars, mergeHollowBars, dropCrossingStrokes, dropInsets, partAtCrossings, squareRoundedCorners, extractSegments, findMarkerStubs, findShortConnectors, splitJoggedVerticals, trimBranchesAtCorners, findBarBranches, drawRingNodes, dropRimSegments } from "./segments.ts";
import { traceRectangularTree } from "./tracer.ts";
import { assignLabels, joinNamesUnderAges, pairCenteredNames, pairShortNames, readLabels, restoreCladeNames } from "./labels.ts";
import { assignBoxedNames } from "./clade-boxes.ts";
import { assessReading } from "./assess.ts";
import { eraseDottedLines, fillHatchedBars, joinDashedLines, joinDashedNests } from "./dots.ts";
import { eraseHatchedBand } from "./hatching.ts";
import { drawOutlinedBranches } from "./outlined.ts";
import { drawSquareMarkers } from "./tip-squares.ts";
import { eraseScaleRules } from "./rules.ts";
import { flattenWedges } from "./wedges.ts";
import { resolveNodeBoxes } from "./node-boxes.ts";
import { carryTipsThroughBars, recoverRoundedEndTips } from "./tips/bar-tips.ts";
import { joinFrameEdgeTips, joinLooseSisterTips, recoverDiscTips, recoverMiddleTips } from "./tips/node-tips.ts";
import { recoverSisterStubTips, recoverStubTips } from "./tips/stub-tips.ts";
import { cutRowsAtOwnBranches, cutRowsPastBlocks, partTallRowsAtTips } from "./tips/tip-rows.ts";
import { splitLadderNodes } from "./ladders.ts";
import { pairLevelNames, pairStackedNames } from "./level-names.ts";
import { joinInterruptedBranches, joinWrappedBranches, recoverElbowTips } from "./elbows.ts";
import { blankPictures, blankRenders, clearDarkGrounds, eraseTinyLettering, removeBranchMarks, flattenFlatGrounds, flattenGrayBands, invertDarkLabels, liftColoredGround } from "./grounds.ts";
import { straightenForks } from "./forks.ts";
import { resolveStaircases } from "./staircase.ts";
import { clampBox, cropImage, rotateBox, scaleDocument, translateDocument } from "./geometry.ts";
import { createId, sortChildren } from "./edit.ts";
import type { ExtractOptions } from "./parameters.ts";
import { defaultParameters } from "./parameters.ts";
import { prepareMasks, keepInkInBoxes, measureTypeHeight, blankMaskAreas, measureLongestColumnRun, countBroadRows, clearShapesInSlantedRows, keepShapesBeyond } from "./masks.ts";
import { adaptInkThresholds, isDrawnOnDark, blankAreas, invertImage } from "./figure-image.ts";
import { cutRowAtUpright, splitRowsAtLines, shrinkToLetters, climbsAcross } from "./rows/row-lines.ts";
import { removeDebrisTips, removeNumericDebrisTips } from "./tips/debris-tips.ts";
import { dropTipsBehindLine, dropAxisTips } from "./tips/axis-tips.ts";
import { assignLeftoverNames } from "./tips/leftover-names.ts";
import { runQualityChecks, describeOrientation } from "./quality.ts";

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
 * Finds a number no segment of a list has in its identifier yet. The list's length will not
 * do: segments are dropped along the way, and a number below the highest in use names two
 * segments alike (Wilson 2020, where a connector took the identifier of a branch and the
 * branch's node was lost).
 *
 * @param segments - Segments with identifiers of a letter and a number.
 * @returns One more than the highest number in use.
 */
function findNextSegmentNumber(segments: Array<Segment>): number
{
    let highest = segments.length;

    for (const segment of segments)
    {
        const number = Number(segment.id.slice(1));

        highest = Number.isFinite(number) && number > highest ? number : highest;
    }

    return highest + 1;
}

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
 * Fewest wedges of collapsed clades for a figure's labels to be taken as standing far apart.
 */
const wedgesForFarRows = 3;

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

    // A figure drawn light on dark, a scan printed in negative or a screenshot in a dark
    // theme, is turned into dark on light; everything after works on that.
    const inverted = isDrawnOnDark(givenImage);
    const excluded = options.exclude ?? [];
    const readable = inverted ? invertImage(givenImage) : givenImage;
    const unmasked = excluded.length === 0 ? readable : blankAreas(readable, excluded);
    // A colored ground behind the whole tree is lifted where the person said there is one.
    // Lettering far smaller than the figure's type, numbers printed by the hundred along
    // the branches, goes before anything is measured on the image.
    const typeHeight = measureTypeHeight(unmasked, null, parameters).tallest;
    const unlettered = eraseTinyLettering(unmasked, typeHeight);
    // A figure so lettered sets its numbers on rows of marks along the branches, and only
    // one with such marks is touched: specks by the hundred are stippling or hatching as
    // well (Rauhut 2016b). The marks are taken off first, while their lines are whole, and
    // the numbers after.
    const marked = unlettered.grounds === 0 ? unlettered : removeBranchMarks(unmasked, typeHeight);
    const unnumbered = marked.grounds === 0 ? { image: unmasked, grounds: 0 } : { image: eraseTinyLettering(marked.image, typeHeight, 0.5).image, grounds: unlettered.grounds };
    const uncolored = options.liftColoredGround === true ? liftColoredGround(unnumbered.image) : { image: unnumbered.image, grounds: 0 };
    recordStep("prepare");
    // A band of slanted hatching ruled across the drawing goes before all else: its strokes
    // cut every branch they cross, and put ink around every pie and bar under them.
    const unhatched = eraseHatchedBand(uncolored.image);
    recordStep("hatched band");
    const blanked = unhatched.image;
    // Gray bands behind the figure are lifted to white first of all: the rules ruled over
    // them are then thin gray on white.
    const boxed = resolveNodeBoxes(blanked);
    recordStep("node boxes");
    // A flat ground of muted color behind a clade is lifted before it passes for ink.
    const leveled = flattenFlatGrounds(boxed.image);
    recordStep("flat grounds");
    const pictured = options.findPictures === false ? { image: leveled.image, grounds: 0 } : blankPictures(leveled.image, parameters.maxChroma);
    recordStep("pictures");
    // And renders without a frame, shaded shapes in color set among the branches.
    const rendered = options.findPictures === false ? { image: pictured.image, grounds: 0 } : blankRenders(pictured.image, parameters.maxChroma);
    recordStep("renders");
    const banded = flattenGrayBands(rendered.image, parameters.maxChroma);
    recordStep("gray bands");
    // The rules of a time scale go next: turned, they are uprights the height of the tree.
    const unruled = eraseScaleRules(banded.image);
    recordStep("scale rules");
    // Then dotted guide lines: their dots pass for letters, hundreds of them, and a
    // figure's letter height is then the height of a dot (Fiorillo 2014).
    const undotted = eraseDottedLines(unruled.image);
    recordStep("dotted lines");
    // So does a ground as dark as ink, which would be one solid block of it.
    const cleared = clearDarkGrounds(undotted.image, parameters.maxChroma, parameters.lineThreshold, parameters.inkThreshold, parameters.coloredThreshold, parameters.coloredMinChroma);
    recordStep("dark grounds");
    // And a name printed light on a dark label is turned dark on light.
    const relabeled = invertDarkLabels(cleared.image);
    recordStep("dark labels");
    const sourceImage = relabeled.image;
    const sourceRegion = options.region === undefined || options.region === null ? null : clampBox(options.region, sourceImage.width, sourceImage.height);

    if (sourceRegion !== null && (sourceRegion.x1 - sourceRegion.x0 < 1 || sourceRegion.y1 - sourceRegion.y0 < 1))
    {
        throw new Error("the region to analyze is empty");
    }

    // A tree drawn on its side is turned so that its root is on the left. The decision is made
    // on the region alone, since the rest of a page can stand any way; everything after this
    // works in the turned frame, and the document says how many turns it took.
    const sourceCrop = sourceRegion === null ? sourceImage : cropImage(sourceImage, sourceRegion);
    const orientationStarted = performance.now();
    const inkAdaptation = parameters.adaptiveInk ? adaptInkThresholds(parameters, sourceCrop) : null;
    const orientationFind = parameters.rotation === "auto" ? detectOrientation(sourceCrop, parameters.inkThreshold, parameters.lineThreshold, parameters.maxChroma, parameters.coloredThreshold, parameters.coloredMinChroma, parameters.markerRadius) : null;
    recordStep("orientation");
    const forced = parameters.rotation === "root-bottom" || parameters.rotation === "root-top" ? parameters.rotation : null;
    // Wedges that open to the right say where the tips are: the collapsed clades of a tree
    // with its root on the left. Their names stand under them, and by the branch ends alone
    // such a figure looks like one on its side (Yu 2018: no end with a label to its right,
    // five with one above).
    const opensRight = parameters.rotation === "auto" && flattenWedges(sourceCrop, parameters.inkThreshold).lines >= wedgesForFarRows;
    recordStep("wedges, first look");
    const orientation: Orientation = forced ?? (orientationFind === null || opensRight ? "root-left" : orientationFind.orientation);
    const slantedFigure = parameters.slantedTrees && orientationFind !== null && orientationFind.slanted;
    const quarterTurns = orientation === "root-bottom" ? 1 : orientation === "root-top" ? 3 : 0;
    const turnedImage = quarterTurns === 0 ? sourceCrop : rotateRgbaQuarter(sourceCrop, quarterTurns === 1);
    // The figure's profile says whether it is drawn over bands, which it reads off the image
    // as it was before they were lifted.
    const bandedCrop = banded.grounds === 0 ? null : sourceRegion === null ? blanked : cropImage(blanked, sourceRegion);
    const tintImage = bandedCrop === null ? undefined : quarterTurns === 0 ? bandedCrop : rotateRgbaQuarter(bandedCrop, quarterTurns === 1);
    recordStep("turn");
    // Branches drawn in dashes are drawn solid, now that the way the tree runs is known.
    // A nest of dashed lines that meet one another at corners goes first: its lines end on
    // dashes, where a dashed branch alone runs from the tree.
    const nested = joinDashedNests(turnedImage, parameters.inkThreshold);
    recordStep("dashed nests");
    const dashedLevel = joinDashedLines(nested.image, parameters.inkThreshold);
    recordStep("dashed lines");
    // And lineages drawn as outlined bars are redrawn as lines.
    const outlined = drawOutlinedBranches(dashedLevel.image, parameters.inkThreshold);
    recordStep("outlined bars");
    // And squares of color at the ends of branches as the ends themselves.
    const squared = drawSquareMarkers(outlined.image, parameters.inkThreshold, typeHeight);
    const unbarred = { image: squared.image, bars: outlined.bars };
    recordStep("square markers");
    const dashed = { image: unbarred.image, lines: dashedLevel.lines + nested.lines };
    // And bars drawn in hatching are filled.
    const hatched = fillHatchedBars(dashed.image, parameters.inkThreshold);
    recordStep("hatched bars");
    const flattened = flattenWedges(hatched.image, parameters.inkThreshold);
    recordStep("wedges");
    const image = flattened.image;
    const orientationIssues = describeOrientation(orientationFind, quarterTurns);

    if (unnumbered.grounds > 0)
    {
        orientationIssues.unshift({ severity: "info", code: "tiny-lettering-erased", message: `${unnumbered.grounds} piece(s) of lettering far smaller than the figure's type were left out`, subject: null });
    }

    if (unnumbered.grounds > 0)
    {
        orientationIssues.unshift({ severity: "info", code: "branch-marks-removed", message: "the marks drawn in rows on the branches were taken off them, so that each branch is a plain line", subject: null });
    }

    if (rendered.grounds > 0)
    {
        orientationIssues.push({ severity: "info", code: "renders-blanked", message: `${rendered.grounds} shaded picture(s) in color among the branches were left out`, subject: null });
    }

    if (pictured.grounds > 0)
    {
        const places = new Array<string>();

        for (const box of pictured.boxes ?? [])
        {
            places.push(`x ${box.x0}-${box.x1}, y ${box.y0}-${box.y1}`);
        }

        orientationIssues.push({ severity: "info", code: "pictures-blanked", message: `${pictured.grounds} picture(s) in full color beside the tree were left out, at ${places.join("; ")} of the image as given`, subject: null });
    }

    if (banded.grounds > 0)
    {
        orientationIssues.push({ severity: "info", code: "gray-bands-flattened", message: "gray bands behind the figure were lifted to white before it was read", subject: null });
    }

    if (unhatched.strokes > 0)
    {
        orientationIssues.push({ severity: "info", code: "hatched-band-erased", message: `a band of ${unhatched.strokes} slanted strokes ruled across the drawing was left out, with its frame`, subject: null });
    }

    if (uncolored.grounds > 0)
    {
        orientationIssues.push({ severity: "info", code: "colored-ground-lifted", message: "the colored ground behind the drawing was lifted to white, as asked", subject: null });
    }

    if (leveled.grounds > 0)
    {
        orientationIssues.push({ severity: "info", code: "flat-grounds-lifted", message: `${leveled.grounds} flat ground(s) of color behind the drawing were lifted to white`, subject: null });
    }

    if (boxed.pies > 0)
    {
        orientationIssues.push({ severity: "info", code: "node-pies-read", message: `${boxed.pies} pie chart(s) or other disc(s) set on nodes were read as junctions`, subject: null });
    }

    if (boxed.nodes > 0)
    {
        orientationIssues.push({ severity: "info", code: "node-boxes-read", message: `${boxed.nodes} lettered box(es) on nodes were read as junctions and ${boxed.bars} on tips as branches; the bars and bands behind the drawing were left out`, subject: null });
    }

    if (unruled.rules > 0)
    {
        orientationIssues.push({ severity: "info", code: "scale-rules-erased", message: `${unruled.rules} thin gray rule(s) ruled across the plot were left out as the rules of a time scale`, subject: null });
    }

    if (flattened.lines > 0)
    {
        orientationIssues.push({ severity: "info", code: "wedges-flattened", message: `${flattened.lines} wedge(s) drawn for collapsed clades were read as branches`, subject: null });
    }

    if (hatched.lines > 0)
    {
        orientationIssues.push({ severity: "info", code: "hatched-bars-filled", message: `${hatched.lines} bar(s) drawn in hatching were read as solid bars`, subject: null });
    }

    if (squared.markers > 0)
    {
        orientationIssues.push({ severity: "info", code: "square-markers-read", message: `${squared.markers} square(s) of color at the ends of branches were read as the ends themselves`, subject: null });
    }

    if (unbarred.bars > 0)
    {
        orientationIssues.push({ severity: "info", code: "outlined-bars-read", message: `${unbarred.bars} lineage(s) drawn as outlined bars were read as branches`, subject: null });
    }

    if (dashed.lines > 0)
    {
        orientationIssues.push({ severity: "info", code: "dashed-lines-joined", message: `${dashed.lines} dashed line(s) were read as solid branches`, subject: null });
    }

    if (relabeled.grounds > 0)
    {
        orientationIssues.unshift({ severity: "info", code: "dark-labels-turned", message: `${relabeled.grounds} name(s) printed light on a dark label were read in negative`, subject: null });
    }

    if (cleared.grounds > 0)
    {
        orientationIssues.unshift({ severity: "info", code: "dark-grounds-cleared", message: `${cleared.grounds} dark area(s) behind the tree were left out as its ground`, subject: null });
    }

    if (undotted.lines > 0)
    {
        orientationIssues.unshift({ severity: "info", code: "dotted-lines-erased", message: `${undotted.lines} dotted line(s) ruled across the figure were left out`, subject: null });
    }

    if (excluded.length > 0)
    {
        orientationIssues.unshift({ severity: "info", code: "areas-excluded", message: `${excluded.length} area(s) of the image were left out, as asked`, subject: null });
    }

    if (inverted)
    {
        orientationIssues.unshift({ severity: "info", code: "figure-inverted", message: "the figure is drawn light on dark and was read in negative", subject: null });
    }

    if (inkAdaptation !== null)
    {
        orientationIssues.unshift(inkAdaptation);
    }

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
    const { gray, textInk, runInk, lineInk, glyphMask, markers, paleMarkers, knownLines, fragmented, widened, glyphHeight, roughLines, rowsFarApart: farRows } = prepareMasks(image, parameters, flattened.lines >= wedgesForFarRows, !slantedFigure, recordStep);
    recordLap("masks");
    announce("Finding segments");

    // The shortest run that counts as a line must exceed the line thickness, or a thick vertical
    // reads as a stack of short horizontal runs and glues every branch it touches into one blob.
    // The estimate counts the runs of ink down the columns, where a tree's level branches
    // outnumber everything. A tree of a few tips on long uprights with short stubs has
    // little level line, and the typical run is then an upright's length (Prieto-Marquez
    // 2011, five tips: 432 pixels, and nothing was a line). Where the estimate is several
    // letters tall, the lines are measured across the uprights instead.
    const levelThickness = estimateLineThickness(lineInk);
    const thickness = levelThickness > 3 * glyphHeight ? Math.min(levelThickness, estimateLineThickness(transposeMask(lineInk))) : levelThickness;
    const minHorizontalRun = Math.max(parameters.minHorizontalRun, 2 * thickness);

    // A numbered disc over a junction cuts the branches there; a cross painted through it, in
    // the copy the segments are taken from, lets them run on.
    const nodeDiscs = parameters.nodeDiscs ? findNodeDiscs(textInk, lineInk, glyphHeight, thickness, createDarkMask(image, 230, false, parameters.maxChroma), createDarkMask(image, parameters.lineThreshold, true, parameters.maxChroma)) : [];
    // A dot no larger than a letter, on a node beside a tip's label, stands in the label's
    // row: the row then begins at the node, and the tip's branch lies inside it. The row is
    // made to begin after the dot, and the dot is left out when the text is found again.
    const smallDiscs = new Array<Box>();

    for (const disc of nodeDiscs)
    {
        if (Math.max(disc.x1 - disc.x0, disc.y1 - disc.y0) < 1.2 * glyphHeight)
        {
            smallDiscs.push(disc);
        }
    }

    for (const line of roughLines)
    {
        for (const disc of smallDiscs)
        {
            const overlap = Math.min(disc.y1, line.box.y1) - Math.max(disc.y0, line.box.y0);
            const atStart = disc.x0 >= line.box.x0 - 2 && disc.x0 <= line.box.x0 + glyphHeight;

            if (atStart && 2 * overlap >= disc.y1 - disc.y0 && line.box.x1 - disc.x1 >= 2 * glyphHeight)
            {
                line.box = { x0: disc.x1 + 1, y0: line.box.y0, x1: line.box.x1, y1: line.box.y1 };
            }
        }
    }

    // All dark ink, fat shapes and lettering with it: the stubs either side of a dot on thick
    // lines are in neither the line ink nor the text ink.
    const everyInk = createDarkMask(image, parameters.lineThreshold, true, parameters.maxChroma);
    const lineArt: Mask = { width: lineInk.width, height: lineInk.height, data: new Uint8Array(lineInk.data) };
    paintCrosses(lineArt, nodeDiscs, thickness, 1.2 * glyphHeight, 0.9 * glyphHeight, everyInk);
    // The extractor judges a run's thickness on the text ink around it, so the disc goes there too.
    const inkForRuns: Mask = { width: runInk.width, height: runInk.height, data: new Uint8Array(runInk.data) };
    paintCrosses(inkForRuns, nodeDiscs, thickness, 1.2 * glyphHeight, 0.9 * glyphHeight, everyInk);

    // A chain of open marks on a branch is taken out of the lettering and the branch drawn
    // through it; a row that began with the chain begins after it, or is no row at all.
    const markChains = parameters.nodeDiscs ? findMarkChains(textInk, lineInk, glyphHeight, thickness) : [];

    for (const chain of markChains)
    {
        const middle = Math.round((chain.y0 + chain.y1) / 2);
        const half = Math.max(1, Math.round(thickness / 2));

        for (const mask of [lineArt, inkForRuns])
        {
            for (let y = Math.max(0, chain.y0); y < Math.min(mask.height, chain.y1); y++)
            {
                for (let x = Math.max(0, chain.x0 - 2); x < Math.min(mask.width, chain.x1 + 2); x++)
                {
                    mask.data[y * mask.width + x] = y >= middle - half && y < middle + half ? 1 : 0;
                }
            }
        }

        for (const line of roughLines)
        {
            const overlap = Math.min(chain.y1, line.box.y1) - Math.max(chain.y0, line.box.y0);

            // Also a row that began a little before the chain, with the stub of branch the
            // chain starts from.
            if (2 * overlap >= chain.y1 - chain.y0 && line.box.x0 >= chain.x0 - 2 * glyphHeight && line.box.x0 <= chain.x1)
            {
                line.box = { x0: Math.min(line.box.x1, chain.x1 + 1), y0: line.box.y0, x1: line.box.x1, y1: line.box.y1 };
            }
        }
    }

    // A support value printed on a node, in a gap left in the lines, is joined through too.
    const junctionNumbers = new Array<Box>();

    for (const line of roughLines)
    {
        const width = line.box.x1 - line.box.x0;
        const height = line.box.y1 - line.box.y0;

        // A digit or three: not a sliver of a line that passed for a glyph.
        if (line.glyphCount <= 3 && width <= 3 * glyphHeight && height <= 1.6 * glyphHeight && width >= 0.3 * glyphHeight && height >= 0.5 * glyphHeight)
        {
            junctionNumbers.push(line.box);
        }
    }

    joinThroughNumbers(lineArt, lineInk, junctionNumbers, glyphHeight, thickness);
    joinThroughNumbers(inkForRuns, lineInk, junctionNumbers, glyphHeight, thickness);
    // A solid mark drawn on a branch is taken off it, and the branch drawn through.
    // Not one with a label beginning after it on its own level: that is the bar of a tip's
    // range, or a marker before its name, and the tip's branch ends at it.
    const branchMarks = new Array<Box>();

    for (const mark of parameters.nodeDiscs ? findBranchMarks(textInk, nodeDiscs, glyphHeight, thickness) : [])
    {
        let labelled = false;

        for (const line of roughLines)
        {
            const level = Math.min(line.box.y1, mark.y1) - Math.max(line.box.y0, mark.y0) >= 0.5 * Math.min(line.box.y1 - line.box.y0, mark.y1 - mark.y0);
            labelled = labelled || (level && line.glyphCount >= 3 && line.box.x0 >= mark.x0 && line.box.x0 <= mark.x1 + 3 * glyphHeight);
        }

        if (!labelled)
        {
            branchMarks.push(mark);
        }
    }

    // The lines that arrive at a mark are looked for in the ink without the marks: a mark's
    // own ink would pass for a line on every side of it.
    const inkBesideMarks = branchMarks.length === 0 ? lineInk : blankMaskAreas(lineInk, branchMarks);
    joinThroughNumbers(lineArt, inkBesideMarks, branchMarks, glyphHeight, thickness, true);
    joinThroughNumbers(inkForRuns, inkBesideMarks, branchMarks, glyphHeight, thickness, true);
    // A range drawn as a hollow bar is drawn as a line, in both inks alike.
    const hollowDrawn = drawHollowBars(lineArt, thickness, Math.round(0.8 * glyphHeight), 3 * glyphHeight);
    drawHollowBars(inkForRuns, thickness, Math.round(0.8 * glyphHeight), 3 * glyphHeight);
    const probe = extractSegments(lineArt, minHorizontalRun, Number.MAX_SAFE_INTEGER);
    recordStep("segments, before");
    const thicknesses = new Array<number>();

    // Only long pieces count: a silhouette or a box is a blob of wide runs, not a thick line,
    // and would push the shortest vertical run past the figure's own node connectors.
    for (const segment of probe.horizontals)
    {
        const width = segment.box.x1 - segment.box.x0;
        const height = segment.box.y1 - segment.box.y0;

        // And only level ones: the shaft of an arrow comes as a box many times taller than
        // the stroke, two letters tall or more, nearly all white, and with its ink at one
        // height on the left and another on the right. Four of them put the shortest
        // vertical past a node's own (Carr 2010). The frame of a time scale is as tall and
        // as white, and level (Perez-Pueyo 2019).
        const slanted = height > 2 * glyphHeight && measureInkShare(lineArt, segment.box) < 0.25 && climbsAcross(lineArt, segment.box);

        if (width >= 4 * height && !slanted)
        {
            thicknesses.push(height);
        }
    }

    thicknesses.sort(compareNumbers);
    const thickest = thicknesses.length === 0 ? thickness : thicknesses[Math.floor(thicknesses.length * 0.9)];
    // The uprights the pie step drew at the nodes are nodes' uprights whatever their
    // length: where pale bars laid along the branches make every branch a box 29 pixels
    // tall, the measure above is 44, and the node of two sister tips a row apart, 33
    // pixels, was dropped with both its tips (Zhang 2024, seven sister pairs).
    const longestNeeded = Math.max(parameters.minVerticalRun, 2 * thickness, Math.round(1.5 * thickest) + 1);
    const minVerticalRun = Number.isFinite(boxed.shortestUpright) && quarterTurns === 0 ? Math.min(longestNeeded, Math.max(parameters.minVerticalRun, 2 * thickness, Math.floor(boxed.shortestUpright) - 2)) : longestNeeded;

    // A support label drawn over a branch with a white background box can hide up to its own
    // width of line; horizontal pieces are rejoined across that much, verticals across far less.
    const reach = Math.round(parameters.labelReach * glyphHeight);

    // Rows of label text, widened by a glyph on each side because a first letter that touches
    // its branch is often missing from the rough pass. Line art is clipped out of them. Short rows
    // are support values, which sit on branches and must not clip them.
    const textRows = new Array<Box>();
    const letterRows = new Array<Box>();
    const reachRows = new Array<Box>();
    // The ink of marks on branches: line ink, and with it the chains of open marks, which
    // are lettering by their ink.
    const marksInk: Mask = { width: lineInk.width, height: lineInk.height, data: new Uint8Array(lineInk.data) };

    for (const chain of markChains)
    {
        for (let y = Math.max(0, chain.y0); y < Math.min(marksInk.height, chain.y1); y++)
        {
            for (let x = Math.max(0, chain.x0); x < Math.min(marksInk.width, chain.x1); x++)
            {
                marksInk.data[y * marksInk.width + x] = Math.max(marksInk.data[y * marksInk.width + x], textInk.data[y * marksInk.width + x]);
            }
        }
    }

    const labelRows = new Array<Box>();
    const markerInk = unionMask(markers, paleMarkers);

    // In a figure with thick colored branches the rough rows are parted where a line runs
    // through them; elsewhere a row with a stretch of line in it is a label with its bar.
    for (const line of splitRowsAtLines(roughLines, glyphMask, knownLines ?? lineInk, glyphHeight, knownLines === null))
    {
        line.box = cutRowAtUpright(line.box, lineInk, glyphHeight);

        // Touching letters, or an underscore joining words, can make a whole label one component.
        const width = line.box.x1 - line.box.x0;
        const wordsMerged = width >= 6 * glyphHeight;
        // A row that is a range bar or oval alone, with no letters, is no text row: it must
        // neither clip the branch that runs into it nor stand in for a label.
        // Nor is a row of solid marks set on a branch, squares for the characters that change
        // on it: they stand in a row like letters, and the row would clip the branch they are
        // drawn on (Serrano-Branas 2016, six squares on a stem). Their ink is line ink.
        // Half the box, and the row's own ink within a tenth or so: a label beside a thick
        // bar has its letters besides, and one printed on a solid bar lies in line ink that
        // is far more than its letters (Wang 2025, a clade's name on its bar).
        const lineShare = measureInkShare(marksInk, line.box);
        // And several marks, each no longer than two letters and a half: one long block that
        // is all line ink is a range bar, and the row it makes is where its branch stops.
        const inkShare = measureInkShare(textInk, line.box);
        const marks = line.glyphCount >= 4 && width <= 2.5 * glyphHeight * line.glyphCount && lineShare >= 0.5 && lineShare >= 0.9 * inkShare && lineShare <= 1.15 * inkShare;
        const marker = measureInkShare(markerInk, line.box) >= 0.5 || marks;

        if ((line.glyphCount >= 5 || wordsMerged) && width >= 3 * glyphHeight && !marker)
        {
            labelRows.push(line.box);
            textRows.push({ x0: line.box.x0 - glyphHeight, y0: line.box.y0 - 2, x1: line.box.x1 + glyphHeight, y1: line.box.y1 + 2 });
            // The rough pass may have taken a small node touching the label for part of it,
            // its stem and vertical with it. The row still clips line art over its whole
            // width, but where its letters begin is what tells a letter's stroke from that
            // node's vertical, and a branch reaching the row from one running inside it.
            const letters = shrinkToLetters(line.box, glyphMask, lineInk);
            // A vertical is a letter's stroke only among the letters: the glyph's width of
            // margin before a label is where a small node's vertical stands.
            letterRows.push({ x0: letters.x0 - 2, y0: letters.y0 - 2, x1: letters.x1 + 2, y1: letters.y1 + 2 });
            reachRows.push({ x0: letters.x0 - glyphHeight, y0: letters.y0 - 2, x1: letters.x1 + glyphHeight, y1: letters.y1 + 2 });
        }
    }

    const { horizontals, verticals: allVerticals, bridgedGaps } = extractSegments(
        lineArt,
        minHorizontalRun,
        minVerticalRun,
        reach,
        Math.round(1.2 * glyphHeight),
        inkForRuns,
        glyphHeight,
        textRows,
        parameters.gapInkShare,
        letterRows,
        reachRows,
        knownLines,
        // Bars half again as thick as the lines or more set the shortest upright.
        Math.round(1.5 * thickest) + 1 > 2 * Math.max(parameters.minVerticalRun, 2 * thickness) ? Math.max(parameters.minVerticalRun, 2 * thickness) : 0,
        squared.ends,
    );
    // A sliver a few pixels wide and tall beside a vertical is its rounded end or a stray edge,
    // and would take the attachment of a branch that belongs to the vertical.
    const keptVerticals = new Array<Segment>();

    for (const segment of allVerticals)
    {
        const width = segment.box.x1 - segment.box.x0;
        const height = segment.box.y1 - segment.box.y0;

        // A column of drawings standing one above the other, tail to head, is as tall as a
        // vertical and several times as broad (Senter 2012, a silhouette at every tip). No
        // column of it holds ink for a quarter of its height, which tells it from the
        // verticals of several nodes a few pixels apart; and an eighth of its rows hold a
        // stretch of ink over twice a line's thickness, which tells it from a line drawn
        // leaning (Averianov 2021, Sues 2014). A thick line drawn at a slant has such rows
        // too, and its box is broader than eight thicknesses (Novas 2013).
        const ragged = width > 3 * thickness + 2 && width <= 8 * thickness && measureLongestColumnRun(lineArt, segment.box) < 0.25 * height && countBroadRows(lineArt, segment.box, 2 * thickness + 1) >= 0.125 * height;

        if ((width > thickness / 3 || height > 3 * thickness) && !ragged)
        {
            keptVerticals.push(segment);
        }
    }

    // A branch run on to the vertical just behind the corner it turns begins at the corner.
    recordStep("segments, extract");
    trimBranchesAtCorners(horizontals, keptVerticals, thickness, glyphHeight);
    // Two nodes' verticals standing end to end, a line width apart, are one line with a jog.
    const jogs = splitJoggedVerticals(keptVerticals, horizontals, lineArt, thickness, Math.max(4, Math.round(glyphHeight / 2)), everyInk);
    const verticals = jogs.verticals;

    const chartStrips: ChartStripFind = parameters.chartStrips ? removeChartStrips(horizontals, verticals, image.width, image.height, glyphHeight, thickness) : { issues: [], axisRules: [], axisTicks: [] };
    const frameIssues = [...removeFrameSegments(horizontals, image.width, image.height), ...removeFrameSegments(verticals, image.width, image.height), ...chartStrips.issues, ...removeChartLines(horizontals, verticals, image.width, image.height)];

    // A box inside the figure that nothing crosses goes, frame and contents: a legend, or a
    // time scale drawn as a column of cells.
    for (const inset of dropInsets(horizontals, verticals, 3 * glyphHeight, Math.max(3, Math.round(thickness) + 2)))
    {
        frameIssues.push({
            severity: "info",
            code: "inset-dropped",
            message: `a boxed inset at x ${inset.x0}-${inset.x1}, y ${inset.y0}-${inset.y1}, such as a legend or a time scale, was left out of the tree`,
            subject: null,
        });
    }

    // A range drawn as a hollow bar is one branch: what the ink did not show as a bar, two
    // thin segments side by side with a cap at each end still may.
    const hollowOutlines = new Array<Box>();
    const hollowBars = hollowDrawn + mergeHollowBars(horizontals, verticals, Math.max(3, Math.round(thickness) + 1), Math.round(0.8 * glyphHeight), Math.round(1.5 * glyphHeight), hollowOutlines);

    if (hollowBars > 0)
    {
        frameIssues.push({ severity: "info", code: "hollow-bars-read", message: `${hollowBars} range(s) drawn as hollow bars were read as branches`, subject: null });
    }

    // A guide line ruled across the branches goes.
    const crossedRules = dropCrossedRules(verticals, horizontals, Math.max(3, Math.round(thickness) + 2), Math.round(0.2 * image.height), glyphHeight);

    if (crossedRules > 0)
    {
        frameIssues.push({ severity: "info", code: "rules-dropped", message: `${crossedRules} line(s) that branches cross and none ends at were left out as rules across the figure`, subject: null });
    }

    // A tree drawn with slanted risers in place of verticals gets a vertical at each fork.
    const straightened = slantedFigure ? 0 : straightenForks(textInk, lineInk, horizontals, verticals, thickness, minHorizontalRun).forks;

    if (straightened > 0)
    {
        frameIssues.push({ severity: "info", code: "forks-straightened", message: `${straightened} fork(s) drawn with slanted risers were read as nodes`, subject: null });
    }

    // The upright strokes of a name printed large and bold are thick enough to be line
    // ink: short verticals near twice as broad as the drawing's lines, two or more of them
    // standing on one line and reaching one height, as letters do. Left in, a stroke of the
    // E of a clade's name beside a node was taken for the node's stem, and half of a tree
    // of 121 tips hung from the letter (Cau 2015). Broad short verticals taken out one by
    // one, without a second to match, cost 37 names over the gold figures: a node drawn
    // with a heavy bar is such a vertical too.
    let boldStrokes = 0;

    if (!slantedFigure)
    {
        const broad = Math.max(1.7 * thickness, thickness + 4);
        const lettered = new Set<Segment>();

        for (const first of verticals)
        {
            const tall = first.box.y1 - first.box.y0;

            if (first.box.x1 - first.box.x0 < broad || tall > 4 * glyphHeight)
            {
                continue;
            }

            for (const second of verticals)
            {
                const level = Math.max(3, Math.round(0.08 * tall));
                const apart = Math.max(second.box.x0 - first.box.x1, first.box.x0 - second.box.x1);

                if (second !== first && second.box.x1 - second.box.x0 >= broad && Math.abs(second.box.y0 - first.box.y0) <= level && Math.abs(second.box.y1 - first.box.y1) <= level && apart > 0 && apart <= 4 * tall)
                {
                    lettered.add(first);
                    lettered.add(second);
                }
            }
        }

        for (let index = verticals.length - 1; index >= 0; index--)
        {
            if (lettered.has(verticals[index]))
            {
                verticals.splice(index, 1);
                boldStrokes++;
            }
        }
    }

    if (boldStrokes > 0)
    {
        frameIssues.push({ severity: "info", code: "bold-strokes-dropped", message: `${boldStrokes} short upright(s) broader than the drawing's lines were left out as strokes of bold lettering`, subject: null });
    }

    // A stroke of a number printed against a branch is no node on it.
    const strokes = dropCrossingStrokes(verticals, horizontals, Math.max(3, Math.round(thickness) + 2), Math.round(1.5 * glyphHeight));

    if (strokes > 0)
    {
        frameIssues.push({ severity: "info", code: "strokes-dropped", message: `${strokes} short upright(s) that a branch crosses and none ends at were left out as strokes of lettering`, subject: null });
    }

    // Steps between successive nodes of a pectinate tree can be shorter than the shortest run
    // that counts as a line; the ink between two close verticals supplies the missing branch.
    const connectors = new Set<string>();

    for (const connector of jogs.connectors)
    {
        horizontals.push(connector);
        connectors.add(connector.id);
    }

    // Everywhere, only the step of a staircase a few pixels long: up to a line's width
    // between two verticals as broad as a line, or two and a half from a riser with no
    // branch of its own. The wider search is a setting. The ink is the fuller one: a step
    // that short is no run of the line ink.
    const connectorGap = parameters.shortConnectors ? minHorizontalRun : 3;
    const bareGap = Math.max(connectorGap, Math.round(2.5 * thickness));

    for (const connector of findShortConnectors(lineInk, verticals, horizontals, connectorGap, thickness, findNextSegmentNumber(horizontals), !parameters.shortConnectors, bareGap, Math.max(connectorGap, Math.round(thickness)), inkForRuns))
    {
        horizontals.push(connector);
        connectors.add(connector.id);
    }

    // The piece of branch from a node into a range bar, where it is too short to be a line.
    if (parameters.extendThroughShapes)
    {
        const bars = keepSmallShapes(parameters.paleMarkers ? unionMask(markers, paleMarkers) : markers, Infinity, 2.5 * glyphHeight);
        let highest = 0;

        // Segments have been dropped along the way, so their count is no guide to a free
        // identifier.
        for (const segment of horizontals)
        {
            highest = Math.max(highest, Number(segment.id.slice(1)) || 0);
        }

        for (const stub of findMarkerStubs(lineInk, verticals, horizontals, bars, minHorizontalRun, thickness, highest + 1))
        {
            horizontals.push(stub);
            highest++;
        }

        // And the branch that is nothing but a solid bar starting at its node.
        const solidBars = new Array<Box>();

        for (const component of findConnectedComponents(findFatShapes(lineInk, Math.max(parameters.markerRadius, Math.round(thickness) + 1))).components)
        {
            const wide = component.box.x1 - component.box.x0;
            const tall = component.box.y1 - component.box.y0;

            if (wide >= 2 * tall && tall <= 2.5 * glyphHeight && component.area >= 0.8 * wide * tall)
            {
                solidBars.push(component.box);
            }
        }

        for (const branch of findBarBranches(solidBars, verticals, horizontals, minHorizontalRun, thickness, highest + 1, textRows, 2 * glyphHeight))
        {
            horizontals.push(branch);
        }
    }

    recordLap("segments");
    announce("Tracing the tree");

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
    let slantedTrace = slantedFigure ? traceSlantedTree(lineInk, thickness, glyphHeight, roughBoxes, tipMarkers) : null;
    let trace = slantedTrace === null ? traceRectangularTree(horizontals, verticals, tolerance, reach, labelBoxes, 3 * glyphHeight, labelRows, 1.5 * glyphHeight, connectors, flattened.lines >= wedgesForFarRows, squared.ends) : slantedTrace.result;
    recordLap("trace");
    announce("Finding labels");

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

    // A junction the trace found nothing beyond, or one whose other children were lost, is
    // no split; it goes before the labels, so a tip never hangs from an empty node.
    const dissolved = pruneDegenerateNodes(document);

    if (dissolved > 0)
    {
        document.qc.push({ severity: "info", code: "degenerate-node-dissolved", message: `${dissolved} node(s) with fewer than two children were dissolved`, subject: null });
    }

    // A node whose vertical is several close verticals read as one is taken apart again.
    if (slantedTrace === null)
    {
        document.qc.push(...resolveStaircases(document, createDarkMask(image, parameters.lineThreshold, true, parameters.maxChroma), thickness));
    }

    // A tip that ends on the line of a sister node, a connector's length from its parent,
    // is that node's stem read twice: on a ladder of nodes a few pixels apart the next node
    // is joined to its parent by the short connector between their lines, and the same
    // few pixels, traced as a branch, end on the node's line as a tip with the node beside
    // it. The name printed there belongs to a tip of that node, so the tip is handed to
    // the node: left with its parent it sat one node too high (Boyd 2015, Callovosaurus).
    if (slantedTrace === null)
    {
        for (const tip of document.tips)
        {
            let parent: TreeNode | null = null;
            let sister: TreeNode | null = null;

            for (const node of document.nodes)
            {
                parent = node.id === tip.parent ? node : parent;
            }

            for (const node of document.nodes)
            {
                if (parent !== null && node.parent === parent.id && tip.x - parent.x <= 2 * glyphHeight && Math.abs(tip.x - node.x) <= thickness + 2 && tip.y >= node.y0 - thickness && tip.y <= node.y1 + thickness)
                {
                    sister = node;
                }
            }

            if (parent === null || sister === null)
            {
                continue;
            }

            parent.children.splice(parent.children.indexOf(tip.id), 1);
            sister.children.push(tip.id);
            tip.parent = sister.id;
            sortChildren(document, sister);
        }
    }

    // A branch that runs through a line of another piece of the drawing, the frame of a
    // chart beside the tree, ends for the tracer on that line, and the few pixels of it
    // beyond are a tip of the frame's piece. The tip is the branch's own: it is handed to
    // the node the branch left, where the two are on one level, the tip's stub is short,
    // the branch is long, the two nodes are of different pieces and nothing else leaves
    // that node there (Pol 2020, Jobaria, whose bar ends ten pixels past the right edge of
    // the plot).
    if (slantedTrace === null)
    {
        function findPieceRoot(node: TreeNode): TreeNode
        {
            let top = node;
            let climbing = true;

            while (climbing)
            {
                climbing = false;

                for (const other of document.nodes)
                {
                    if (other.id === top.parent)
                    {
                        top = other;
                        climbing = true;
                    }
                }
            }

            return top;
        }

        for (const tip of document.tips)
        {
            let frame: TreeNode | null = null;

            for (const node of document.nodes)
            {
                frame = node.id === tip.parent ? node : frame;
            }

            // With a name beside its end: a row that begins within two glyphs of it, at its
            // height. An end past a frame with nothing by it is a mark of the frame's.
            let named = false;

            for (const row of document.textLines)
            {
                named = named || (row.frame === undefined && row.glyphCount >= 4 && row.box.x0 >= tip.x - 2 && row.box.x0 <= tip.x + 2 * glyphHeight && row.box.y0 <= tip.y && row.box.y1 >= tip.y);
            }

            if (frame === null || !named || tip.x - frame.x > 3 * glyphHeight || tip.x < frame.x)
            {
                continue;
            }

            let source: TreeNode | null = null;

            for (const horizontal of horizontals)
            {
                const { box } = horizontal;
                const level = (box.y0 + box.y1) / 2;

                // The branch reaches the frame's line, or runs on through it to the tip,
                // from six glyphs before it or more.
                if (Math.abs(level - tip.y) > thickness + 1 || box.x1 < frame.x - thickness - 2 || frame.x - box.x0 < 6 * glyphHeight)
                {
                    continue;
                }

                // It left the nearest node whose line it starts at or crosses: a stem
                // that arrives at a node's middle and a branch that leaves there are one
                // run of ink.
                for (const node of document.nodes)
                {
                    if (node !== frame && node.x >= box.x0 - thickness - 2 && node.x <= frame.x - 6 * glyphHeight && level >= node.y0 - thickness && level <= node.y1 + thickness && (source === null || node.x > source.x))
                    {
                        source = node;
                    }
                }
            }

            if (source === null || findPieceRoot(source) === findPieceRoot(frame))
            {
                continue;
            }

            let taken = false;

            for (const other of document.tips)
            {
                taken = taken || (other.parent === source.id && Math.abs(other.y - tip.y) <= thickness + 2);
            }

            for (const other of document.nodes)
            {
                taken = taken || (other.parent === source.id && Math.abs((other.attachY ?? (other.y0 + other.y1) / 2) - tip.y) <= thickness + 2);
            }

            if (taken)
            {
                continue;
            }

            frame.children.splice(frame.children.indexOf(tip.id), 1);
            source.children.push(tip.id);
            tip.parent = source.id;
            sortChildren(document, source);
        }
    }

    // A tree whose root line is the frame of the figure: the line along the image's edge
    // spans the figure and is dropped as a frame, and a branch that leaves it beside the
    // tree's own stem has nothing to hang from. Where the root's stem and one other
    // branch both begin on a line of ink at the left edge that runs from the one to the
    // other, that stretch of the line is the root, with the branch's end as a tip (Pol
    // 2020, Plateosaurus, sister to all the rest).
    if (slantedTrace === null && document.root !== null)
    {
        let root: TreeNode | null = null;

        for (const node of document.nodes)
        {
            root = node.id === document.root ? node : root;
        }

        const margin = Math.max(4, Math.round(0.02 * image.width));
        let stem: Box | null = null;
        const loose = new Array<Box>();

        for (const horizontal of horizontals)
        {
            const { box } = horizontal;
            const level = (box.y0 + box.y1) / 2;

            if (root === null || box.x0 > margin)
            {
                continue;
            }

            if (Math.abs(box.x1 - root.x) <= thickness + 2 && level >= root.y0 - thickness && level <= root.y1 + thickness)
            {
                stem = box;
                continue;
            }

            // The branch begins left of the root node's own line, be it by a pixel or two:
            // one that begins at that line is the node's (Carr 2010, whose root stands
            // fifteen pixels in, with a long branch of its own).
            if (box.x0 > root.x - thickness / 2 - 2)
            {
                continue;
            }

            let ended = false;

            for (const tip of document.tips)
            {
                ended = ended || (Math.abs(tip.x - box.x1) <= thickness + 2 && Math.abs(tip.y - level) <= thickness + 2);
            }

            for (const node of document.nodes)
            {
                ended = ended || (Math.abs(node.x - box.x1) <= thickness + 2 && level >= node.y0 - thickness && level <= node.y1 + thickness);
            }

            // A branch, not a rule of a chart: it stops well short of the far edge.
            if (!ended && box.x1 - box.x0 >= 4 * glyphHeight && box.x1 <= 0.8 * image.width && Math.abs(level - (root.y0 + root.y1) / 2) <= 12 * glyphHeight)
            {
                loose.push(box);
            }
        }

        if (root !== null && stem !== null && loose.length === 1)
        {
            const branch = loose[0];
            const from = Math.round(Math.min((stem.y0 + stem.y1) / 2, (branch.y0 + branch.y1) / 2));
            const to = Math.round(Math.max((stem.y0 + stem.y1) / 2, (branch.y0 + branch.y1) / 2));
            let joined = true;

            for (let y = from; y <= to && joined; y++)
            {
                let inked = false;

                for (let x = 0; x <= Math.max(stem.x0, branch.x0) + thickness && !inked; x++)
                {
                    inked = lineInk.data[y * lineInk.width + x] === 1;
                }

                joined = inked;
            }

            if (joined)
            {
                const tip: Tip = { id: createId(document, "t"), x: branch.x1, y: (branch.y0 + branch.y1) / 2, parent: null, textLine: null, label: null, match: null, source: "traced", age: null };
                const base: TreeNode = {
                    id: createId(document, "n"),
                    x: Math.min(stem.x0, branch.x0),
                    y0: from,
                    y1: to,
                    attachY: null,
                    parent: null,
                    children: (branch.y0 + branch.y1) / 2 < (stem.y0 + stem.y1) / 2 ? [tip.id, root.id] : [root.id, tip.id],
                    textLine: null,
                    label: null,
                    source: "traced",
                    age: null,
                };

                tip.parent = base.id;
                root.parent = base.id;
                root.attachY = (stem.y0 + stem.y1) / 2;
                document.tips.push(tip);
                document.nodes.push(base);
                document.root = base.id;
                document.qc.push({ severity: "info", code: "edge-root-read", message: "the tree's root line lies on the image's edge; a branch that leaves it beside the tree's stem was read as the root's other child", subject: null });
            }
        }
    }

    // A row that began with the solid bar of its tip's range begins at its letters.
    document.qc.push(...cutRowsPastBlocks(document, textInk));
    // And one that took in its tip's node and branch begins after the tip.
    document.qc.push(...cutRowsAtOwnBranches(document, textInk));
    // And a tall row that holds a tip's name with a clade's name beside it is parted.
    document.qc.push(...partTallRowsAtTips(document, textInk));
    // And one that begins with a node's age set over the start of the name.
    document.qc.push(...joinNamesUnderAges(document));
    assignLabels(document);
    // A name of two letters, where the paper's list holds one.
    pairShortNames(document, names);

    // A range bar too pale to be ink stands between a branch's end and its name.
    if (slantedTrace === null)
    {
        document.qc.push(...carryTipsThroughBars(document, image));
    }

    // A label left without a tip beside the end of an elbow gives away a second tip there.
    if (slantedTrace === null)
    {
        document.qc.push(...recoverElbowTips(document));
        document.qc.push(...joinWrappedBranches(document));
        document.qc.push(...joinInterruptedBranches(document));
    }

    // A clade's name printed on the box or band that shades it. A slanted figure's rows are
    // measured in turned frames, which the region search does not follow.
    if (slantedTrace === null)
    {
        assignBoxedNames(document, image);
    }

    // A slanted tree's spurs were pruned on the skeleton, and its labels pair less surely
    // (slanted text, tips at every depth), so an unlabelled tip is not debris there.
    if (slantedTrace === null && parameters.dropDebris)
    {
        removeDebrisTips(document, 3 * glyphHeight, glyphHeight);
    }

    // Clade brackets, axes and legends trace into small pieces beside the tree; they go now,
    // before any label of theirs is read.
    document.qc.push(...pruneDecorations(document));

    // A name left without a tip beside a node's line, with only the mark of its range
    // between. After the decorations go: a piece beside the tree may have held the name.
    if (slantedTrace === null)
    {
        document.qc.push(...recoverStubTips(document, image));
        document.qc.push(...recoverSisterStubTips(document, image));
        document.qc.push(...recoverRoundedEndTips(document, image));
        document.qc.push(...splitLadderNodes(document, image));
        const leveled = pairLevelNames(document, textInk, lineArtMask);

        document.qc.push(...leveled);
        document.qc.push(...(leveled.length === 0 ? pairStackedNames(document, textInk, lineArtMask) : []));
    }

    if (chooseRoot(document))
    {
        document.qc.push({ severity: "info", code: "root-changed", message: `the main tree is now ${document.root ?? ""}, the piece with the most tips once debris and decorations were removed`, subject: document.root });
    }

    recordLap("assign");

    // The profile is measured before labels are read, since reading them uses it (how far to
    // condense the crops); the parts that the read text can change are measured again after.
    document.profile = measureProfile({ image, tintImage, textInk, lineInk, glyphMask, glyphHeight, thickness, fragmented, widened, bridgedGaps, document });
    document.profile.orientation = orientation;

    if (slantedTrace !== null)
    {
        document.profile.layout = "slanted";
        document.profile.confidence.layout = 1;
    }

    applyProfileOverrides(document.profile, parameters.profileOverrides);
    // When the tips end on one line, a label row at that line with no tip is a missed branch;
    // it is looked for in the line ink and added before labels are read.
    document.qc.push(...recoverAlignedTips(document, lineInk, thickness, minHorizontalRun));
    document.qc.push(...(slantedTrace === null ? recoverDiscTips(document, image) : []));
    document.qc.push(...(slantedTrace === null ? joinLooseSisterTips(document) : []));
    document.qc.push(...(slantedTrace === null ? recoverMiddleTips(document, image) : []));
    document.qc.push(...dropAxisTips(document, glyphHeight));

    // Short names centered in a column of names, far along their tips' levels.
    if (slantedTrace === null)
    {
        const centered = pairCenteredNames(document);

        if (centered > 0)
        {
            document.qc.push({ severity: "info", code: "centered-names-paired", message: `${centered} tip(s) with no name were paired with a name further along their level, in the column of the names`, subject: null });
        }
    }

    if (slantedTrace !== null)
    {
        document.qc.push(...dropTipsBehindLine(document, glyphHeight));
    }

    recordLap("profile");

    if (options.ocr)
    {
        // Slanted names that had passed for line art stay in the image that is read.
        const erased = paintMask(gray, slanted === null ? lineArtMask : subtractMask(lineArtMask, slanted.lettering), 255);
        // Large letters need no upscaling for Tesseract and cost it time in proportion to their
        // area, so the scale brings letters to about the target height and no further.
        const ocrScale = Math.min(parameters.ocrScale, Math.max(1, parameters.ocrGlyphTarget / glyphHeight));
        await readLabels(document, erased, options.ocr, ocrScale, names, knownNames, progress, knownClades);

        const cladeNames = restoreCladeNames(document, names.length > 0);

        if (cladeNames > 0)
        {
            document.qc.push({ severity: "info", code: "clade-names-restored", message: `${cladeNames} clade name(s) printed against a node, taken for tips, were given to their nodes`, subject: null });
        }

        // A slanted figure's leader lines to bracketed numbers run the tips' way and read as
        // numbers; they are debris whatever their length.
        removeNumericDebrisTips(document, slantedTrace === null ? 3 * glyphHeight : Infinity, slantedTrace === null && parameters.dropDebris ? 3 * glyphHeight : 0);

        // Reading the labels can turn a piece's tips into debris, and says which piece is the
        // tree; the main tree is chosen again, by named tips first.
        if (chooseRoot(document, true))
        {
            document.qc.push({ severity: "info", code: "root-changed", message: `the main tree is now ${document.root ?? ""}, the piece with the most tips once labels were read`, subject: document.root });
        }

        assignLeftoverNames(document, names);

        // The two lines of a framed range box, each traced to a tip of its own.
        document.qc.push(...(slantedTrace === null ? joinFrameEdgeTips(document, image) : []));
        measureTextMarks(document.profile, document, textInk, glyphHeight);

        if (document.profile.timeScaled.axis !== null)
        {
            document.profile.timeScaled.calibration = await calibrateAxis(document, textInk, gray, options.ocr, glyphHeight, thickness);

            if (document.profile.timeScaled.calibration !== null)
            {
                document.qc.push(...assignAges(document, document.profile.timeScaled.calibration));
            }
        }

        recordLap("ocr");
    }

    document.qc.push(...checkTipAlignment(document));

    // A phylogram with no readable axis still says something by its branch lengths; they are
    // written in pixels.
    if (document.profile.timeScaled.calibration === null && !document.profile.tipAlignment.aligned && slantedTrace === null && document.root !== null)
    {
        const assigned = assignPixelLengths(document);

        if (assigned > 0)
        {
            document.qc.push({ severity: "info", code: "branch-lengths-pixels", message: `tips are not aligned and no time axis was read, so the ${assigned} branch length(s) are written in pixels`, subject: null });
        }
    }

    document.qc.push(...dropLooseTips(document));
    runQualityChecks(document);

    // The checks about loose pieces are made again now that every step has had its say.
    refreshDisconnectedIssues(document);

    // And the reading as a whole is judged, first in the list.
    const doubt = assessReading(document, names.length > 0, options.ocr !== undefined && options.ocr !== null);

    if (doubt !== null)
    {
        document.qc.unshift(doubt);
    }

    if (region !== null)
    {
        translateDocument(document, region.x0, region.y0);
    }

    recordStep("finish");

    return { document, orientationFind };
}
