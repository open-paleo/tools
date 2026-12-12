/**
 * Nodes drawn as lettered boxes. A tree of ancestral ranges sets a colored square with a code
 * on every node and a colored bar with a code on every tip; the lines stop at their edges.
 */

import type { Box, RgbaImage } from "../types.ts";
import type { BoxLink, BoxSurvey, LetteredBox } from "./boxes.ts";
import { compareNumbers } from "../raster.ts";
import { darkest, darkestTinted, darkChroma, prepareSurveyInk } from "./survey-ink.ts";
import { surveyBoxes } from "./survey.ts";
import { LinePen } from "./line-pen.ts";

/**
 * Two pies that overlap on a slant, by their places in the survey.
 */
type PieStep = {
    /**
     * The pie nearer the root.
     */
    parent: number;

    /**
     * The pie further along, whose stem leaves the parent's upright.
     */
    child: number;

    /**
     * A branch met on the parent's rim that is the child's: it leaves the child's upright
     * where the parent hides it.
     */
    branch?: BoxLink;
};

/**
 * Whether what was met at a pie's top or foot is ink of another pie that lies over it
 * there: a stub of a pixel, well inside the other's rim.
 *
 * @param link - What was met at the pie's rim.
 * @param other - The other pie.
 * @param thickness - Thickness of the lines in pixels.
 * @returns True when it is.
 */
function isUnderPie(link: BoxLink, other: LetteredBox, thickness: number): boolean
{
    if (link.neighbor !== null || link.rim === undefined || link.dot !== undefined || link.run === undefined || link.run > 1)
    {
        return false;
    }

    const reach = (other.radius ?? (other.box.x1 - other.box.x0) / 2) - thickness;

    return Math.hypot(link.rim.x - (other.box.x0 + other.box.x1 - 1) / 2, link.rim.y - (other.box.y0 + other.box.y1 - 1) / 2) < reach;
}

/**
 * Finds the branch of a pie that is met on the rim of the pie above it. A pie set on its
 * node hides the top of the upright of a node a few pixels further along and lower down,
 * and that node's upper branch comes out from under the upper pie's rim. The upper pie has
 * a branch of its own above it; the lower pie has no line at its own top and no stem
 * from the left.
 *
 * @param upper - The pie above.
 * @param lower - The pie below, further along.
 * @param thickness - Thickness of the lines in pixels.
 * @returns The branch among the upper pie's links, or null.
 */
function findHiddenBranch(upper: LetteredBox, lower: LetteredBox, thickness: number): BoxLink | null
{
    const quarter = Math.round((lower.box.x1 - lower.box.x0) / 4);
    const lowerX = (lower.box.x0 + lower.box.x1 - 1) / 2;
    const lowerY = (lower.box.y0 + lower.box.y1 - 1) / 2;
    let highest = Infinity;

    for (const link of lower.links)
    {
        // A stem of its own from the left, and the lower pie hangs from another node than
        // the upper (Sallam 2018 fig. 3, the pies of 0.11 and 0.05).
        if (link.neighbor === null && (link.side === "left" || (link.side === "top" && Math.abs(link.at - lowerX) <= quarter)))
        {
            return null;
        }
    }

    for (const link of upper.links)
    {
        if (link.side === "top")
        {
            highest = Math.min(highest, upper.box.y0);
        }
        else if (link.side === "right")
        {
            highest = Math.min(highest, link.at);
        }
    }

    let found: BoxLink | null = null;
    let count = 0;

    for (const link of upper.links)
    {
        if (link.neighbor === null && link.side === "right" && link.rim !== undefined && link.at > highest + thickness && link.at < lowerY - thickness)
        {
            found = link;
            count++;
        }
    }

    return count === 1 ? found : null;
}

/**
 * Result of reading the lettered boxes of a figure.
 */
export type NodeBoxResult = {
    /**
     * The image with boxes replaced by lines; the given image when the figure has none.
     */
    image: RgbaImage;

    /**
     * Number of boxes read as nodes.
     */
    nodes: number;

    /**
     * Number of boxes read as the bars of tips.
     */
    bars: number;

    /**
     * Number of discs on nodes, pie charts and the like, read as junctions.
     */
    pies: number;

    /**
     * Length of the shortest upright drawn for a pie's node, or infinity with no pie: the
     * tracer must not take a shorter vertical than this for too short to be a node's.
     */
    shortestUpright: number;
};

/**
 * Finds the column a shoulder branch is to leave from. The disc is met by three lines
 * and no more: its stem through one side, one line through the middle of its top or its
 * foot, and the given line through the other of the two, off the middle and past it from
 * the stem. Drawn as met, the stem would cross the middle line's upright to reach this
 * one's.
 *
 * @param links - The lines that meet the disc.
 * @param link - The line at the top or the foot.
 * @param box - The disc's square.
 * @param aside - How far from the middle a line is for it to be off it.
 * @returns The x of the middle line, or null when the disc is not met so.
 */
function findTeeColumn(links: Array<BoxLink>, link: BoxLink, box: Box, aside: number): number | null
{
    const center = (box.x0 + box.x1 - 1) / 2;
    let stem: BoxLink | null = null;
    let other: BoxLink | null = null;

    if (links.length !== 3 || Math.abs(link.at - center) <= aside)
    {
        return null;
    }

    for (const candidate of links)
    {
        if (candidate === link)
        {
            continue;
        }

        if (candidate.neighbor !== null || candidate.dot !== undefined)
        {
            return null;
        }

        if (candidate.side === "left" || candidate.side === "right")
        {
            stem = candidate;
        }
        else if (candidate.side !== link.side)
        {
            other = candidate;
        }
    }

    if (stem === null || other === null || Math.abs(other.at - center) > aside)
    {
        return null;
    }

    return (stem.side === "left") === (link.at > other.at) ? other.at : null;
}

/**
 * Replaces the lettered boxes of a tree of ancestral ranges by lines: a box on a node becomes
 * the junction of the lines that meet it, and the bar of a tip becomes a branch through it.
 * The thin colored bars and bands behind the drawing are taken out with them. A figure with
 * few such boxes, or with boxes of several makes, is left as it is (Vila 2022 has twenty of
 * one height and twenty-one bars).
 *
 * @param image - The figure.
 * @returns The image, and how many boxes were read.
 */
export function resolveNodeBoxes(image: RgbaImage): NodeBoxResult
{
    const ink = prepareSurveyInk(image);
    const usual = resolveSurveyed(image, surveyBoxes(image, false, ink));

    if (usual.nodes > 0 || usual.pies > 0)
    {
        return usual;
    }

    return resolveSurveyed(image, surveyBoxes(image, true, ink));
}

/**
 * What a box on a figure is taken for.
 */
type BoxKind = "node" | "bar" | "other";

/**
 * The boxes and discs of a survey sorted into kinds, on a figure that has them on its nodes.
 */
type BoxClasses = {
    /**
     * The kind of each box.
     */
    kinds: Array<BoxKind>;

    /**
     * The link each bar is met at, or null.
     */
    chosen: Array<BoxLink | null>;

    /**
     * How many boxes stand on nodes.
     */
    nodes: number;

    /**
     * How many bars stand on tips.
     */
    bars: number;

    /**
     * How many pies stand on nodes.
     */
    pies: number;

    /**
     * Whether the figure sets boxes on its nodes and bars on its tips.
     */
    ranged: boolean;

    /**
     * Whether the figure sets pies on its nodes.
     */
    pied: boolean;
};

/**
 * Breadth of the rim painted out around a box or a disc, in pixels.
 */
const rim = 2;

/**
 * Sorts the boxes and discs of a survey into nodes, bars and the rest, and tells whether
 * the figure is of a kind that has them on its nodes.
 *
 * @param survey - What was found on the figure.
 * @returns The kinds, or null when the figure is of neither kind.
 */
function classifyBoxes(survey: BoxSurvey): BoxClasses | null
{
    const { boxes } = survey;
    const kinds = new Array<"node" | "bar" | "other">();

    // Boxes in a row of four or more, each against the next, are the cells of a chart.
    const group = new Array<number>();

    for (let index = 0; index < boxes.length; index++)
    {
        group.push(index);
    }

    function findGroup(index: number): number
    {
        let at = index;

        while (group[at] !== at)
        {
            at = group[at];
        }

        return at;
    }

    for (let index = 0; index < boxes.length; index++)
    {
        for (const link of boxes[index].links)
        {
            if (link.neighbor !== null)
            {
                group[findGroup(index)] = findGroup(link.neighbor);
            }
        }
    }

    const groupSizes = new Map<number, number>();

    for (let index = 0; index < boxes.length; index++)
    {
        groupSizes.set(findGroup(index), (groupSizes.get(findGroup(index)) ?? 0) + 1);
    }

    let nodes = 0;
    let bars = 0;
    let pies = 0;
    let junctions = 0;

    // Whether the lines that meet a disc are those of a node: an upright through it, met
    // at one place on its top and its bottom, or a stem at its left and two branches or
    // more leaving its right. A dot drawn on a branch has the branch through it, level,
    // and a picture has a fringe of many lines.
    function isJunction(links: Array<BoxLink>): boolean
    {
        let left = 0;
        let right = 0;
        let through = false;

        for (const first of links)
        {
            left += first.side === "left" ? 1 : 0;
            right += first.side === "right" ? 1 : 0;

            for (const second of links)
            {
                through = through || (first.side === "top" && second.side === "bottom" && Math.abs(first.at - second.at) <= 2 * survey.thickness);
            }
        }

        return links.length <= 6 && (through || (left >= 1 && right >= 2));
    }

    // A node's box is met by a line and by something more. A tip's bar is met once: by a
    // line, on any side but its far one, or by the box of its node.
    const chosen = new Array<BoxLink | null>();

    for (let index = 0; index < boxes.length; index++)
    {
        let lines = 0;

        for (const link of boxes[index].links)
        {
            lines += link.neighbor === null ? 1 : 0;
        }

        const charted = (groupSizes.get(findGroup(index)) ?? 0) >= 4;

        // A node's box is compact; a strip of a chart or a band with a name on it is long.
        const { box } = boxes[index];
        const compact = box.x1 - box.x0 <= 3 * (box.y1 - box.y0);

        // A pie on a node is met by two lines or more, on two sides or more: its stem and a
        // child at the least. A disc in a legend is met by none.
        if (boxes[index].round === true)
        {
            const sides = new Set<string>();

            for (const link of boxes[index].links)
            {
                sides.add(link.side);
            }

            // A line at the least; the pie it touches counts as the other thing met.
            kinds.push(lines >= 1 && boxes[index].links.length >= 2 && sides.size >= 2 ? "node" : "other");
            chosen.push(null);
            pies += kinds[index] === "node" ? 1 : 0;
            junctions += kinds[index] === "node" && isJunction(boxes[index].links) ? 1 : 0;

            continue;
        }

        kinds.push(!charted && compact && boxes[index].links.length >= 2 && lines >= 1 ? "node" : "other");
        chosen.push(null);
        nodes += kinds[index] === "node" ? 1 : 0;
    }

    for (let index = 0; index < boxes.length; index++)
    {
        const { links } = boxes[index];

        if (kinds[index] === "node" || boxes[index].round === true || (groupSizes.get(findGroup(index)) ?? 0) >= 4)
        {
            continue;
        }

        for (const link of links)
        {
            const usable = link.neighbor === null ? links.length === 1 && link.side !== "right" : kinds[link.neighbor] === "node" && boxes[link.neighbor].round !== true;

            chosen[index] = chosen[index] ?? (usable ? link : null);
        }

        if (chosen[index] !== null)
        {
            kinds[index] = "bar";
            bars++;
        }
    }

    // The figure is a tree of ranges when its nodes' boxes are of one make and its tips
    // are lettered too: five boxes or more that lines meet on two sides, four in five of
    // them of one height, and half as many bars on tips. Lettered boxes of other kinds are
    // common, in charts, legends and labels; without this test the step fired on 65 of 239
    // figures and cost 662 names.
    const heights = new Array<number>();

    for (let index = 0; index < boxes.length; index++)
    {
        const sides = new Set<string>();

        for (const link of boxes[index].links)
        {
            if (link.neighbor === null)
            {
                sides.add(link.side);
            }
        }

        if (kinds[index] === "node" && sides.size >= 2 && boxes[index].round !== true)
        {
            heights.push(boxes[index].box.y1 - boxes[index].box.y0);
        }
    }

    heights.sort(compareNumbers);

    const median = heights.length === 0 ? 0 : heights[Math.floor(heights.length / 2)];
    let alike = 0;

    for (const tall of heights)
    {
        alike += Math.abs(tall - median) <= 0.15 * median ? 1 : 0;
    }

    const ranged = heights.length >= 5 && 5 * alike >= 4 * heights.length && 2 * bars >= nodes;

    // Pies are a figure's convention too: five or more discs met as a node is, and those
    // at least half of the discs that lines meet at all. Measured without this, the step
    // took dots drawn on branches and round pictures for pies on five gold figures, and
    // cost 17 names (Rotatori 2026, Wang 2016, Carr 2010, Gomez 2024, Longrich 2024).
    const pied = junctions >= 5 && 2 * junctions >= pies;

    if (!ranged && !pied)
    {
        return null;
    }

    for (let index = 0; index < boxes.length; index++)
    {
        if (boxes[index].round === true ? !pied : !ranged)
        {
            kinds[index] = "other";
        }
    }

    nodes = ranged ? nodes : 0;
    bars = ranged ? bars : 0;
    pies = pied ? pies : 0;

    // Where a bar stands on a node's box and a line leaves the box's other side, the bar is
    // met at the line's place, so the two make one upright and not a step.
    for (let index = 0; index < boxes.length; index++)
    {
        const link = chosen[index];

        if (kinds[index] !== "bar" || link === null || link.neighbor === null || (link.side !== "top" && link.side !== "bottom"))
        {
            continue;
        }

        const bar = boxes[index].box;

        for (const other of boxes[link.neighbor].links)
        {
            if (other.neighbor === null && (other.side === "top" || other.side === "bottom") && other.at > bar.x0 + 2 && other.at < bar.x1 - 2)
            {
                for (const back of boxes[link.neighbor].links)
                {
                    back.at = back.neighbor === index ? other.at : back.at;
                }

                link.at = other.at;
            }
        }
    }

    return { kinds, chosen, nodes, bars, pies, ranged, pied };
}

/**
 * Paints out the bars and bands behind the drawing, and then the boxes and discs.
 *
 * @param pen - The pen; it draws on its copy of the image.
 * @param survey - What was found on the figure.
 * @param classes - The kinds of its boxes.
 */
function eraseBoxes(pen: LinePen, survey: BoxSurvey, classes: BoxClasses): void
{
    const { width, height, data } = pen;
    const { boxes } = survey;
    const { kinds, ranged, pied } = classes;

    // The bars and bands behind the drawing go first, then the boxes; the lines are drawn
    // last, over the white.
    const kept = new Uint8Array(width * height);

    for (const lettered of boxes)
    {
        for (let y = lettered.box.y0; y < lettered.box.y1; y++)
        {
            kept.fill(1, y * width + lettered.box.x0, y * width + lettered.box.x1);
        }
    }

    for (let index = 0; index < width * height; index++)
    {
        const offset = 4 * index;

        // On a figure with pies the plain bars behind the nodes go, and no more.
        if (!ranged)
        {
            if (pied && survey.plain[index] === 1)
            {
                data[offset] = 255;
                data[offset + 1] = 255;
                data[offset + 2] = 255;
                data[offset + 3] = 255;
            }
            else if (pied && 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2] < darkestTinted)
            {
                // A line that took its color from the bar it crossed is made black, as
                // the other lines are.
                data[offset] = 0;
                data[offset + 1] = 0;
                data[offset + 2] = 0;
            }

            continue;
        }

        if (survey.thin[index] === 1 && kept[index] === 0)
        {
            data[offset] = 255;
            data[offset + 1] = 255;
            data[offset + 2] = 255;
            data[offset + 3] = 255;
        }
        else if (0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2] < darkest)
        {
            // A line drawn over a colored bar takes some of its color; with the bar gone it
            // is a line like the rest, and is made black like them.
            const chroma = Math.max(data[offset], data[offset + 1], data[offset + 2]) - Math.min(data[offset], data[offset + 1], data[offset + 2]);

            if (chroma < darkChroma && kept[index] === 0)
            {
                data[offset] = 0;
                data[offset + 1] = 0;
                data[offset + 2] = 0;
            }
        }
    }

    for (let index = 0; index < boxes.length; index++)
    {
        if (kinds[index] !== "other" && boxes[index].round === true)
        {
            // A disc goes as a disc: the corners of its square hold other things.
            const { box } = boxes[index];
            const centerX = (box.x0 + box.x1 - 1) / 2;
            const centerY = (box.y0 + box.y1 - 1) / 2;
            const radius = (boxes[index].radius ?? Math.max(box.x1 - box.x0, box.y1 - box.y0) / 2) + rim;

            for (let y = Math.max(0, Math.floor(centerY - radius)); y <= Math.min(height - 1, Math.ceil(centerY + radius)); y++)
            {
                for (let x = Math.max(0, Math.floor(centerX - radius)); x <= Math.min(width - 1, Math.ceil(centerX + radius)); x++)
                {
                    if ((x - centerX) * (x - centerX) + (y - centerY) * (y - centerY) <= radius * radius)
                    {
                        pen.paint(x, y, x, y, 255);
                    }
                }
            }
        }
        else if (kinds[index] !== "other")
        {
            const { box } = boxes[index];

            pen.paint(box.x0 - rim, box.y0 - rim, box.x1 - 1 + rim, box.y1 - 1 + rim, 255);
        }
    }
}

/**
 * Joins two pies that touch one over the other into one upright, and finds those that
 * overlap on a slant: a step.
 *
 * @param survey - What was found on the figure.
 * @param pied - Whether the figure sets pies on its nodes.
 * @returns The steps.
 */
function pairTouchingPies(survey: BoxSurvey, pied: boolean): Array<PieStep>
{
    const { boxes } = survey;

    // Two pies one over the other, touching, are two nodes with no branch between: they
    // are drawn as one upright. The lines that leave their far ends, up from the upper and
    // down from the lower, stand a few pixels apart, and uprights a line's breadth apart
    // are joined by nothing the tracer takes for a branch. So the pair's upright is put in
    // the column of the shortest of those lines, and the others, where they are short
    // enough to follow to their end, are turned into it there (Sallam 2018, the pies of
    // 0.11 and 0.05: the stem of Saltasaurus and Neuquensaurus up from the first at 877,
    // the corner to the next node down from the second at 892, and the first two tips
    // left apart).
    const steps = new Array<PieStep>();

    for (let index = 0; index < boxes.length; index++)
    {
        const upper = boxes[index];
        const quarter = Math.round((upper.box.x1 - upper.box.x0) / 4);

        for (const touch of upper.round === true && pied ? upper.links : [])
        {
            if (touch.neighbor === null || touch.side !== "bottom" || boxes[touch.neighbor].round !== true)
            {
                continue;
            }

            const lower = boxes[touch.neighbor];
            const lines = new Array<BoxLink>();
            const aside = (lower.box.x0 + lower.box.x1) / 2 - (upper.box.x0 + upper.box.x1) / 2;

            // Two pies that overlap on a slant, one a quarter of a pie or more beside the
            // other, are no pair on one upright but a step: the one further along is the
            // child, and its stem leaves the other's upright at the child's own height
            // (Poole 2022 fig. 9, a pair of tips made a third child of the node before).
            if (!survey.small && Math.abs(aside) >= quarter)
            {
                steps.push(aside > 0 ? { parent: index, child: touch.neighbor } : { parent: touch.neighbor, child: index });

                continue;
            }

            // Nearly one over the other, the lower a line's breadth or more further along:
            // a branch that comes out from under the upper pie is the lower one's.
            const hidden = !survey.small && aside >= survey.thickness ? findHiddenBranch(upper, lower, survey.thickness) : null;

            if (hidden !== null)
            {
                steps.push({ parent: index, child: touch.neighbor, branch: hidden });

                continue;
            }

            for (const line of upper.links)
            {
                if (line.neighbor === null && line.side === "top" && line.run !== undefined && Math.abs(line.at - touch.at) <= quarter)
                {
                    lines.push(line);
                }
            }

            for (const line of lower.links)
            {
                if (line.neighbor === null && line.side === "bottom" && line.run !== undefined && Math.abs(line.at - touch.at) <= quarter)
                {
                    lines.push(line);
                }
            }

            let shortest: BoxLink | null = null;

            for (const line of lines)
            {
                shortest = shortest === null || (line.run as number) < (shortest.run as number) ? line : shortest;
            }

            if (shortest === null || lines.length < 2)
            {
                continue;
            }

            // Every line but the shortest must be one that can be turned: short, and ending
            // at a corner in the open. A line that ends on the next pie of a chain is that
            // pie's, and the pair is left as it was (Poole 2022 fig. 9, pies down a
            // staircase, a split lost with such a line turned away from its pie).
            let free = true;

            for (const line of lines)
            {
                if (line === shortest || line.at === shortest.at || line.rim === undefined)
                {
                    continue;
                }

                const endY = line.rim.y + (line.side === "top" ? -1 : 1) * (line.run as number);

                // A long line is left where it is: the stem of the pair, up from below.
                if ((line.run as number) > 1.5 * (upper.box.x1 - upper.box.x0) / 2)
                {
                    continue;
                }

                for (const disc of boxes)
                {
                    const reach = (disc.radius ?? (disc.box.x1 - disc.box.x0) / 2) + 8;

                    free = free && (disc.round !== true || disc === upper || disc === lower || Math.hypot(line.at - (disc.box.x0 + disc.box.x1 - 1) / 2, endY - (disc.box.y0 + disc.box.y1 - 1) / 2) > reach);
                }
            }

            if (!free)
            {
                continue;
            }

            for (const line of lines)
            {
                // And only a line well longer than the shortest: two stubs of a length, one
                // up and one down, are the two ends of a step in a staircase of pies, and
                // read as they stand (Poole 2022 fig. 9, two such pairs and two splits).
                if (line !== shortest && line.at !== shortest.at && line.rim !== undefined && (line.run as number) <= 1.5 * (upper.box.x1 - upper.box.x0) / 2 && (line.run as number) > 2 * (shortest.run as number))
                {
                    line.turn = { column: shortest.at, y: line.rim.y + (line.side === "top" ? -1 : 1) * (line.run as number) };
                }
            }

            for (const back of lower.links)
            {
                back.at = back.neighbor === index ? shortest.at : back.at;
            }

            touch.at = shortest.at;
        }
    }

    for (const step of steps)
    {
        for (const [own, other] of [[step.parent, step.child], [step.child, step.parent]])
        {
            for (let at = boxes[own].links.length - 1; at >= 0; at--)
            {
                if (boxes[own].links[at].neighbor === other || boxes[own].links[at] === step.branch || (step.branch !== undefined && own === step.parent && isUnderPie(boxes[own].links[at], boxes[other], survey.thickness)))
                {
                    boxes[own].links.splice(at, 1);
                }
            }
        }
    }

    return steps;
}

/**
 * Draws the outlined bars of a figure with pies as lines along their middles.
 *
 * @param pen - The pen; it draws on its copy of the image.
 * @param survey - What was found on the figure.
 * @param classes - The kinds of its boxes.
 */
function drawOutlinedBars(pen: LinePen, survey: BoxSurvey, classes: BoxClasses): void
{
    const { boxes } = survey;
    const { kinds, pied } = classes;

    // On a figure with pies an outlined bar is its tip's branch, drawn thick: it becomes a
    // line along its middle. Left as a bar it is a line or no line by how thick the
    // figure's other ink happens to be (Sallam 2018, bars of 24 pixels on lines of 3, read
    // as branches while a hatched band across the figure made the usual line look thick,
    // and five tips lost with the band taken out).
    for (const bar of pied ? survey.outlined : [])
    {
        const level = Math.round((bar.y0 + bar.y1 - 1) / 2);

        // A pie on the bar meets its outline twice or three times, above and below; those
        // are one branch, at the bar's middle, on the side where the bar runs on further.
        for (let index = 0; index < boxes.length; index++)
        {
            const lettered = boxes[index];

            if (lettered.round !== true || kinds[index] !== "node")
            {
                continue;
            }

            const further = bar.x1 - lettered.box.x1 >= lettered.box.x0 - bar.x0 ? "right" : "left";
            let met = false;

            // A line that comes down on the bar, or up to it, runs on to its middle.
            for (const link of lettered.links)
            {
                if (link.neighbor === null && link.rim !== undefined && (link.side === "top" || link.side === "bottom") && link.at >= bar.x0 && link.at <= bar.x1 && link.rim.y >= bar.y0 - 4 * survey.thickness && link.rim.y <= bar.y1 + 4 * survey.thickness)
                {
                    link.rim = { x: link.rim.x, y: level };
                }
            }

            for (let at = lettered.links.length - 1; at >= 0; at--)
            {
                const link = lettered.links[at];

                if (link.neighbor !== null || link.rim === undefined || (link.side !== "left" && link.side !== "right") || link.rim.x < bar.x0 - 4 || link.rim.x > bar.x1 + 4 || link.rim.y < bar.y0 - 3 || link.rim.y > bar.y1 + 3)
                {
                    continue;
                }

                if (link.side === further && !met)
                {
                    link.at = level;
                    link.rim = { x: link.rim.x, y: level };
                    met = true;
                }
                else
                {
                    lettered.links.splice(at, 1);
                }
            }
        }

        // With the rounded ends, which lie a little past the last place measured.
        pen.paint(bar.x0 - (bar.y1 - bar.y0), bar.y0 - 1, bar.x1 + (bar.y1 - bar.y0), bar.y1, 255);
        pen.drawAcross(bar.x0 - (bar.y1 - bar.y0), bar.x1 - 1, level);
    }
}

/**
 * Draws the lines of each node over its box or disc.
 *
 * @param pen - The pen; it draws on its copy of the image.
 * @param survey - What was found on the figure.
 * @param classes - The kinds of its boxes.
 */
function drawNodes(pen: LinePen, survey: BoxSurvey, classes: BoxClasses): void
{
    const { width } = pen;
    const { boxes } = survey;
    const { kinds, chosen } = classes;

    for (let index = 0; index < boxes.length; index++)
    {
        const { box, links } = boxes[index];
        const middle = Math.round((box.y0 + box.y1) / 2);

        if (kinds[index] === "bar")
        {
            // A branch through the bar to its far end, from where the line or the node's
            // box meets it.
            const link = chosen[index] as BoxLink;

            if (link.side === "left")
            {
                pen.drawAcross(box.x0 - rim - survey.thickness, box.x1 + rim, link.at);
            }
            else
            {
                pen.drawUpright(link.at, link.side === "top" ? box.y0 - rim - survey.thickness : middle, link.side === "top" ? middle : box.y1 + rim + survey.thickness);
                pen.drawAcross(link.at, box.x1 + rim, middle);
            }

            continue;
        }

        if (kinds[index] !== "node")
        {
            continue;
        }

        // The span of the node before is closed; a box's uprights are not counted.
        pen.closeSpan();
        pen.counted = boxes[index].round === true;
        pen.aside = survey.small ? width : Math.max(survey.thickness, Math.round((box.x1 - box.x0) / 4));

        // The uprights first: each line through the top or the bottom runs in to the
        // middle, and two at one place make one upright through the box.
        const uprights = new Array<number>();
        const met = new Array<BoxLink>();

        for (const link of links)
        {
            const other = link.neighbor;

            if (other === null || kinds[other] === "node" || (kinds[other] === "bar" && (chosen[other] as BoxLink).neighbor === index))
            {
                met.push(link);
            }
        }

        // On a ladder of nodes a few pixels apart, a small pie lies over its neighbors'
        // uprights as well as its own. (Only with small pies: tried on larger ones, it cost
        // Poole 2022 a third of its names, where two uprights run side by side.) Each upright that runs through, in at the top and out at the
        // bottom at one place, is told from the others by where it is: the pie is set on
        // its own node, so its own upright is the one nearest its middle. The others are
        // drawn straight through and joined to nothing here.
        const through = new Array<number>();

        for (const first of met)
        {
            for (const second of met)
            {
                if (survey.small && boxes[index].round === true && first.neighbor === null && second.neighbor === null && first.side === "top" && second.side === "bottom" && Math.abs(first.at - second.at) <= 2 * survey.thickness)
                {
                    through.push(Math.round((first.at + second.at) / 2));
                }
            }
        }

        if (through.length >= 2)
        {
            const center = (box.x0 + box.x1 - 1) / 2;
            let own = through[0];

            for (const x of through)
            {
                own = Math.abs(x - center) < Math.abs(own - center) ? x : own;
            }

            for (const x of through)
            {
                if (x !== own)
                {
                    pen.drawUpright(x, box.y0 - rim - survey.thickness, box.y1 + rim + survey.thickness);

                    for (let at = met.length - 1; at >= 0; at--)
                    {
                        if (met[at].neighbor === null && (met[at].side === "top" || met[at].side === "bottom") && Math.abs(met[at].at - x) <= 2 * survey.thickness)
                        {
                            met.splice(at, 1);
                        }
                    }
                }
            }
        }

        // The dots of tips that stand against the pie go first, each drawn below as a line
        // through to its far edge: a line that stopped at the dot was 50 pixels of stub
        // and a dot, and was read into the row of the name (Fanti 2015 fig. 22,
        // Histriasaurus).
        for (const link of met)
        {
            const dot = link.dot;

            if (dot === undefined || ((link.side === "top" || link.side === "bottom") && dot.toward === null))
            {
                continue;
            }

            const reach = Math.ceil(dot.breadth / 2) + 2;

            // With the stub that joined it to the pie, where there was one: left behind,
            // a piece of it a few pixels long stood before the name and was read into
            // its row, and the tip drawn beside it had no name (Fanti 2015 fig. 23,
            // Demandasaurus).
            if (dot.ink !== undefined)
            {
                pen.paint(dot.ink.x0 - 1, dot.ink.y0 - 1, dot.ink.x1, dot.ink.y1, 255);
            }

            for (let y = dot.y - reach; y <= dot.y + reach; y++)
            {
                const chord = Math.floor(Math.sqrt(Math.max(0, reach * reach - (y - dot.y) * (y - dot.y))));

                pen.paint(dot.x - chord, y, dot.x + chord, y, 255);
            }
        }

        for (const link of met)
        {
            if ((link.side === "top" || link.side === "bottom") && link.dot !== undefined && link.dot.toward !== null)
            {
                // A tip's dot under or over the pie, with its name beside it: its branch is
                // drawn as a corner, down to the dot's height and across to its far edge,
                // where the name begins. Left as an upright into the dot, the tip was the
                // end of a vertical with what the pie's clearing left of the dot before
                // its name (Fanti 2015 fig. 22, Dicraeosaurus).
                const { dot } = link;
                const end = dot.toward === "right" ? dot.x + Math.round(dot.breadth / 2) : dot.x - Math.round(dot.breadth / 2);

                pen.drawUpright(link.at, Math.min(middle, dot.y), Math.max(middle, dot.y));
                pen.drawAcross(Math.min(link.at, end), Math.max(link.at, end), dot.y);
                uprights.push(link.at);
            }
            else if ((link.side === "top" || link.side === "bottom") && link.turn !== undefined && link.rim !== undefined)
            {
                // A line turned into the upright of a pair of pies: its own stretch from
                // the rim to its end is taken out, and it is drawn up the pair's column
                // and across to where it ended.
                pen.paint(link.at - 2 * survey.thickness, Math.min(link.rim.y, link.turn.y) + (link.side === "top" ? 2 * survey.thickness : 0), link.at + 2 * survey.thickness, Math.max(link.rim.y, link.turn.y) - (link.side === "bottom" ? 2 * survey.thickness : 0), 255);
                pen.drawUpright(link.turn.column, Math.min(link.turn.y, middle), Math.max(link.turn.y, middle));
                pen.drawAcross(Math.min(link.turn.column, link.at), Math.max(link.turn.column, link.at), link.turn.y);
                uprights.push(link.turn.column);
            }
            else if ((link.side === "top" || link.side === "bottom") && link.rim !== undefined && boxes[index].round === true && !survey.small && findTeeColumn(met, link, box, pen.aside) !== null)
            {
                // A branch that leaves level from the far shoulder, on a pie whose other
                // branch leaves straight from the middle of its other end: the node's
                // upright is that other one's, run on to this branch's height, and the
                // branch leaves it there. With an upright of its own at the shoulder, the
                // stem ran through the first upright to reach the second, a tee the
                // tracer does not take (Sallam 2018, Saltasaurus over Neuquensaurus).
                const column = findTeeColumn(met, link, box, pen.aside) as number;

                pen.drawUpright(column, Math.min(link.rim.y, middle), Math.max(link.rim.y, middle));
                pen.drawAcross(Math.min(column, link.at), Math.max(column, link.at), link.rim.y);
                uprights.push(column);
            }
            else if (link.side === "top" || link.side === "bottom")
            {
                // From where the line was met: on a disc that is its rim, which on the
                // shoulder lies well inside the disc's square. Drawn from the square's
                // edge, an upright stood up past a branch that leaves level from the
                // shoulder, and its end was a tip (Fanti 2015 fig. 22, Europasaurus).
                const from = link.rim === undefined || boxes[index].round !== true ? box.y0 - rim - survey.thickness : link.rim.y - survey.thickness;
                const to = link.rim === undefined || boxes[index].round !== true ? box.y1 + rim + survey.thickness : link.rim.y + survey.thickness;

                pen.drawUpright(link.at, link.side === "top" ? Math.min(from, middle) : middle, link.side === "top" ? middle : Math.max(to, middle));
                uprights.push(link.at);
            }
        }

        // Then each line through a side runs in to the nearest upright, or to the middle
        // of the box where it has none, and from there to the middle height.
        const joins = new Array<number>();

        for (const link of met)
        {
            if (link.side !== "left" && link.side !== "right")
            {
                continue;
            }

            const far = link.dot === undefined ? 0 : Math.round(link.dot.breadth / 2);
            const edge = link.dot !== undefined ? (link.side === "left" ? link.dot.x - far : link.dot.x + far) : link.side === "left" ? box.x0 - rim - survey.thickness : box.x1 + rim + survey.thickness;
            let join = Math.round((box.x0 + box.x1) / 2);
            let nearest = Infinity;

            for (const upright of uprights)
            {
                if (Math.abs(upright - edge) < nearest)
                {
                    nearest = Math.abs(upright - edge);
                    join = upright;
                }
            }

            pen.drawAcross(Math.min(edge, join), Math.max(edge, join), link.at);
            pen.drawUpright(join, Math.min(link.at, middle), Math.max(link.at, middle));
            joins.push(join);
        }

        let first = Infinity;
        let last = -Infinity;

        for (const x of [...uprights, ...joins])
        {
            first = Math.min(first, x);
            last = Math.max(last, x);
        }

        if (last > first)
        {
            pen.drawAcross(first, last, middle);
        }
    }

    pen.closeSpan();
}

/**
 * Draws the steps between pies that overlap on a slant.
 *
 * @param pen - The pen; it draws on its copy of the image.
 * @param boxes - The boxes and discs.
 * @param steps - The steps.
 */
function drawSteps(pen: LinePen, boxes: Array<LetteredBox>, steps: Array<PieStep>): void
{

    // The steps between pies that overlap on a slant: down or up the parent's column to
    // the child's height, and across to the child's column.
    for (const step of steps)
    {
        const parent = boxes[step.parent].box;
        const child = boxes[step.child].box;
        const column = Math.round((parent.x0 + parent.x1 - 1) / 2);
        const level = Math.round((child.y0 + child.y1 - 1) / 2);
        const from = Math.round((parent.y0 + parent.y1 - 1) / 2);

        pen.drawUpright(column, Math.min(from, level), Math.max(from, level));
        pen.drawAcross(column, Math.round((child.x0 + child.x1 - 1) / 2), level);

        if (step.branch !== undefined && step.branch.rim !== undefined)
        {
            const own = Math.round((child.x0 + child.x1 - 1) / 2);

            pen.drawUpright(own, Math.min(step.branch.at, level), Math.max(step.branch.at, level));
            pen.drawAcross(own, step.branch.rim.x + pen.thickness, step.branch.at);
        }
    }
}

/**
 * Replaces the boxes and discs of a survey by lines, where the figure is of a kind that has
 * them on its nodes.
 *
 * @param image - The figure.
 * @param survey - What was found on it.
 * @returns The image, and how many marks were read.
 */
function resolveSurveyed(image: RgbaImage, survey: BoxSurvey): NodeBoxResult
{
    const classes = classifyBoxes(survey);

    if (classes === null)
    {
        return { image, nodes: 0, bars: 0, pies: 0, shortestUpright: Infinity };
    }

    const pen = new LinePen(image, survey.thickness);

    eraseBoxes(pen, survey, classes);

    const steps = pairTouchingPies(survey, classes.pied);

    drawOutlinedBars(pen, survey, classes);
    drawNodes(pen, survey, classes);
    drawSteps(pen, survey.boxes, steps);

    return { image: { width: pen.width, height: pen.height, data: pen.data }, nodes: classes.nodes, bars: classes.bars, pies: classes.pies, shortestUpright: classes.pies > 0 ? pen.shortestUpright : Infinity };
}
