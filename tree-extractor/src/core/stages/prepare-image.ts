/**
 * The image made ready to read: grounds, pictures and marks taken out, the region cut
 * out and the tree turned root to the left.
 */

import type { Box, Orientation, QcIssue, RgbaImage } from "../types.ts";
import { detectOrientation } from "../orientation.ts";
import { rotateRgbaQuarter } from "../raster.ts";
import { eraseDottedLines, fillHatchedBars, joinDashedLines, joinDashedNests } from "../dots.ts";
import { eraseHatchedBand } from "../hatching.ts";
import { drawOutlinedBranches } from "../outlined.ts";
import { drawSquareMarkers } from "../tip-squares.ts";
import { eraseScaleRules } from "../rules.ts";
import { flattenWedges } from "../wedges.ts";
import { resolveNodeBoxes } from "../node-boxes/resolve.ts";
import { blankPictures, blankRenders, clearDarkGrounds, eraseTinyLettering, removeBranchMarks, flattenFlatGrounds, flattenGrayBands, invertDarkLabels, liftColoredGround } from "../grounds.ts";
import { clampBox, cropImage } from "../geometry.ts";
import { measureTypeHeight } from "../masks.ts";
import { adaptInkThresholds, isDrawnOnDark, blankAreas, invertImage } from "../figure-image.ts";
import { describeOrientation } from "../quality.ts";
import type { ExtractOptions, Parameters, StepRecorder } from "../parameters.ts";
import type { OrientationFind } from "../orientation.ts";
import type { GroundResult } from "../grounds.ts";
import type { NodeBoxResult } from "../node-boxes/resolve.ts";
import type { SquareMarkerResult } from "../tip-squares.ts";
import type { DashedLineResult } from "../dots.ts";

/**
 * A figure made ready to read, with what was found on the way.
 */
export type PreparedImage = {
    /**
     * The figure as it is read: turned, with its grounds and marks taken out.
     */
    image: RgbaImage;

    /**
     * The figure before its gray bands were flattened, when it had any.
     */
    tintImage: RgbaImage | undefined;

    /**
     * The whole image before it was cropped and turned.
     */
    sourceImage: RgbaImage;

    /**
     * The region to read, in the given frame, or null for the whole image.
     */
    sourceRegion: Box | null;

    /**
     * Which way the tree stands in the given image.
     */
    orientation: Orientation;

    /**
     * The orientation finder's evidence, or null when it was not asked.
     */
    orientationFind: OrientationFind | null;

    /**
     * When the orientation was looked for, for the timings.
     */
    orientationStarted: number;

    /**
     * Notes on what was taken out of the image and how it was turned.
     */
    orientationIssues: Array<QcIssue>;

    /**
     * Quarter turns the image was given.
     */
    quarterTurns: number;

    /**
     * Whether the tree is drawn with slanted branches.
     */
    slantedFigure: boolean;

    /**
     * The image without lettering far smaller than its type.
     */
    unnumbered: GroundResult;

    /**
     * The image with boxes and pies on nodes drawn as junctions.
     */
    boxed: NodeBoxResult;

    /**
     * The image without its pictures.
     */
    pictured: GroundResult;

    /**
     * The image with squares at the ends of branches drawn as ends.
     */
    squared: SquareMarkerResult;

    /**
     * The image with wedges drawn as lines.
     */
    flattened: DashedLineResult;
};

/**
 * Fewest wedges of collapsed clades for a figure's labels to be taken as standing far apart.
 */
export const wedgesForFarRows = 3;

/**
 * Makes an image ready to read.
 *
 * @param givenImage - Decoded RGBA image.
 * @param options - The options of the run.
 * @param parameters - The thresholds of the run; raised in place for a figure drawn in gray.
 * @param recordStep - Records the time a step took.
 * @returns The image and what was found on the way.
 */
export function prepareImage(givenImage: RgbaImage, options: Partial<ExtractOptions>, parameters: Parameters, recordStep: StepRecorder): PreparedImage
{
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

    return { image, tintImage, sourceImage, sourceRegion, orientation, orientationFind, orientationStarted, orientationIssues, quarterTurns, slantedFigure, unnumbered, boxed, pictured, squared, flattened };
}
