/**
 * The lines of the tree found as segments: the line art made whole through discs, marks
 * and numbers, the segments taken from it, and what is no branch dropped from them.
 */

import type { Box, Mask, QcIssue, Segment } from "../types.ts";
import type { ChartStripFind } from "../markers.ts";
import { findBranchMarks, findMarkChains, findFatShapes, findNodeDiscs, joinThroughNumbers, keepSmallShapes, measureInkShare, paintCrosses, removeChartLines, removeChartStrips, removeFrameSegments } from "../markers.ts";
import { compareNumbers, createDarkMask, estimateLineThickness, unionMask, findConnectedComponents, transposeMask } from "../raster.ts";
import { extractSegments } from "../segments/extract.ts";
import { trimBranchesAtCorners } from "../segments/corners.ts";
import { findShortConnectors, splitJoggedVerticals } from "../segments/jogs.ts";
import { drawHollowBars, mergeHollowBars, findBarBranches } from "../segments/hollow-bars.ts";
import { dropCrossedRules, dropCrossingStrokes, dropInsets, findMarkerStubs } from "../segments/strays.ts";
import { straightenForks } from "../forks.ts";
import { blankMaskAreas, measureLongestColumnRun, countBroadRows } from "../masks.ts";
import { cutRowAtUpright, splitRowsAtLines, shrinkToLetters, climbsAcross } from "../rows/row-lines.ts";
import type { Parameters, StepRecorder } from "../parameters.ts";
import type { PreparedMasks } from "../masks.ts";
import type { PreparedImage } from "./prepare-image.ts";

/**
 * The segments of a figure, with the measures and finds the trace and the text need.
 */
export type FoundSegments = {
    /**
     * Thickness of the lines in pixels.
     */
    thickness: number;

    /**
     * Shortest run of ink that is a branch.
     */
    minHorizontalRun: number;

    /**
     * Discs on nodes too small to be told from letters by the text finder.
     */
    smallDiscs: Array<Box>;

    /**
     * Chains of marks along branches.
     */
    markChains: Array<Box>;

    /**
     * How far a label may stand from the end of its branch.
     */
    reach: number;

    /**
     * The rough rows of text the tracer ends branches at.
     */
    labelRows: Array<Box>;

    /**
     * The horizontal segments.
     */
    horizontals: Array<Segment>;

    /**
     * The vertical segments.
     */
    verticals: Array<Segment>;

    /**
     * How many gaps in lines were bridged.
     */
    bridgedGaps: number;

    /**
     * The strips of a time chart that were set aside, with its axis.
     */
    chartStrips: ChartStripFind;

    /**
     * Notes on what was dropped from the segments.
     */
    frameIssues: Array<QcIssue>;

    /**
     * The outlines of hollow bars read as one branch.
     */
    hollowOutlines: Array<Box>;

    /**
     * Identifiers of the short segments that join two nodes.
     */
    connectors: Set<string>;
};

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
 * What the search for segments works with.
 */
type SegmentSearch = {
    /**
     * The image made ready.
     */
    prepared: PreparedImage;

    /**
     * The masks of its ink.
     */
    masks: PreparedMasks;

    /**
     * The thresholds of the run.
     */
    parameters: Parameters;

    /**
     * Thickness of the lines in pixels.
     */
    thickness: number;

    /**
     * Shortest run of ink that is a branch.
     */
    minHorizontalRun: number;
};

/**
 * The line art made whole, and what was found on the way.
 */
type MendedLineArt = {
    /**
     * Discs on nodes too small to be told from letters by the text finder.
     */
    smallDiscs: Array<Box>;

    /**
     * All dark ink, fat shapes and lettering with it.
     */
    everyInk: Mask;

    /**
     * The line ink with the lines drawn through discs, marks and numbers.
     */
    lineArt: Mask;

    /**
     * The ink a run's thickness is judged on, mended in the same way.
     */
    inkForRuns: Mask;

    /**
     * Chains of marks along branches.
     */
    markChains: Array<Box>;

    /**
     * How many hollow bars were drawn as lines.
     */
    hollowDrawn: number;
};

/**
 * How thick the thickest lines are, and how short an upright may be.
 */
type RunMeasures = {
    /**
     * Thickness of the thickest lines in pixels.
     */
    thickest: number;

    /**
     * Shortest run of ink that is an upright.
     */
    minVerticalRun: number;
};

/**
 * The rough rows of text that lines are clipped at.
 */
type ClippingRows = {
    /**
     * The rows, widened by a glyph on each side.
     */
    textRows: Array<Box>;

    /**
     * The rows where their letters stand.
     */
    letterRows: Array<Box>;

    /**
     * The letters' rows, widened by a glyph on each side.
     */
    reachRows: Array<Box>;

    /**
     * The rows as found.
     */
    labelRows: Array<Box>;
};

/**
 * What was dropped from the segments as no part of the tree.
 */
type StrayFinds = {
    /**
     * The strips of a time chart that were set aside, with its axis.
     */
    chartStrips: ChartStripFind;

    /**
     * Notes on what was dropped.
     */
    frameIssues: Array<QcIssue>;

    /**
     * The outlines of hollow bars read as one branch.
     */
    hollowOutlines: Array<Box>;
};

/**
 * Makes the line art whole where discs, marks, numbers and hollow bars break the lines.
 * The rough rows that begin with a disc or a chain of marks are made to begin after it.
 *
 * @param search - What the search for segments works with.
 * @returns The mended inks and what was found.
 */
function mendLineArt(search: SegmentSearch): MendedLineArt
{
    const { image } = search.prepared;
    const { textInk, runInk, lineInk, glyphHeight, roughLines } = search.masks;
    const { parameters, thickness } = search;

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

    return { smallDiscs, everyInk, lineArt, inkForRuns, markChains, hollowDrawn };
}

/**
 * Measures the thickest lines and the shortest upright from a first pass of segments.
 *
 * @param search - What the search for segments works with.
 * @param lineArt - The mended line art.
 * @param probe - The level segments of the first pass.
 * @returns The two measures.
 */
function measureRuns(search: SegmentSearch, lineArt: Mask, probe: Array<Segment>): RunMeasures
{
    const { quarterTurns, boxed } = search.prepared;
    const { glyphHeight } = search.masks;
    const { parameters, thickness } = search;

    const thicknesses = new Array<number>();

    // Only long pieces count: a silhouette or a box is a blob of wide runs, not a thick line,
    // and would push the shortest vertical run past the figure's own node connectors.
    for (const segment of probe)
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

    return { thickest, minVerticalRun };
}

/**
 * Finds the rows of label text that line art is clipped out of.
 *
 * @param search - What the search for segments works with.
 * @param markChains - Chains of marks along branches.
 * @returns The rows.
 */
function findClippingRows(search: SegmentSearch, markChains: Array<Box>): ClippingRows
{
    const { textInk, lineInk, glyphMask, markers, paleMarkers, knownLines, glyphHeight, roughLines } = search.masks;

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

    return { textRows, letterRows, reachRows, labelRows };
}

/**
 * Keeps the verticals that are lines.
 *
 * @param allVerticals - The verticals as extracted.
 * @param lineArt - The mended line art.
 * @param thickness - Thickness of the lines in pixels.
 * @returns Those kept.
 */
function keepLineVerticals(allVerticals: Array<Segment>, lineArt: Mask, thickness: number): Array<Segment>
{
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

    return keptVerticals;
}

/**
 * Drops the upright strokes of bold lettering from the verticals.
 *
 * The upright strokes of a name printed large and bold are thick enough to be line
 * ink: short verticals near twice as broad as the drawing's lines, two or more of them
 * standing on one line and reaching one height, as letters do. Left in, a stroke of the
 * E of a clade's name beside a node was taken for the node's stem, and half of a tree
 * of 121 tips hung from the letter (Cau 2015). Broad short verticals taken out one by
 * one, without a second to match, cost 37 names over the gold figures: a node drawn
 * with a heavy bar is such a vertical too.
 *
 * @param verticals - The vertical segments; changed in place.
 * @param thickness - Thickness of the lines in pixels.
 * @param glyphHeight - Height of a letter in pixels.
 * @returns How many were dropped.
 */
function dropBoldStrokes(verticals: Array<Segment>, thickness: number, glyphHeight: number): number
{
    let boldStrokes = 0;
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

    return boldStrokes;
}

/**
 * Drops what is no part of the tree from the segments: frames, charts, insets, rules,
 * and strokes of lettering; and reads hollow bars and slanted forks as branches and nodes.
 *
 * @param search - What the search for segments works with.
 * @param horizontals - The horizontal segments; changed in place.
 * @param verticals - The vertical segments; changed in place.
 * @param hollowDrawn - How many hollow bars were drawn as lines already.
 * @returns What was dropped and found.
 */
function dropStrays(search: SegmentSearch, horizontals: Array<Segment>, verticals: Array<Segment>, hollowDrawn: number): StrayFinds
{
    const { image, slantedFigure } = search.prepared;
    const { textInk, lineInk, glyphHeight } = search.masks;
    const { parameters, thickness, minHorizontalRun } = search;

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

    const boldStrokes = slantedFigure ? 0 : dropBoldStrokes(verticals, thickness, glyphHeight);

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

    return { chartStrips, frameIssues, hollowOutlines };
}

/**
 * Adds the branches too short to be runs of line: connectors between close nodes, and
 * the pieces from a node into a bar.
 *
 * @param search - What the search for segments works with.
 * @param horizontals - The horizontal segments; added to in place.
 * @param verticals - The vertical segments.
 * @param jogConnectors - The connectors found where verticals jog.
 * @param inkForRuns - The fuller ink.
 * @param textRows - The rows of label text.
 * @returns Identifiers of the segments that join two nodes.
 */
function addShortBranches(search: SegmentSearch, horizontals: Array<Segment>, verticals: Array<Segment>, jogConnectors: Array<Segment>, inkForRuns: Mask, textRows: Array<Box>): Set<string>
{
    const { lineInk, markers, paleMarkers, glyphHeight } = search.masks;
    const { parameters, thickness, minHorizontalRun } = search;

    // Steps between successive nodes of a pectinate tree can be shorter than the shortest run
    // that counts as a line; the ink between two close verticals supplies the missing branch.
    const connectors = new Set<string>();

    for (const connector of jogConnectors)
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

    return connectors;
}

/**
 * Finds the segments of the tree's lines.
 *
 * @param prepared - The image made ready.
 * @param masks - The masks of its ink.
 * @param parameters - The thresholds of the run.
 * @param recordStep - Records the time a step took.
 * @returns The segments and what was measured on the way.
 */
export function findSegments(prepared: PreparedImage, masks: PreparedMasks, parameters: Parameters, recordStep: StepRecorder): FoundSegments
{
    const { squared } = prepared;
    const { lineInk, knownLines, glyphHeight } = masks;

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

    const search: SegmentSearch = { prepared, masks, parameters, thickness, minHorizontalRun };
    const { smallDiscs, everyInk, lineArt, inkForRuns, markChains, hollowDrawn } = mendLineArt(search);
    const probe = extractSegments(lineArt, minHorizontalRun, Number.MAX_SAFE_INTEGER);
    recordStep("segments, before");
    const { thickest, minVerticalRun } = measureRuns(search, lineArt, probe.horizontals);

    // A support label drawn over a branch with a white background box can hide up to its own
    // width of line; horizontal pieces are rejoined across that much, verticals across far less.
    const reach = Math.round(parameters.labelReach * glyphHeight);

    const { textRows, letterRows, reachRows, labelRows } = findClippingRows(search, markChains);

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
    const keptVerticals = keepLineVerticals(allVerticals, lineArt, thickness);

    // A branch run on to the vertical just behind the corner it turns begins at the corner.
    recordStep("segments, extract");
    trimBranchesAtCorners(horizontals, keptVerticals, thickness, glyphHeight);
    // Two nodes' verticals standing end to end, a line width apart, are one line with a jog.
    const jogs = splitJoggedVerticals(keptVerticals, horizontals, lineArt, thickness, Math.max(4, Math.round(glyphHeight / 2)), everyInk);
    const verticals = jogs.verticals;
    const { chartStrips, frameIssues, hollowOutlines } = dropStrays(search, horizontals, verticals, hollowDrawn);
    const connectors = addShortBranches(search, horizontals, verticals, jogs.connectors, inkForRuns, textRows);

    return { thickness, minHorizontalRun, smallDiscs, markChains, reach, labelRows, horizontals, verticals, bridgedGaps, chartStrips, frameIssues, hollowOutlines, connectors };
}
