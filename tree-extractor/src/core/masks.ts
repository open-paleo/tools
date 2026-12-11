/**
 * The masks of ink the pipeline reads a figure from, what is cut out of them, and the
 * height of the figure's type measured on them.
 */

import type { Box, GrayImage, Mask, RgbaImage, TextLine, Tip } from "./types.ts";
import type { SlantedLabels } from "./slant.ts";
import { bridgeUnderLettering, bridgeUnderShapes, createColoredMask, keepColoredLines, findFatShapes, findOffColorLines, keepSmallShapes, splitColoredInk } from "./markers.ts";
import { applyHysteresis, closeMask, invertMask, compareNumbers, convertToGray, createDarkMask, createDirectionalRunMask, createLongRunMask, dilate, erode, estimateBackground, estimateLineThickness, keepComponentsTouching, subtractMask, unionMask, createMaskFromComponents, findConnectedComponents, keepComponentsWithin, transposeMask } from "./raster.ts";
import { detectTextLines } from "./text-lines.ts";
import { clampBox, cropImage, mapPointToFrame } from "./geometry.ts";
import type { Parameters, StepRecorder } from "./parameters.ts";

/**
 * Least half-breadth, in pixels, of the widest ink the background estimate looks past.
 */
const backgroundRadius = 5;

/**
 * Gray levels by which faint ink must be darker than its background.
 */
const faintContrast = 12;

/**
 * Intermediate rasters shared by the pipeline and by diagnostics.
 */
export type PreparedMasks = {
    /**
     * Luminance image.
     */
    gray: GrayImage;

    /**
     * Dark pixels at the text threshold.
     */
    textInk: Mask;

    /**
     * The text ink as the segment extractor measures run thickness on it: widened with all
     * the faint ink, pale fills included.
     */
    runInk: Mask;

    /**
     * Dark neutral pixels at the line threshold, mended, with glyphs removed.
     */
    lineInk: Mask;

    /**
     * Glyph pixels from the rough text pass.
     */
    glyphMask: Mask;

    /**
     * Fat colored shapes: range ovals, markers and fills, kept out of the line ink.
     */
    markers: Mask;

    /**
     * Fat shapes in any tint, however pale: the light green and pink range bars of a time tree
     * are too light for the ink masks and too neutral for the colored one, yet a branch ends at
     * one and its label lies beyond it.
     */
    paleMarkers: Mask;

    /**
     * Ink known for line in a figure with thick colored branches: the colored lines, the
     * stretches drawn back under lettering, and dark ink as thick as the colored lines; null
     * in any other figure.
     */
    knownLines: Mask | null;

    /**
     * Whether the strict text threshold broke letters into fragments.
     */
    fragmented: boolean;

    /**
     * Whether the text ink was widened by hysteresis.
     */
    widened: boolean;

    /**
     * Glyph height from the rough text pass.
     */
    glyphHeight: number;

    /**
     * Text lines from the rough pass, used to reject line art that lies inside a row of text.
     */
    roughLines: Array<TextLine>;

    /**
     * Whether the rows were taken to stand far apart: as asked, or because the printed
     * height showed the row spacing had raised the letter height wrongly.
     */
    rowsFarApart: boolean;
};

/**
 * Builds the masks the tracer works from.
 *
 * @param image - Decoded RGBA image.
 * @param parameters - Thresholds.
 * @param rowsFarApart - Whether the labels are known to stand far apart, so that their
 *   spacing sets no floor for the letter height.
 * @param keepRows - Whether the floor the row spacing sets on the letter height is dropped
 *   where it loses the rows; not for a slanted figure, whose level frame has no rows to keep.
 * @param recordStep - Called at the end of each part with its name, for measuring; or null.
 * @returns The masks and the glyph height.
 */
export function prepareMasks(image: RgbaImage, parameters: Parameters, rowsFarApart = false, keepRows = false, recordStep: StepRecorder | null = null): PreparedMasks
{
    function mark(step: string): void
    {
        if (recordStep !== null)
        {
            recordStep(step);
        }
    }

    const gray = convertToGray(image);
    let textInk = createDarkMask(image, parameters.inkThreshold, false, parameters.maxChroma);
    // Lines drawn in color join the line ink; colored markers and fills stay out of it and are
    // kept aside, since a tip's branch may end at one and its label lie beyond it.
    // Branches drawn in color can be thicker than a marker radius (Wu 2015's ten-pixel subgenus
    // branches), and would then pass for markers; the colored ink's own line thickness sets the
    // radius that tells a marker from a line.
    const properThickness = estimateLineThickness(createColoredMask(image, parameters.coloredThreshold, parameters.coloredMinChroma));
    // A figure may draw its thick colored branches only in colors the main rule leaves out: a
    // vivid light green, and dark greens of little chroma (Pei 2020, lines 9 pixels thick).
    // The thickness of the level stretches of ink of any color then stands in, when it is two
    // to three and a half marker radii: thicker, it is that of fills and bands. Of the long
    // level runs only, since the soft edges of lettering are colored ink too and outnumber
    // any line.
    // And of its upright stretches as well, which must be as thick: the bars of ranges in a
    // time tree are level stretches of color of just that thickness, and nothing upright
    // (Dieudonne 2026). Not where the main rule's ink is itself nearly thick enough: its own
    // measure is the better one (Cau 2018, 7 pixels).
    const anyColor = properThickness >= 1.5 * parameters.markerRadius ? null : createColoredMask(image, 240, 70);
    const levelThickness = anyColor === null ? 0 : estimateLineThickness(createDirectionalRunMask(anyColor, 40, true));
    const uprightThickness = anyColor === null ? 0 : estimateLineThickness(transposeMask(createDirectionalRunMask(anyColor, 40, false)));
    const thickAnyColor = levelThickness >= 2 * parameters.markerRadius && levelThickness <= 3.5 * parameters.markerRadius && Math.abs(uprightThickness - levelThickness) <= 2;
    const coloredThickness = thickAnyColor ? levelThickness : properThickness;
    const markerRadius = coloredThickness >= 2 * parameters.markerRadius ? Math.round(coloredThickness) + 1 : parameters.markerRadius;
    const colored = splitColoredInk(image, parameters.coloredThreshold, parameters.coloredMinChroma, markerRadius);
    // A colored ground is pale and fat all over, and is no marker: with it in the mask every
    // glyph lies on a marker that goes on all around, and a range bar before a label can no
    // longer be told from a letter on a panel (Foth 2017, drawn on yellow).
    const paleMarkers = dropGround(findFatShapes(createColoredMask(image, 235, 30), parameters.markerRadius));
    // Row boxes leave out glyphs lying on these, so a range bar beside a label neither starts
    // the row nor clips the branch that runs into it.
    const roughMarkers = unionMask(colored.fat, paleMarkers);
    // Of the thin colored ink only what is drawn as lines joins the line ink: an arrowhead
    // touching the tree is thin and colored too.
    const thickColor = coloredThickness >= 1.5 * parameters.markerRadius;
    // Where the colored lines are thick, black lettering printed on a colored or a gray line
    // hides the line; the stretches under the letters are drawn back first, or the pieces of
    // line between the letters are too short to count as line.
    const underLettering = thickColor ? bridgeUnderLettering(image, parameters.lineThreshold, parameters.maxChroma, coloredThickness) : null;
    const coloredLines = keepColoredLines(underLettering === null ? colored.thin : unionMask(colored.thin, underLettering), 6 * markerRadius);
    const darkInk = createDarkMask(image, parameters.lineThreshold, true, parameters.maxChroma);
    // Lines in a muted or a vivid light color join the line ink too, unless they run along a
    // filled shape: a range bar's darker edge is such a stroke (Wang 2025).
    const offColorStrokes = findOffColorLines(image, parameters.coloredThreshold, parameters.coloredMinChroma, markerRadius, colored.thin);
    // Where the figure's colored lines are themselves thick, a shape is filled only if it is
    // thicker still.
    const filled = markerRadius === parameters.markerRadius ? roughMarkers : unionMask(colored.fat, findFatShapes(createColoredMask(image, 235, 30), markerRadius));
    // Along it, not merely up to it: a tree drawn in such a color whose every branch ends at
    // a range bar touches a filled shape at each tip, and is one stroke (Dieudonne 2020). An
    // edge lies beside its bar for its whole length.
    const offColorLines = subtractMask(offColorStrokes, keepComponentsWithin(offColorStrokes, dilate(filled, 2), 0.3));
    // A small filled shape set on a branch, an icon that says where a clade lived, hides the
    // branch for its own width; the branch is carried under it as under an arrowhead (Arbour
    // 2015, a continent on each of two stems). Shapes up to a twelfth of the image's shorter
    // side: a larger one is a clade's box or a drawing.
    const icons = keepSmallShapes(unionMask(colored.fat, paleMarkers), Infinity, Math.round(Math.min(image.width, image.height) / 12));
    const underShapes = unionMask(bridgeUnderShapes(darkInk, subtractMask(colored.thin, coloredLines), 2), bridgeUnderShapes(darkInk, icons, 3, 6 * markerRadius));
    // A figure that draws its branches in thick color may draw some in a light one, yellow or
    // pink, too light to count as colored ink. Where the colored lines are thick, light
    // colored strokes of their thickness that join the tree are branches as well (Motta 2025,
    // a clade in green and two tips in yellow and pink).
    // Where the lines are thin, only a soft color of middling luminance is taken so: a green
    // or a blue neither dark nor vivid (Dieudonne 2020, a clade in a green of luminance 151).
    // The lighter tints are those of bands and boxes, whose edges are as thin as the lines.
    // And only a stroke twenty thicknesses long: a colored word or the bar of a collapsed
    // clade is a stroke of the right tone too (Gonzalez Riga 2018, Qiu 2025).
    const softThickness = Math.max(coloredThickness, estimateLineThickness(darkInk));
    const lightBranches = thickColor
        ? findLightBranches(image, unionMask(unionMask(darkInk, coloredLines), offColorLines), createColoredMask(image, parameters.coloredThreshold, parameters.coloredMinChroma), coloredThickness)
        : findLightBranches(image, unionMask(unionMask(darkInk, coloredLines), offColorLines), createColoredMask(image, parameters.coloredThreshold, parameters.coloredMinChroma), softThickness, softLuminance, 20 * softThickness);
    const tracedInk = unionMask(unionMask(darkInk, coloredLines), offColorLines);
    const drawnInk = underLettering === null ? tracedInk : unionMask(tracedInk, underLettering);
    const strongInk = unionMask(lightBranches === null ? drawnInk : unionMask(drawnInk, lightBranches), underShapes);

    // A rough text pass learns the glyph size and finds glyph pixels to keep out of the line art.
    // The runs stripped as line art must be longer than a letter stroke, so when the first pass
    // finds large glyphs the strip is scaled up and the pass repeated.
    mark("masks, color and ink");
    let stripHorizontal = parameters.glyphStripHorizontalRun;
    let stripVertical = parameters.glyphStripVerticalRun;
    let roughStrip = dilate(createLongRunMask(textInk, stripHorizontal, stripVertical), 1);
    let rough = detectTextLines(textInk, { lineArtMask: roughStrip, minY: parameters.textMinY, markerMask: roughMarkers, rowsFarApart, keepRows });

    for (let pass = 0; pass < 6 && (2.3 * rough.glyphHeight > stripHorizontal || 1.7 * rough.glyphHeight > stripVertical); pass++)
    {
        stripHorizontal = Math.max(stripHorizontal, Math.round(2.3 * rough.glyphHeight));
        stripVertical = Math.max(stripVertical, Math.round(1.7 * rough.glyphHeight));
        roughStrip = dilate(createLongRunMask(textInk, stripHorizontal, stripVertical), 1);
        rough = detectTextLines(textInk, { lineArtMask: roughStrip, minY: parameters.textMinY, markerMask: roughMarkers, rowsFarApart, keepRows });
    }

    // Bold type of middling size has no letter the first strip leaves whole: every stem and
    // every curve runs longer than it, the pass learns its height from the scraps, and the
    // strip never grows (Longrich 2010, bold italic names 35 pixels tall read as letters of
    // 12, and every name was line art). The figure's pieces of ink give the height without
    // a strip, and where that is well above what the pass found, the pass is run from it.
    mark("masks, rough text");
    const printedHeight = measureTypeHeight(image, null, parameters).median;
    mark("masks, type height");

    if (printedHeight >= 1.5 * rough.glyphHeight && (2.3 * printedHeight > stripHorizontal || 1.7 * printedHeight > stripVertical))
    {
        const seededHorizontal = Math.max(stripHorizontal, Math.round(2.3 * printedHeight));
        const seededVertical = Math.max(stripVertical, Math.round(1.7 * printedHeight));
        const seededStrip = dilate(createLongRunMask(textInk, seededHorizontal, seededVertical), 1);
        const seeded = detectTextLines(textInk, { lineArtMask: seededStrip, minY: parameters.textMinY, markerMask: roughMarkers, rowsFarApart, keepRows });

        if (seeded.glyphHeight >= 0.7 * printedHeight)
        {
            stripHorizontal = seededHorizontal;
            stripVertical = seededVertical;
            roughStrip = seededStrip;
            rough = seeded;
        }
    }

    // And the other way about. Rows that stand far apart look like one row broken in
    // pieces, and the pass raises its height to mend them; the strip then grows past every
    // branch of a small tree (Prieto-Marquez 2011, five names 22 pixels tall and 230 apart
    // read as letters of 105, and no level branch was a line). Where the printed height is
    // a quarter of what the pass found or under, the pass is run again taking the rows for
    // far apart, and stands if it then agrees with the printed height and loses no row.
    // Not at a third or a half: there the taller height is as often the right one (Novas
    // 2013, 67 against 22, lost four names of ten read so). And not on a slanted figure,
    // whose level frame has pieces of slanted names for rows (Turner 2012 figs. 1 and 5).
    let farApart = rowsFarApart;

    if (!rowsFarApart && keepRows && 4 * printedHeight <= rough.glyphHeight)
    {
        const seededHorizontal = Math.max(parameters.glyphStripHorizontalRun, Math.round(2.3 * printedHeight));
        const seededVertical = Math.max(parameters.glyphStripVerticalRun, Math.round(1.7 * printedHeight));
        const seededStrip = dilate(createLongRunMask(textInk, seededHorizontal, seededVertical), 1);
        const seeded = detectTextLines(textInk, { lineArtMask: seededStrip, minY: parameters.textMinY, markerMask: roughMarkers, rowsFarApart: true, keepRows });

        if (seeded.glyphHeight >= 0.7 * printedHeight && seeded.glyphHeight <= 1.5 * printedHeight && seeded.lines.length >= rough.lines.length)
        {
            stripHorizontal = seededHorizontal;
            stripVertical = seededVertical;
            roughStrip = seededStrip;
            rough = seeded;
            farApart = true;
        }
    }

    // A thin font breaks into fragments at the strict threshold, and very small text always
    // loses strokes to it. Fainter pixels that touch certain text ink then rejoin the strokes.
    // Bold text at normal sizes is left alone, since its halo would merge letters and rows.
    // A profile override settles the question either way.
    mark("masks, rough text");
    const fragmented = rough.fragmented;
    let widened = parameters.profileOverrides.widenText ?? (fragmented || rough.glyphHeight <= parameters.smallGlyphHeight);
    let runInk: Mask | null = null;

    if (widened)
    {
        const plainInk = textInk;
        const plainStrip = roughStrip;
        const plainRough = rough;
        // Only strokes may rejoin: a pale band or fill behind the labels is faint ink too, and
        // would flood into the text ink and dissolve every label standing on it (Longrich 2011).
        const faint = createDarkMask(image, parameters.inkThresholdWeak, false, parameters.maxChroma);
        // A fill is a fat piece of the faint ink, thicker than a stroke and at least six glyphs
        // one way, that is mostly not certain ink: a pale band, where a thick black bar, which
        // is fat and large too, is certain ink through and through.
        const unfilled = subtractMask(faint, findPaleFills(faint, textInk, Math.max(4, Math.round(rough.glyphHeight / 3)), 6 * rough.glyphHeight));
        // A band whose level lies at the weak threshold is faint in speckles, which no test
        // for a fill catches; they joined the letters standing on it into one blob, and each
        // label began where the band ended (Otero 2015: "anosaurus" for Jingshanosaurus). A
        // stroke is darker than what surrounds it, and a speckle of the band is not.
        const faintStrokes = keepDarkerThanSurround(unfilled, gray, estimateBackground(gray, Math.max(backgroundRadius, Math.round(rough.glyphHeight / 3))), faintContrast);
        // The extractor measures line width on this ink, and figures with thick range bars
        // have come to rely on what the unfiltered faint ink does to that measure (Naish 2022),
        // so it keeps the ink as it was.
        runInk = applyHysteresis(textInk, faint);
        textInk = applyHysteresis(textInk, faintStrokes);
        roughStrip = dilate(createLongRunMask(textInk, stripHorizontal, stripVertical), 1);
        rough = detectTextLines(textInk, { lineArtMask: roughStrip, minY: parameters.textMinY, markerMask: roughMarkers, rowsFarApart: farApart, keepRows });

        // Widening is meant to mend letters. Where it leaves fewer than half the rows the
        // plain ink gave, it has joined letters and rows instead, and the plain ink stands
        // (Longrich 2011: 46 rows of bold lettering became 3).
        if (parameters.profileOverrides.widenText === undefined && 2 * rough.lines.length < plainRough.lines.length)
        {
            textInk = plainInk;
            roughStrip = plainStrip;
            rough = plainRough;
            runInk = null;
            widened = false;
        }
    }

    mark("masks, widened text");
    const glyphHeight = rough.glyphHeight;

    // Strong ink minus glyphs, except that a glyph pixel on a long straight run of strong ink is a
    // branch or connector touching a label and stays. Faint (weak) ink then extends the strong
    // lines by hysteresis, but never near glyphs, whose compression halos would otherwise join
    // every label to its branch as one wide blob.
    // A short branch stub that joins a long vertical is protected too: it is shorter than any
    // glyph-safe run, but no letter reaches that far along one row while touching a line.
    const protectedLength = Math.round(1.5 * glyphHeight);
    const longInk = createLongRunMask(strongInk, protectedLength, protectedLength);
    const stubLength = Math.max(parameters.minHorizontalRun, Math.round(0.75 * glyphHeight));
    const stubInk = keepComponentsTouching(createDirectionalRunMask(strongInk, stubLength, true), longInk);
    // A short vertical that joins two lines is a node's vertical with two close children: no
    // taller than a letter l, it went with the glyphs, and the node with it (Alarcon-Munoz
    // 2023: Tethyshadros and Telmatosaurus, Rhinorex and Gryposaurus latidens).
    const rungInk = keepRungs(createDirectionalRunMask(strongInk, stubLength, false), unionMask(longInk, stubInk), Math.max(4, Math.round(stubLength / 2)));
    const protectedInk = unionMask(unionMask(longInk, stubInk), rungInk);
    const glyphZone = subtractMask(dilate(rough.glyphMask, 2), protectedInk);
    // A stretch of line drawn back under lettering lies among glyphs by its nature.
    // Known for line as well is dark ink as thick as the colored lines in level runs three
    // thicknesses long: a letter's stroke is a third as thick, and does not outlast being
    // worn away by half the thickness; the bar of a bold capital does, and is short.
    const thickRadius = Math.max(3, Math.floor((coloredThickness - 1) / 2));
    // A range bar is thicker than a line, and stops at its label as it always did.
    const barRadius = thickRadius + 1;
    const thickDark = subtractMask(dilate(erode(darkInk, thickRadius), thickRadius), dilate(erode(darkInk, barRadius), barRadius + 1));
    const knownLines = underLettering === null ? null : unionMask(unionMask(coloredLines, underLettering), createDirectionalRunMask(thickDark, Math.round(3 * coloredThickness), true));
    const strongLines = underLettering === null ? subtractMask(strongInk, glyphZone) : unionMask(subtractMask(strongInk, glyphZone), underLettering);
    const nearStrong = dilate(strongLines, parameters.weakReach);
    const weakCandidates = createDarkMask(image, parameters.lineThresholdWeak, true, parameters.weakMaxChroma);
    // Faint ink is darker than what surrounds it. A background band is at the weak level all
    // over, and taking the part of it that lies beside a line thickens every line that crosses
    // the band until close verticals run together (Rauhut 2019: a gray band at 184 down the
    // backbone).
    // The estimate must look past the figure's own lines: where they are thicker than its
    // reach, the middle of a line passes for background, and the soft edge beside it is then
    // no darker than its surround (Poropat 2014: lines twelve pixels thick lost their edge
    // column, and with it two tips whose stubs are barely longer than the line is thick).
    const reach = Math.max(backgroundRadius, Math.ceil(estimateLineThickness(strongLines) / 2) + 3);
    const faint = keepDarkerThanSurround(weakCandidates, gray, estimateBackground(gray, reach), faintContrast);
    const weakInk = subtractMask(subtractMask(faint, invertMask(nearStrong)), dilate(rough.glyphMask, 4));
    const lineInk = closeMask(applyHysteresis(strongLines, weakInk), parameters.closeRadius);

    return { gray, textInk, runInk: runInk ?? textInk, lineInk, glyphMask: rough.glyphMask, markers: colored.fat, paleMarkers, knownLines, fragmented, widened, glyphHeight, roughLines: rough.lines, rowsFarApart: farApart };
}

/**
 * Keeps the pixels of a mask that are darker than the background around them.
 *
 * @param mask - Candidate pixels.
 * @param gray - The image in gray.
 * @param background - The background level at each pixel.
 * @param contrast - Gray levels a pixel must lie below its background.
 * @returns The pixels that stand out.
 */
function keepDarkerThanSurround(mask: Mask, gray: GrayImage, background: GrayImage, contrast: number): Mask
{
    const data = new Uint8Array(mask.data.length);

    for (let index = 0; index < data.length; index++)
    {
        if (mask.data[index] !== 0 && gray.data[index] <= background.data[index] - contrast)
        {
            data[index] = 1;
        }
    }

    return { width: mask.width, height: mask.height, data };
}

/**
 * Paints the line art the trace used: the boxes of its segments. A box no broader than a line
 * or a bar is painted whole, so that a range bar goes with its branch. A box far broader than
 * the line it holds, a vertical that took in a whole column of a time chart, would take every
 * label under it out of the text (Perez-Pueyo 2019: a box 250 px wide down the figure), so
 * there only the ink that is not a glyph is painted.
 *
 * @param boxes - Boxes of the used segments and their stubs.
 * @param textInk - All dark ink.
 * @param glyphMask - Glyph pixels from the rough text pass.
 * @param thickness - Line thickness.
 * @returns The line art mask, before dilation.
 */
export function keepInkInBoxes(boxes: Array<Box>, textInk: Mask, glyphMask: Mask, thickness: number): Mask
{
    const { width, height } = textInk;
    const data = new Uint8Array(width * height);
    const broad = Math.max(40, 8 * thickness);

    for (const box of boxes)
    {
        const isBroad = Math.min(box.x1 - box.x0, box.y1 - box.y0) > broad;

        for (let y = Math.max(0, box.y0); y < Math.min(height, box.y1); y++)
        {
            for (let x = Math.max(0, box.x0); x < Math.min(width, box.x1); x++)
            {
                const index = y * width + x;

                if (!isBroad || (textInk.data[index] === 1 && glyphMask.data[index] === 0))
                {
                    data[index] = 1;
                }
            }
        }
    }

    return { width, height, data };
}

/**
 * Luminance below which a color of middling chroma is taken for a line's in a figure of thin
 * lines.
 */
const softLuminance = 165;

/**
 * Finds the branches drawn in a light color: straight strokes of a color too light to be
 * colored ink, about as thick as the figure's colored lines, that touch the ink already taken
 * for line. A filled box or a range bar is thicker; the rim of a pale band is thinner.
 *
 * @param image - Image.
 * @param lineInk - Ink already taken for line.
 * @param strong - Colored ink proper, dark enough to have been sorted into lines and fills.
 * @param thickness - Thickness of the figure's colored lines.
 * @param lightest - Luminance below which a color counts; 240 takes yellow and pink.
 * @param leastLength - Least extent of a stroke, in pixels.
 * @returns Mask of the light branches.
 */
function findLightBranches(image: RgbaImage, lineInk: Mask, strong: Mask, thickness: number, lightest = 240, leastLength = 0): Mask
{
    // Light, but a color: the tint of a clade's box or a band has a third of this chroma.
    // And lighter than colored ink proper, whose strokes and bars are sorted already.
    const light = subtractMask(subtractMask(createColoredMask(image, lightest, 70), strong), lineInk);
    const broad = Math.ceil(0.75 * thickness);
    // What an erosion by three quarters of the lines' thickness leaves is half again as thick
    // as they are: a bar or a fill.
    // The same of the color and the line ink together: a tinted panel with the tree drawn
    // on it is cut by the branches into strips no broader than a line, each straight and
    // touching the tree, and is solid with them (Ramirez-Velasco 2021, a clade's green box).
    const solid = unionMask(light, lineInk);
    const panel = dilate(erode(solid, 2 * broad), 2 * broad + 1);
    const strokes = subtractMask(subtractMask(light, dilate(erode(light, broad), broad + 1)), panel);
    // And what an erosion by a quarter of it removes whole is a rim.
    const cores = erode(strokes, Math.max(1, Math.floor(thickness / 4)));
    const joined = keepComponentsTouching(keepComponentsTouching(strokes, cores), dilate(lineInk, 2));
    const labeling = findConnectedComponents(joined);
    // A branch is straight: most of the stroke lies in level or upright runs six thicknesses
    // long. The cells of a colored chart cut up by its lettering, or the outline of a map, are
    // strokes of the right thickness that touch a line, and are not straight.
    const length = Math.round(6 * thickness);
    const straight = unionMask(createDirectionalRunMask(joined, length, true), createDirectionalRunMask(joined, length, false));
    const inRuns = new Array<number>(labeling.components.length).fill(0);

    for (let index = 0; index < straight.data.length; index++)
    {
        if (straight.data[index] === 1 && labeling.labels[index] > 0)
        {
            inRuns[labeling.labels[index] - 1]++;
        }
    }

    const kept = new Set<number>();

    for (let index = 0; index < labeling.components.length; index++)
    {
        const { box } = labeling.components[index];

        if (inRuns[index] >= 0.7 * labeling.components[index].area && Math.max(box.x1 - box.x0, box.y1 - box.y0) >= leastLength)
        {
            kept.add(index + 1);
        }
    }

    return createMaskFromComponents(labeling.labels, kept, light.width, light.height);
}

/**
 * Takes out of a mask the shapes that span most of the image: the ground the figure is drawn
 * on.
 *
 * @param mask - Fat shapes.
 * @returns The mask without shapes whose box covers more than half the image.
 */
function dropGround(mask: Mask): Mask
{
    const labeling = findConnectedComponents(mask);
    const kept = new Set<number>();

    for (let index = 0; index < labeling.components.length; index++)
    {
        const { box } = labeling.components[index];

        if (2 * (box.x1 - box.x0) * (box.y1 - box.y0) <= mask.width * mask.height)
        {
            kept.add(index + 1);
        }
    }

    return createMaskFromComponents(labeling.labels, kept, mask.width, mask.height);
}

/**
 * Keeps the short vertical runs that join two lines: pieces that meet protected ink, a long
 * line or a stub of one, at two places well apart along their length. A node's vertical with
 * two close children meets its children's branches at its ends, or its own stem partway
 * down and one branch at an end; a letter's stroke touches a line in one place at most.
 *
 * @param runs - Short vertical runs.
 * @param anchors - Long straight runs of ink and the stubs joined to them.
 * @param apart - Least distance between the two places.
 * @returns The runs that are rungs between two lines.
 */
function keepRungs(runs: Mask, anchors: Mask, apart: number): Mask
{
    const { width, height } = runs;
    const { components, labels } = findConnectedComponents(runs);
    const rungs = new Set<number>();

    function isAnchor(x: number, y: number): boolean
    {
        return x >= 0 && x < width && y >= 0 && y < height && anchors.data[y * width + x] === 1 && runs.data[y * width + x] === 0;
    }

    for (let index = 0; index < components.length; index++)
    {
        const { box } = components[index];
        let first = -1;
        let last = -1;

        // Beside the run on either side, row by row, and just past each end.
        for (let y = box.y0 - 2; y < box.y1 + 2; y++)
        {
            let met = false;
            const beyond = y < box.y0 || y >= box.y1;

            for (let x = box.x0 - 2; x < box.x1 + 2 && !met; x++)
            {
                met = (beyond || x < box.x0 || x >= box.x1) && isAnchor(x, y);
            }

            if (met)
            {
                first = first < 0 ? y : first;
                last = y;
            }
        }

        if (first >= 0 && last - first >= apart)
        {
            rungs.add(index + 1);
        }
    }

    return createMaskFromComponents(labels, rungs, width, height);
}

/**
 * Finds the pale fills in the faint ink: fat pieces at least a given size one way of which
 * less than half is certain ink.
 *
 * @param faint - Faint ink.
 * @param certain - Certain ink.
 * @param radius - Erosion radius that tells a fat piece from a stroke.
 * @param minSize - Smallest longer side of a fill.
 * @returns Mask of the fills.
 */
function findPaleFills(faint: Mask, certain: Mask, radius: number, minSize: number): Mask
{
    const fat = findFatShapes(faint, radius);
    const labeling = findConnectedComponents(fat);
    const certainArea = new Array<number>(labeling.components.length + 1).fill(0);

    for (let index = 0; index < fat.data.length; index++)
    {
        if (labeling.labels[index] > 0 && certain.data[index] === 1)
        {
            certainArea[labeling.labels[index]]++;
        }
    }

    const fills = new Set<number>();

    for (let index = 0; index < labeling.components.length; index++)
    {
        const component = labeling.components[index];
        const { box } = component;

        if (Math.max(box.x1 - box.x0, box.y1 - box.y0) >= minSize && certainArea[index + 1] < 0.5 * component.area)
        {
            fills.add(index + 1);
        }
    }

    return createMaskFromComponents(labeling.labels, fills, faint.width, faint.height);
}

/**
 * Letter heights of a figure, in pixels.
 */
type TypeHeights = {
    /** Median height. */
    median: number;
    /** Height that the tallest tenth of the letters reach. */
    tallest: number;
};

/**
 * Measures the median height of the letters of a figure: of the pieces of ink that are
 * neither specks nor long, flat or hollow, and no taller than a fifth of the figure's shorter
 * side.
 *
 * @param image - Image.
 * @param region - Region to be read, or null for the whole image.
 * @param parameters - Thresholds.
 * @returns The median height and the height the tallest tenth reach, or 0 with under twenty such pieces.
 */
export function measureTypeHeight(image: RgbaImage, region: Box | null, parameters: Parameters): TypeHeights
{
    const area = region === null ? null : clampBox(region, image.width, image.height);
    const read = area === null || area.x1 - area.x0 < 1 || area.y1 - area.y0 < 1 ? image : cropImage(image, area);
    const { components } = findConnectedComponents(createDarkMask(read, parameters.inkThreshold, false, parameters.maxChroma));
    const tallest = Math.min(read.width, read.height) / 5;
    const heights = new Array<number>();

    for (const component of components)
    {
        const width = component.box.x1 - component.box.x0;
        const height = component.box.y1 - component.box.y0;

        if (height >= 6 && height <= tallest && width <= 2.5 * height && 6 * width >= height && component.area >= 0.12 * width * height)
        {
            heights.push(height);
        }
    }

    if (heights.length < 20)
    {
        return { median: 0, tallest: 0 };
    }

    heights.sort(compareNumbers);

    return { median: heights[heights.length >> 1], tallest: heights[Math.floor(0.9 * heights.length)] };
}

/**
 * Clears boxes out of a mask.
 *
 * @param mask - Mask.
 * @param boxes - Boxes to clear.
 * @returns A copy without the ink in the boxes.
 */
export function blankMaskAreas(mask: Mask, boxes: Array<Box>): Mask
{
    const data = new Uint8Array(mask.data);

    for (const box of boxes)
    {
        for (let y = Math.max(0, box.y0); y < Math.min(mask.height, box.y1); y++)
        {
            for (let x = Math.max(0, box.x0); x < Math.min(mask.width, box.x1); x++)
            {
                data[y * mask.width + x] = 0;
            }
        }
    }

    return { width: mask.width, height: mask.height, data };
}

/**
 * Measures the longest run of ink down any one column of a box.
 *
 * @param mask - Mask.
 * @param box - Box.
 * @returns The run's length in pixels.
 */
export function measureLongestColumnRun(mask: Mask, box: Box): number
{
    let longest = 0;

    for (let x = Math.max(0, box.x0); x < Math.min(mask.width, box.x1); x++)
    {
        let run = 0;

        for (let y = Math.max(0, box.y0); y < Math.min(mask.height, box.y1); y++)
        {
            run = mask.data[y * mask.width + x] === 1 ? run + 1 : 0;
            longest = Math.max(longest, run);
        }
    }

    return longest;
}

/**
 * Counts the rows of a box that hold an unbroken stretch of ink longer than a limit.
 *
 * @param mask - Mask.
 * @param box - Box.
 * @param limit - Length a stretch must exceed.
 * @returns The number of such rows.
 */
export function countBroadRows(mask: Mask, box: Box, limit: number): number
{
    let rows = 0;

    for (let y = Math.max(0, box.y0); y < Math.min(mask.height, box.y1); y++)
    {
        let run = 0;
        let broad = false;

        for (let x = Math.max(0, box.x0); x < Math.min(mask.width, box.x1) && !broad; x++)
        {
            run = mask.data[y * mask.width + x] === 1 ? run + 1 : 0;
            broad = run > limit;
        }

        rows += broad ? 1 : 0;
    }

    return rows;
}

/**
 * Clears from a mask of shapes what lies inside the slanted rows of labels: the fat strokes
 * of bold letters are shapes like a tip's marker, and a tip moved through them ends in the
 * middle of a name (Arcucci 2003, five tips of a fan carried one to three letters into
 * their names, three names left with no tip).
 *
 * @param shapes - Mask of shapes, copied.
 * @param slanted - The slanted labels and their frame.
 * @returns The copy without the lettering.
 */
export function clearShapesInSlantedRows(shapes: Mask, slanted: SlantedLabels): Mask
{
    const cleared: Mask = { width: shapes.width, height: shapes.height, data: new Uint8Array(shapes.data) };
    const { zone, frame, lines } = slanted;

    for (let y = Math.max(0, zone.y0); y < Math.min(shapes.height, zone.y1); y++)
    {
        for (let x = Math.max(0, zone.x0); x < Math.min(shapes.width, zone.x1); x++)
        {
            if (cleared.data[y * shapes.width + x] === 0)
            {
                continue;
            }

            const point = mapPointToFrame(frame, x, y);

            for (const line of lines)
            {
                if (point.x >= line.box.x0 && point.x < line.box.x1 && point.y >= line.box.y0 && point.y < line.box.y1)
                {
                    cleared.data[y * shapes.width + x] = 0;
                    break;
                }
            }
        }
    }

    return cleared;
}

/**
 * Keeps the part of a mask from a little left of the tips' median column onward, and clears
 * the rest.
 *
 * @param mask - Mask, copied.
 * @param tips - Tips whose median column sets the line.
 * @param margin - How far left of the median to keep, in pixels.
 * @returns The clipped copy.
 */
export function keepShapesBeyond(mask: Mask, tips: Array<Tip>, margin: number): Mask
{
    const xs = new Array<number>();

    for (const tip of tips)
    {
        if (tip.parent !== null)
        {
            xs.push(tip.x);
        }
    }

    xs.sort(compareNumbers);
    const from = xs.length === 0 ? 0 : Math.max(0, Math.round(xs[Math.floor(xs.length / 2)] - margin));
    const data = new Uint8Array(mask.data);

    for (let y = 0; y < mask.height; y++)
    {
        data.fill(0, y * mask.width, y * mask.width + Math.min(from, mask.width));
    }

    return { width: mask.width, height: mask.height, data };
}
