/**
 * The pipeline's tunable thresholds and the options of a run.
 */

import type { Box, OcrEngine, ProfileOverrides, ProgressReporter } from "./types.ts";

/**
 * Tunable thresholds for the pipeline. Defaults suit figures around 1000 to 2500 pixels wide.
 */
export type Parameters = {
    /**
     * Luminance below which a pixel is certainly text ink.
     */
    inkThreshold: number;

    /**
     * Luminance below which a pixel is text ink if it touches certain text ink. Reconnects the
     * hairlines of thin fonts, which break into fragments at the strict threshold.
     */
    inkThresholdWeak: number;

    /**
     * Glyph height, in pixels, at or below which text counts as small and gets the weak text
     * threshold regardless of fragmentation.
     */
    smallGlyphHeight: number;

    /**
     * Luminance below which a pixel is line ink. Higher than the text threshold so that faint,
     * antialiased thin lines stay continuous.
     */
    lineThreshold: number;

    /**
     * Luminance below which a pixel may be line ink if it touches certain line ink. Bridges the
     * faint stretches that compression leaves in thin lines.
     */
    lineThresholdWeak: number;

    /**
     * Radius of the morphological close that mends broken thin lines.
     */
    closeRadius: number;

    /**
     * Largest RGB channel spread still treated as black rather than colored.
     */
    maxChroma: number;

    /**
     * Largest channel spread for weak line ink. Tighter than maxChroma because a faint stretch
     * of a black line is gray, while a pastel clade box can be nearly as light and nearly as
     * neutral.
     */
    weakMaxChroma: number;

    /**
     * How far, in pixels, weak ink may lie from certain line ink. A faint gap in a line is a
     * few pixels from certain ink on both sides; a pastel fill stretches far from any line and
     * must not be flooded.
     */
    weakReach: number;

    /**
     * Shortest horizontal run stripped before glyph detection.
     */
    glyphStripHorizontalRun: number;

    /**
     * Shortest vertical run stripped before glyph detection.
     */
    glyphStripVerticalRun: number;

    /**
     * Shortest horizontal run that counts as a branch.
     */
    minHorizontalRun: number;

    /**
     * Shortest vertical run that counts as a node connector. Raised automatically to clear the
     * thickness of the horizontals, so thick branches cannot read as short connectors.
     */
    minVerticalRun: number;

    /**
     * Attachment tolerance in pixels, or null to derive it from line thickness.
     */
    attachTolerance: number | null;

    /**
     * How far, in glyph heights, a branch end may sit from its vertical and still be joined.
     * Covers the gap a support label's white background box cuts into a line.
     */
    labelReach: number;

    /**
     * Upscaling factor for OCR crops.
     */
    ocrScale: number;

    /**
     * Glyph height in pixels that label crops are scaled towards before OCR; the scale never
     * exceeds ocrScale or drops under one.
     */
    ocrGlyphTarget: number;

    /**
     * Rows above this are ignored by text detection.
     */
    textMinY: number;

    /**
     * Luminance below which a colored pixel counts as dark enough to be a line or a marker.
     */
    coloredThreshold: number;

    /**
     * Chroma a dark pixel must exceed to count as colored ink; JPEG fringes along black lines
     * on tinted backgrounds stay below it.
     */
    coloredMinChroma: number;

    /**
     * Half-width of the erosion that tells a fat colored shape from a thin colored line.
     */
    markerRadius: number;

    /**
     * Whether to add the short connectors between close verticals of a pectinate tree.
     */
    shortConnectors: boolean;

    /**
     * Whether a tip's end moves through a solid shape or a colored marker it touches.
     */
    extendThroughShapes: boolean;

    /**
     * Share of a gap's columns that must hold ink before two collinear pieces are joined.
     */
    gapInkShare: number;

    /**
     * Whether to detect a tree drawn on its side and turn it ("auto"), to take the image as
     * it is ("none"), or to take the tree as standing a given way.
     */
    rotation: "auto" | "none" | "root-bottom" | "root-top";

    /**
     * Paint a cross through filled node discs so that the branches they cover connect.
     */
    nodeDiscs: boolean;

    /**
     * Raise the ink thresholds for a figure drawn in gray, so that its lines and letters count
     * as ink.
     */
    adaptiveInk: boolean;

    /**
     * Whether to drop a stage chart along the top or bottom edge before tracing.
     */
    chartStrips: boolean;

    /**
     * Whether tips extend through shapes in any pale tint, such as light range bars.
     */
    paleMarkers: boolean;

    /**
     * Read a slanted figure from the skeleton of its line art.
     */
    slantedTrees: boolean;

    /**
     * Drop short unlabelled tips as debris; off, they stay, for seeing what the trace found.
     */
    dropDebris: boolean;

    /**
     * Look for tip labels set at a slant and read them in a level frame.
     */
    slantedLabels: boolean;

    /**
     * Smallest label slant in degrees that gets a level frame.
     */
    minLabelSlant: number;

    /**
     * Profile values fixed by the caller instead of measured.
     */
    profileOverrides: ProfileOverrides;
};

/**
 * Default thresholds.
 */
export const defaultParameters: Parameters = {
    inkThreshold: 140,
    inkThresholdWeak: 200,
    smallGlyphHeight: 7,
    lineThreshold: 180,
    lineThresholdWeak: 230,
    closeRadius: 1,
    maxChroma: 40,
    weakMaxChroma: 40,
    weakReach: 3,
    glyphStripHorizontalRun: 28,
    glyphStripVerticalRun: 20,
    minHorizontalRun: 10,
    minVerticalRun: 6,
    attachTolerance: null,
    labelReach: 6,
    ocrScale: 3,
    ocrGlyphTarget: 45,
    textMinY: 0,
    coloredThreshold: 150,
    coloredMinChroma: 100,
    markerRadius: 4,
    shortConnectors: false,
    extendThroughShapes: true,
    gapInkShare: 0.4,
    rotation: "auto",
    nodeDiscs: true,
    adaptiveInk: true,
    chartStrips: true,
    paleMarkers: true,
    slantedTrees: true,
    dropDebris: true,
    slantedLabels: true,
    minLabelSlant: 6,
    profileOverrides: {},
};

/**
 * Notes that a step has ended, for measuring how long each takes.
 */
export type StepRecorder = (step: string) => void;

/**
 * Inputs to one extraction run.
 */
export type ExtractOptions = {
    /**
     * OCR engine, or null to skip label reading.
     */
    ocr: OcrEngine | null;

    /**
     * Closed list of names to match tip labels against; empty to skip matching.
     */
    names: Array<string>;

    /**
     * Known taxa of the whole data set, matched as a second tier after the names; empty to
     * skip.
     */
    knownNames?: Array<string>;

    /**
     * Known clades of the data set, for mending the spelling of clade names read at nodes, on
     * shaded boxes and at tips that are collapsed clades; empty to skip.
     */
    knownClades?: Array<string>;

    /**
     * Threshold overrides.
     */
    parameters: Partial<Parameters>;

    /**
     * Where the image came from, recorded in the document.
     */
    source: string | null;

    /**
     * Part of the image to analyze, or null for all of it. Results are reported in the full
     * image's coordinates either way.
     */
    region: Box | null;

    /**
     * Areas of the image to leave out: each is painted white before anything is read, so a
     * pie chart, a legend or a silhouette beside the tree leaves no ink to trace.
     */
    exclude?: Array<Box>;

    /**
     * Whether to look for pictures beside the tree and leave them out as well. False when
     * the caller has settled the areas to leave out: the ones the extractor found on an
     * earlier run, as a person has since moved or removed them.
     */
    findPictures?: boolean;

    /**
     * Whether the tree is drawn on a colored ground, which is then lifted to white before
     * anything is read. For the person to say: the extractor cannot tell such a ground from
     * colored boxes that are part of the figure.
     */
    liftColoredGround?: boolean;

    /**
     * Receives stage progress, or null.
     */
    progress: ProgressReporter | null;

    /**
     * Where the time each step takes is added up, in milliseconds by step name, over every
     * reading of the figure; for measuring. Left out, nothing is recorded.
     */
    stepTimings?: Record<string, number>;
};
