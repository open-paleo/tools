/**
 * What the stages after the trace share: the document, the masks and the measures.
 */

import type { Box, ExtractionDocument, GrayImage, Mask, Orientation, ProgressReporter, RgbaImage, Segment } from "../types.ts";
import type { ExtractOptions, Parameters, StepRecorder } from "../parameters.ts";
import type { SlantedLabels } from "../slant.ts";
import type { SlantedTrace } from "../slanted.ts";

/**
 * A figure whose tree was traced, with what the later stages read from it.
 */
export type TracedFigure = {
    /**
     * The extraction so far; the stages change it in place.
     */
    document: ExtractionDocument;

    /**
     * The thresholds of this run.
     */
    parameters: Parameters;

    /**
     * The options of this run.
     */
    options: Partial<ExtractOptions>;

    /**
     * The figure as it is read: turned, with its grounds and marks taken out.
     */
    image: RgbaImage;

    /**
     * The figure before its gray bands were flattened, when it had any.
     */
    tintImage: RgbaImage | undefined;

    /**
     * Which way the tree stands in the given image.
     */
    orientation: Orientation;

    /**
     * The region that was read, in the turned frame, or null for the whole figure.
     */
    region: Box | null;

    /**
     * The paper's list of names, or an empty list.
     */
    names: Array<string>;

    /**
     * Names known from elsewhere.
     */
    knownNames: Array<string>;

    /**
     * Clade names known from elsewhere.
     */
    knownClades: Array<string>;

    /**
     * Where progress is reported, or null.
     */
    progress: ProgressReporter | null;

    /**
     * The figure in gray.
     */
    gray: GrayImage;

    /**
     * Text ink, the lines with it.
     */
    textInk: Mask;

    /**
     * Line ink.
     */
    lineInk: Mask;

    /**
     * The pieces of ink that are glyphs by their size.
     */
    glyphMask: Mask;

    /**
     * Whether the letters came apart into pieces.
     */
    fragmented: boolean;

    /**
     * Whether the text ink was widened by hysteresis.
     */
    widened: boolean;

    /**
     * Height of the lettering in pixels.
     */
    glyphHeight: number;

    /**
     * Thickness of the lines in pixels.
     */
    thickness: number;

    /**
     * Shortest run of ink that is a branch.
     */
    minHorizontalRun: number;

    /**
     * The horizontal segments.
     */
    horizontals: Array<Segment>;

    /**
     * How many gaps in lines were bridged.
     */
    bridgedGaps: number;

    /**
     * The trace of a slanted tree, or null for a rectangular one.
     */
    slantedTrace: SlantedTrace | null;

    /**
     * The line art the trace used.
     */
    lineArtMask: Mask;

    /**
     * The slanted labels, or null when the labels are level.
     */
    slanted: SlantedLabels | null;

    /**
     * Records the time a stage took.
     */
    recordLap: StepRecorder;
};
