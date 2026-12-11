/**
 * Nodes drawn as lettered boxes. A tree of ancestral ranges sets a colored square with a code
 * on every node and a colored bar with a code on every tip; the lines stop at their edges.
 */

import type { Box, RgbaImage } from "./types.ts";

/**
 * Where a line of the drawing, or a neighboring box, meets a box.
 */
export type BoxLink = {
    /**
     * Side of the box it meets.
     */
    side: "left" | "right" | "top" | "bottom";

    /**
     * Position along that side: y on the left and right, x on the top and bottom.
     */
    at: number;

    /**
     * Index of the neighboring box, or null for a line.
     */
    neighbor: number | null;

    /**
     * For a line met at a disc's rim: how broad it is there, in pixels along the rim.
     */
    breadth?: number;

    /**
     * For a line met at a disc's rim: the point of the rim it was met at.
     */
    rim?: { x: number; y: number };

    /**
     * For the dot of a tip that stands against a disc: the dot the link runs to.
     */
    dot?: DotEnd;

    /**
     * For a line met at a disc's top or foot: how far it runs straight on from there, in
     * pixels.
     */
    run?: number;

    /**
     * For a line to be drawn from another column of its disc: that column, and the height
     * at which the line turns into it.
     */
    turn?: { column: number; y: number };
};

/**
 * The dot of a tip that stands against a disc, with no line between.
 */
export type DotEnd = {
    /**
     * Middle of the dot.
     */
    x: number;
    y: number;

    /**
     * How broad the dot is.
     */
    breadth: number;

    /**
     * For a dot above or below its disc: the side of it the tip's name is on, or null where
     * neither side has ink.
     */
    toward: "left" | "right" | null;

    /**
     * The box of the dot's ink outside the disc, with any stub that joins it to the disc:
     * cleared when the dot's branch is drawn.
     */
    ink?: Box;
};

/**
 * A solid box of one color with lettering in it.
 */
export type LetteredBox = {
    /**
     * Its extent.
     */
    box: Box;

    /**
     * The lines and boxes that meet it.
     */
    links: Array<BoxLink>;

    /**
     * True for a disc, such as a pie chart; its box is then the square around it.
     */
    round?: boolean;

    /**
     * Radius of a disc, in pixels.
     */
    radius?: number;
};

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
};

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
 * Darkest a line or a letter is, as a luminance.
 */
const darkest = 90;

/**
 * Luminance below which a pixel is dark whatever its color.
 */
const darkestTinted = 45;

/**
 * Largest difference between the channels of a dark pixel.
 */
const darkChroma = 60;

/**
 * Largest difference in color, summed over the channels, between neighbors of one box.
 */
const sameColor = 48;

/**
 * Builds the summed-area table of a mask, one row and one column larger than it.
 *
 * @param mask - Zeros and ones.
 * @param width - Mask width.
 * @param height - Mask height.
 * @returns The table.
 */
function sumMask(mask: Uint8Array, width: number, height: number): Int32Array
{
    const table = new Int32Array((width + 1) * (height + 1));

    for (let y = 0; y < height; y++)
    {
        let row = 0;

        for (let x = 0; x < width; x++)
        {
            row += mask[y * width + x];
            table[(y + 1) * (width + 1) + x + 1] = table[y * (width + 1) + x + 1] + row;
        }
    }

    return table;
}

/**
 * Sums a table over a rectangle, clipped to the mask.
 *
 * @param table - Summed-area table.
 * @param width - Mask width.
 * @param height - Mask height.
 * @param x0 - Left, inclusive.
 * @param y0 - Top, inclusive.
 * @param x1 - Right, exclusive.
 * @param y1 - Bottom, exclusive.
 * @returns The sum.
 */
function sumOver(table: Int32Array, width: number, height: number, x0: number, y0: number, x1: number, y1: number): number
{
    const left = Math.max(0, x0);
    const top = Math.max(0, y0);
    const right = Math.min(width, x1);
    const bottom = Math.min(height, y1);

    if (right <= left || bottom <= top)
    {
        return 0;
    }

    const stride = width + 1;

    return table[bottom * stride + right] - table[top * stride + right] - table[bottom * stride + left] + table[top * stride + left];
}

/**
 * Keeps the parts of a mask that a square of a given size fits in.
 *
 * @param mask - Zeros and ones.
 * @param width - Mask width.
 * @param height - Mask height.
 * @param size - Side of the square.
 * @returns The opened mask.
 */
function openMask(mask: Uint8Array, width: number, height: number, size: number): Uint8Array
{
    const table = sumMask(mask, width, height);
    const anchors = new Uint8Array(width * height);

    for (let y = 0; y + size <= height; y++)
    {
        for (let x = 0; x + size <= width; x++)
        {
            anchors[y * width + x] = sumOver(table, width, height, x, y, x + size, y + size) === size * size ? 1 : 0;
        }
    }

    const anchorTable = sumMask(anchors, width, height);
    const opened = new Uint8Array(width * height);

    for (let y = 0; y < height; y++)
    {
        for (let x = 0; x < width; x++)
        {
            opened[y * width + x] = sumOver(anchorTable, width, height, x - size + 1, y - size + 1, x + 1, y + 1) > 0 ? 1 : 0;
        }
    }

    return opened;
}

/**
 * What was found of boxes on a figure.
 */
type BoxSurvey = {
    /**
     * The lettered boxes.
     */
    boxes: Array<LetteredBox>;

    /**
     * Colored pixels of pieces thinner than a box: bars and bands laid behind the drawing.
     */
    thin: Uint8Array;

    /**
     * Pixels of plain bars: level strips of one color with no outline.
     */
    plain: Uint8Array;

    /**
     * Whether the discs were looked for at the smaller size.
     */
    small: boolean;

    /**
     * Breadth of the lines of the drawing, in pixels.
     */
    thickness: number;

    /**
     * The outlined bars: level strips of color with a dark outline, as long as four are
     * thick, such as the bar of a tip's range.
     */
    outlined: Array<Box>;
};

/**
 * Finds the solid boxes of one color that hold lettering, with the lines and the other boxes
 * that meet each.
 *
 * @param image - The figure.
 * @returns The boxes, possibly none.
 */
export function findLetteredBoxes(image: RgbaImage, smallDiscs = false): Array<LetteredBox>
{
    return surveyBoxes(image, smallDiscs).boxes;
}

/**
 * The inks of a figure that a survey for boxes works from, and what is the same whether
 * the usual discs are looked for or the small ones: made once for both surveys.
 */
type SurveyInk = {
    /**
     * Dark pixels: lines and lettering.
     */
    dark: Uint8Array;

    /**
     * Pixels of color that are not dark.
     */
    colored: Uint8Array;

    /**
     * Dark or colored.
     */
    solid: Uint8Array;

    /**
     * Pixels of plain bars, level strips of one color with no outline.
     */
    plain: Uint8Array;

    /**
     * Side of the square a box is at least as thick as.
     */
    size: number;

    /**
     * The solid ink that such a square fits in.
     */
    opened: Uint8Array;

    /**
     * Summed-area table of the dark ink.
     */
    darkTable: Int32Array;

    /**
     * Summed-area table of the solid ink.
     */
    solidTable: Int32Array;
};

/**
 * Makes the inks a survey for boxes works from.
 *
 * @param image - The figure.
 * @returns The inks.
 */
function prepareSurveyInk(image: RgbaImage): SurveyInk
{
    const { width, height, data } = image;
    const count = width * height;
    const dark = new Uint8Array(count);
    const colored = new Uint8Array(count);
    const solid = new Uint8Array(count);

    for (let index = 0; index < count; index++)
    {
        const offset = 4 * index;
        const red = data[offset];
        const green = data[offset + 1];
        const blue = data[offset + 2];
        const luminance = 0.299 * red + 0.587 * green + 0.114 * blue;
        const chroma = Math.max(red, green, blue) - Math.min(red, green, blue);

        // Dark and nearly neutral, or very dark whatever its hue: a line drawn over a bar of
        // color comes out navy, and is a line still (Sallam 2018, lines of 0, 0, 99).
        dark[index] = luminance < darkest && (chroma < darkChroma || luminance < darkestTinted) ? 1 : 0;
        colored[index] = dark[index] === 0 && (luminance < 235 || chroma > 20) ? 1 : 0;
        solid[index] = dark[index] | colored[index];
    }

    // A box is as thick as a letter is tall and more; the bars of an age's uncertainty and
    // the lines are thinner than that.
    const size = Math.max(12, Math.round(0.012 * Math.min(width, height)));

    // A plain bar: a level strip of one color with no outline, laid behind the drawing for
    // the uncertainty of a node's age. It may be as thick as the opening square, and a pie
    // with such a bar across it is then no circle (Sallam 2018). Strips of one color at
    // least three squares long and at most a square and a half thick, with no dark ink on
    // both edges, are found row by row and left out of the solid ink.
    const plain = new Uint8Array(count);

    function isSameAt(first: number, second: number): boolean
    {
        return Math.abs(data[4 * first] - data[4 * second]) + Math.abs(data[4 * first + 1] - data[4 * second + 1]) + Math.abs(data[4 * first + 2] - data[4 * second + 2]) <= sameColor;
    }

    for (let y = 0; y < height; y++)
    {
        let runStart = -1;

        for (let x = 0; x <= width; x++)
        {
            const index = y * width + x;
            const chroma = x < width ? Math.max(data[4 * index], data[4 * index + 1], data[4 * index + 2]) - Math.min(data[4 * index], data[4 * index + 1], data[4 * index + 2]) : 0;
            const on = x < width && colored[index] === 1 && chroma >= 25 && (runStart < 0 || isSameAt(index, y * width + runStart));

            if (on && runStart < 0)
            {
                runStart = x;
            }
            else if (!on && runStart >= 0)
            {
                if (x - runStart >= 3 * size)
                {
                    // Its thickness and its edges, at a few places along it.
                    let thin = 0;
                    let bare = 0;
                    let sampled = 0;

                    for (let at = runStart + 2; at < x - 2; at += Math.max(4, Math.round(size / 2)))
                    {
                        let top = y;
                        let bottom = y;

                        while (top > 0 && y - top <= 2 * size && isSameAt((top - 1) * width + at, y * width + at))
                        {
                            top--;
                        }

                        while (bottom < height - 1 && bottom - y <= 2 * size && isSameAt((bottom + 1) * width + at, y * width + at))
                        {
                            bottom++;
                        }

                        const above = top > 1 && (dark[(top - 1) * width + at] === 1 || dark[(top - 2) * width + at] === 1);
                        const below = bottom < height - 2 && (dark[(bottom + 1) * width + at] === 1 || dark[(bottom + 2) * width + at] === 1);

                        sampled++;
                        thin += bottom - top + 1 <= 1.5 * size ? 1 : 0;
                        bare += above && below ? 0 : 1;
                    }

                    if (sampled > 0 && 5 * thin >= 4 * sampled && 5 * bare >= 4 * sampled)
                    {
                        plain.fill(1, y * width + runStart, y * width + x);
                    }
                }

                runStart = on ? x : -1;
            }
        }
    }

    return { dark, colored, solid, plain, size, opened: openMask(solid, width, height, size), darkTable: sumMask(dark, width, height), solidTable: sumMask(solid, width, height) };
}

/**
 * Measures the radius of a disc from the square it was found in. A disc is a little larger
 * than that square: the square that opened the ink does not reach into the ends of a
 * circle's diameters.
 *
 * @param box - The square.
 * @param discSize - Side of the square that discs were opened with.
 * @returns The radius in pixels.
 */
function measureRadius(box: Box, discSize: number): number
{
    const found = Math.max(box.x1 - box.x0, box.y1 - box.y0) / 2;

    return found + Math.max(0, found - Math.sqrt(Math.max(0, found * found - (discSize * discSize) / 4))) + 1;
}

/**
 * The solid ink of a figure without its outlined bars.
 */
type BareInk = {
    /**
     * The outlined bars.
     */
    outlined: Array<Box>;

    /**
     * Solid ink without the bars, and without pale gray grounds where small discs are looked for.
     */
    bare: Uint8Array;
};

/**
 * Finds the outlined bars of a figure, the ranges of its tips, and the solid ink without
 * them: discs are looked for in that.
 *
 * @param image - The figure.
 * @param ink - The figure's inks.
 * @param smallDiscs - Whether small discs are looked for in place of the usual ones.
 * @returns What was found.
 */
function findBareInk(image: RgbaImage, ink: SurveyInk, smallDiscs: boolean): BareInk
{
    const { width, height, data } = image;
    const count = width * height;
    const { dark, colored, solid, plain, size } = ink;

    // Finds where solid ink ends above or below a point.
    function findBarEdge(x: number, y: number, way: number): number
    {
        let edge = y;

        for (let at = y + way; at >= 0 && at < height && Math.abs(at - y) <= 2 * size && solid[at * width + x] === 1; at += way)
        {
            edge = at;
        }

        return edge;
    }

    // An outlined bar: a level strip of color with a dark line along its top and its foot,
    // the range of a tip. It is about as thick as the opening square, where a line is far
    // thinner and a pie far thicker, and may run on behind a pie. Rows of solid ink four
    // squares long or more, two thirds of them of that thickness, edged and colored within,
    // are its rows.
    const strip = new Uint8Array(count);

    for (let y = 0; y < height && !smallDiscs; y++)
    {
        let runStart = -1;

        for (let x = 0; x <= width; x++)
        {
            // Plain strips are not left out here: the fill of an outlined bar, measured
            // inside its outline's gray edge, passes for one in places.
            const on = x < width && solid[y * width + x] === 1;

            if (on && runStart < 0)
            {
                runStart = x;
            }
            else if (!on && runStart >= 0)
            {
                let sampled = 0;
                let good = 0;
                let first = -1;
                let last = -1;

                for (let at = runStart + 2; at < x - 2 && x - runStart >= 4 * size; at += Math.max(4, Math.round(size / 2)))
                {
                    const top = findBarEdge(at, y, -1);
                    const bottom = findBarEdge(at, y, 1);

                    let tinted = 0;

                    for (let row = top; row <= bottom; row++)
                    {
                        tinted += colored[row * width + at];
                    }

                    // The outline's own edge is a pixel or two of gray before it is dark.
                    const thick = bottom - top + 1;
                    const edged = thick >= 6 && (dark[top * width + at] === 1 || dark[(top + 1) * width + at] === 1 || dark[(top + 2) * width + at] === 1) && (dark[bottom * width + at] === 1 || dark[(bottom - 1) * width + at] === 1 || dark[(bottom - 2) * width + at] === 1);

                    // From the first place of that make to the last: the branch that leads to
                    // the bar is solid ink in the same row, and no part of the bar.
                    if (thick >= 0.8 * size && thick <= 1.6 * size && edged && 3 * tinted >= thick)
                    {
                        first = first < 0 ? at : first;
                        last = at;
                        good++;
                        sampled = Math.round((last - first) / Math.max(4, Math.round(size / 2))) + 1;
                    }
                }

                if (good > 0 && 3 * good >= 2 * sampled && last - first >= 3 * size)
                {
                    strip.fill(1, y * width + first, y * width + last + 1);
                }

                runStart = -1;
            }
        }
    }

    const outlined = new Array<Box>();
    const stripSeen = new Uint8Array(count);
    const stripStack = new Array<number>();

    for (let start = 0; start < count; start++)
    {
        if (strip[start] === 0 || stripSeen[start] === 1)
        {
            continue;
        }

        const box = { x0: width, y0: height, x1: 0, y1: 0 };

        stripSeen[start] = 1;
        stripStack.push(start);

        while (stripStack.length > 0)
        {
            const index = stripStack.pop() as number;
            const x = index % width;
            const y = (index - x) / width;

            box.x0 = Math.min(box.x0, x);
            box.y0 = Math.min(box.y0, y);
            box.x1 = Math.max(box.x1, x + 1);
            box.y1 = Math.max(box.y1, y + 1);

            for (const step of [-1, 1, -width, width])
            {
                const next = index + step;

                if (next >= 0 && next < count && !(step === -1 && x === 0) && !(step === 1 && x === width - 1) && strip[next] === 1 && stripSeen[next] === 0)
                {
                    stripSeen[next] = 1;
                    stripStack.push(next);
                }
            }
        }

        if (box.y1 - box.y0 >= 0.8 * size && box.y1 - box.y0 <= 1.6 * size && box.x1 - box.x0 >= 3 * (box.y1 - box.y0))
        {
            outlined.push(box);
        }
    }

    // Discs are looked for in the ink without those bars; boxes in all of it, as before:
    // left out there too, a box of Vila 2022 was lost with the bar across it.
    const bare = new Uint8Array(count);

    // Nor in a pale gray ground: bands of light gray laid down the figure for the stages of
    // a time scale are solid ink by the measure above, and a pie that stands on one is no
    // piece of its own (Zhang 2024, the pies of seven sister pairs, each on a band, none
    // found). Pale and without hue, it is ground to a disc as white is.
    for (let index = 0; index < count; index++)
    {
        const offset = 4 * index;
        const luminance = 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2];
        const chroma = Math.max(data[offset], data[offset + 1], data[offset + 2]) - Math.min(data[offset], data[offset + 1], data[offset + 2]);

        // Only where small pies are looked for: at the usual size the pale fringe of every
        // edge is of that tone too, and without it the pies of Poole 2022 and Fanti 2015
        // were cut otherwise and read worse.
        bare[index] = plain[index] === 1 || (smallDiscs && luminance >= 200 && chroma < 12) ? 0 : solid[index];
    }

    return { outlined, bare };
}

/**
 * The boxes and discs found on a figure, before their lines are looked for.
 */
type FoundBoxes = {
    /**
     * Side of the square that discs were opened with.
     */
    discSize: number;

    /**
     * The boxes and the discs.
     */
    found: Array<LetteredBox>;
};

/**
 * Finds the solid boxes that hold lettering and the discs of pie charts.
 *
 * @param image - The figure.
 * @param ink - The figure's inks.
 * @param smallDiscs - Whether small discs are looked for in place of the usual ones.
 * @param bare - Solid ink without the outlined bars.
 * @returns What was found.
 */
function findBoxesAndDiscs(image: RgbaImage, ink: SurveyInk, smallDiscs: boolean, bare: Uint8Array): FoundBoxes
{
    const { width, height, data } = image;
    const count = width * height;
    const { dark, colored, solid, size, opened, darkTable, solidTable } = ink;

    // Whether a pixel is dark ink.
    function isDark(x: number, y: number): boolean
    {
        return x >= 0 && y >= 0 && x < width && y < height && dark[y * width + x] === 1;
    }

    // Small pies are looked for with a smaller square, still thicker than any line, when
    // the figure has none of the usual size (Zhang 2024: pies of 22 pixels where the
    // square for boxes is 29).
    const discSize = smallDiscs ? Math.max(8, Math.round(size / 2.5)) : size;
    const round = openMask(bare, width, height, discSize);
    const labels = new Uint8Array(count);
    const found = new Array<LetteredBox>();

    // Solid to its corners, lettered, and no taller than a few letters: a picture or a band
    // of the ground is larger, and a plain bar holds nothing. A long bar holds one letter,
    // so the least lettering is a count, not a share.
    function addBox(box: Box): void
    {
        const boxArea = (box.x1 - box.x0) * (box.y1 - box.y0);
        const lettering = sumOver(darkTable, width, height, box.x0, box.y0, box.x1, box.y1);
        const filled = sumOver(solidTable, width, height, box.x0, box.y0, box.x1, box.y1);
        const tall = box.y1 - box.y0;
        const wide = box.x1 - box.x0;

        // A sector of a pie is a solid piece of one color too, and no box.
        let sector = false;

        for (const disc of discs)
        {
            const overlapX = Math.min(disc.box.x1, box.x1) - Math.max(disc.box.x0, box.x0);
            const overlapY = Math.min(disc.box.y1, box.y1) - Math.max(disc.box.y0, box.y0);

            sector = sector || (overlapX > 0 && overlapY > 0 && 2 * overlapX * overlapY >= boxArea);
        }

        if (!sector && tall >= size && wide >= size && tall <= 6 * size && filled >= 0.9 * boxArea && lettering >= 0.05 * size * size && lettering <= 0.45 * boxArea)
        {
            found.push({ box, links: [] });
        }
    }

    const stack = new Array<number>();

    // The discs: a pie chart set on a node, in several colors, about as tall as wide and
    // filling its square as a circle does. They are looked for in the solid ink of any
    // color, since a pie's sectors differ; a disc that is all dark is a node's dot, which
    // is read by other means.
    const discLabels = new Uint8Array(count);
    const discs = new Array<LetteredBox>();
    const clumps = new Array<Box>();
    const doubted = new Array<Box>();
    const sprawls = new Array<Box>();
    const tint = new Uint8Array(count);

    // Tinted is anything solid that is not black: a dark green sector is dark and tinted.
    for (let index = 0; index < count; index++)
    {
        const offset = 4 * index;
        const luminance = 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2];
        const chroma = Math.max(data[offset], data[offset + 1], data[offset + 2]) - Math.min(data[offset], data[offset + 1], data[offset + 2]);

        tint[index] = solid[index] === 1 && !(luminance < darkest && chroma < 25) ? 1 : 0;
    }

    const coloredTable = sumMask(tint, width, height);
    const cornerTable = sumMask(round, width, height);

    for (let start = 0; start < count; start++)
    {
        if (round[start] === 0 || discLabels[start] !== 0)
        {
            continue;
        }

        const box = { x0: width, y0: height, x1: 0, y1: 0 };
        let area = 0;
        discLabels[start] = 1;
        stack.push(start);

        while (stack.length > 0)
        {
            const index = stack.pop() as number;
            const x = index % width;
            const y = (index - x) / width;
            area++;
            box.x0 = Math.min(box.x0, x);
            box.y0 = Math.min(box.y0, y);
            box.x1 = Math.max(box.x1, x + 1);
            box.y1 = Math.max(box.y1, y + 1);

            for (const step of [-1, 1, -width, width])
            {
                const next = index + step;

                if (next >= 0 && next < count && !(step === -1 && x === 0) && !(step === 1 && x === width - 1) && round[next] === 1 && discLabels[next] === 0)
                {
                    discLabels[next] = 1;
                    stack.push(next);
                }
            }
        }

        const wide = box.x1 - box.x0;
        const tall = box.y1 - box.y0;
        const boxArea = wide * tall;
        const tinted = sumOver(coloredTable, width, height, box.x0, box.y0, box.x1, box.y1);
        // A circle leaves the corners of its square empty. A box with something
        // standing on one edge fills its square as much as a circle does, and is a box
        // (Vila 2022, a lettered square taken for a disc with the bar across it left out).
        const corner = Math.max(2, Math.round(0.14 * Math.min(wide, tall)));
        const roundTable = cornerTable;
        const corners = [
            sumOver(roundTable, width, height, box.x0, box.y0, box.x0 + corner, box.y0 + corner),
            sumOver(roundTable, width, height, box.x1 - corner, box.y0, box.x1, box.y0 + corner),
            sumOver(roundTable, width, height, box.x0, box.y1 - corner, box.x0 + corner, box.y1),
            sumOver(roundTable, width, height, box.x1 - corner, box.y1 - corner, box.x1, box.y1),
        ];
        let full = 0;

        for (const filled of corners)
        {
            full += filled > 0.25 * corner * corner ? 1 : 0;
        }

        // One corner may hold the edge of the pie beside it.
        const cornered = full >= 2;

        if (!cornered && wide >= discSize && wide <= 8 * size && 5 * wide >= 4 * tall && 5 * tall >= 4 * wide && area >= 0.68 * boxArea && area <= 0.93 * boxArea && tinted >= 0.3 * boxArea)
        {
            discs.push({ box, links: [], round: true, radius: measureRadius(box, discSize) });
        }
        else if (smallDiscs && wide >= discSize && wide <= 8 * size && 5 * wide >= 4 * tall && 5 * tall >= 4 * wide && area >= 0.5 * boxArea)
        {
            // The size and the proportions of a disc, and not taken for one: kept to be
            // looked at again by its rim, once the sizes of the figure's pies are known.
            doubted.push(box);
        }
        else if (wide >= size && tall >= size && wide <= 16 * size && tall <= 16 * size && area >= 0.2 * boxArea && tinted >= 0.2 * boxArea)
        {
            // A fifth of its square is enough: pies in a chain down a slope fill little of
            // the square the chain spans (Poole 2022 fig. 9, five of them and 28 percent).
            clumps.push(box);
        }
        else if (!smallDiscs && wide >= size && tall >= size && area >= 0.2 * boxArea && tinted >= 0.2 * boxArea)
        {
            // Larger than any clump of pies: pies run together with the bars of tips and
            // of node ages, looked through for whole rims alone.
            sprawls.push(box);
        }
    }

    // Pies that touch or overlap are one piece of ink and no circle. Such a piece is taken
    // apart at the middles of its discs: the places where the largest square fits around a
    // point, which in a disc is its center. Each gives a disc of the radius that square
    // has inside it, and the next is looked for clear of those found.
    const opening = sumMask(round, width, height);

    function measureSquareAt(x: number, y: number, most: number): number
    {
        let fits = 0;
        let fails = most + 1;

        while (fails - fits > 1)
        {
            const half = Math.floor((fits + fails) / 2);

            if (sumOver(opening, width, height, x - half, y - half, x + half + 1, y + half + 1) === (2 * half + 1) * (2 * half + 1))
            {
                fits = half;
            }
            else
            {
                fails = half;
            }
        }

        return fits;
    }

    function fitsDisc(centerX: number, centerY: number, radius: number): boolean
    {
        let inside = 0;
        let filled = 0;

        for (let y = centerY - radius; y <= centerY + radius; y += 2)
        {
            for (let x = centerX - radius; x <= centerX + radius; x += 2)
            {
                if ((x - centerX) * (x - centerX) + (y - centerY) * (y - centerY) <= radius * radius)
                {
                    inside++;
                    filled += x >= 0 && y >= 0 && x < width && y < height ? round[y * width + x] : 0;
                }
            }
        }

        return filled >= 0.95 * inside;
    }

    // Only on a figure that has pies standing alone, five or more, and only into discs of
    // the sizes those have: any thick piece of ink has places where a square fits, and
    // taken apart without this, a figure of range bars gave 204 discs (Maidment 2020).
    const radii = new Array<number>();
    let widest = 0;

    for (const disc of discs)
    {
        radii.push(disc.radius as number);
        widest = Math.max(widest, 2 * (disc.radius as number));
    }

    function isKnownRadius(radius: number): boolean
    {
        for (const known of radii)
        {
            if (Math.abs(known - radius) <= 0.12 * known)
            {
                return true;
            }
        }

        return false;
    }

    // Counts the bearings around a point, of 72, on which dark ink lies at a radius: the
    // outline of a pie centered there.
    const bearings = 72;

    function countRimAt(x: number, y: number, radius: number): number
    {
        let met = 0;

        for (let bearing = 0; bearing < bearings; bearing++)
        {
            const angle = (2 * Math.PI * bearing) / bearings;
            let dark = false;

            for (let offset = -3; offset <= 1 && !dark; offset++)
            {
                dark = isDark(Math.round(x + (radius + offset) * Math.cos(angle)), Math.round(y + (radius + offset) * Math.sin(angle)));
            }

            met += dark ? 1 : 0;
        }

        return met;
    }

    // A small pie may fail the tests of a disc by its shape alone: a dark sector cut out of
    // it, or the corners that a disc of a dozen pixels fills when opened. Its outline is a
    // ring all the same. A piece of a disc's size and proportions, of the size of the pies
    // found, with dark ink at its own radius on seven tenths of the compass, is a pie
    // (Zhang 2024, the small pies at the nodes of its sister pairs, none of them found and
    // the two tips of each lost).
    for (const box of radii.length >= 5 ? doubted : [])
    {
        const radius = measureRadius(box, discSize);
        const centerX = Math.round((box.x0 + box.x1 - 1) / 2);
        const centerY = Math.round((box.y0 + box.y1 - 1) / 2);

        if (isKnownRadius(radius) && 10 * countRimAt(centerX, centerY, radius) >= 7 * bearings)
        {
            discs.push({ box, links: [], round: true, radius });
        }
    }

    // The radius of the smallest pie found whole.
    let slightest = Infinity;

    for (const radius of radii)
    {
        slightest = Math.min(slightest, radius);
    }

    for (const clump of radii.length >= 5 && !smallDiscs ? clumps : [])
    {
        if (clump.x1 - clump.x0 > 5 * widest || clump.y1 - clump.y0 > 5 * widest)
        {
            sprawls.push(clump);
            continue;
        }

        // Too thin to hold a pie: a bar of a node's age across a hatched band is a piece
        // of that size, and the hatching puts dark ink at any radius around any point of
        // it (Sallam 2018, seven pies read into a strip 33 pixels tall).
        if (Math.min(clump.x1 - clump.x0, clump.y1 - clump.y0) < 1.5 * slightest)
        {
            continue;
        }

        const chained = clump.x1 - clump.x0 > 3 * widest || clump.y1 - clump.y0 > 3 * widest;

        const most = Math.ceil(Math.max(clump.x1 - clump.x0, clump.y1 - clump.y0) / 2);
        const peaks = new Array<Array<number>>();

        for (let y = clump.y0; y < clump.y1; y += 2)
        {
            for (let x = clump.x0; x < clump.x1; x += 2)
            {
                if (round[y * width + x] === 1)
                {
                    const half = measureSquareAt(x, y, most);

                    if (2 * half + 1 >= size)
                    {
                        peaks.push([half, x, y]);
                    }
                }
            }
        }

        function comparePeaks(first: Array<number>, second: Array<number>): number
        {
            return second[0] - first[0];
        }

        peaks.sort(comparePeaks);

        const parts = new Array<LetteredBox>();

        for (const [half, x, y] of peaks)
        {
            // A square of that half-side inside a circle reaches its rim at the corners.
            const radius = Math.round(half * Math.SQRT2);
            let taken = false;

            for (const part of parts)
            {
                const partX = (part.box.x0 + part.box.x1 - 1) / 2;
                const partY = (part.box.y0 + part.box.y1 - 1) / 2;
                const apart = 0.9 * Math.max(part.radius as number, radius);

                taken = taken || (x - partX) * (x - partX) + (y - partY) * (y - partY) < apart * apart;
            }

            if (!taken && isKnownRadius(radius + 3) && fitsDisc(x, y, radius - 2))
            {
                parts.push({ box: { x0: x - radius, y0: y - radius, x1: x + radius + 1, y1: y + radius + 1 }, links: [], round: true, radius: radius + 3 });
            }
        }

        // Pies that overlap by a third or more leave no place where a square fits one pie
        // alone: around each middle the square runs on into the next. They are then found
        // by their rims. Each pie is outlined in dark ink, whole on the pie drawn last and
        // in arcs on those under it, and a middle is a point with such ink at one of the
        // known radii around most of the compass (Poole 2022 fig. 9, five pies in a
        // chain, none of them found and six tips lost with them).
        const known = [...radii].sort(compareNumbers);
        const typical = known[Math.floor(known.length / 2)];
        function countRim(x: number, y: number): number
        {
            return countRimAt(x, y, typical);
        }

        if (parts.length < 2 || chained)
        {
            const rims = new Array<Array<number>>();

            for (let y = clump.y0; y < clump.y1; y += 2)
            {
                for (let x = clump.x0; x < clump.x1; x += 2)
                {
                    if (round[y * width + x] === 0)
                    {
                        continue;
                    }

                    const met = countRim(x, y);

                    if (2 * met >= bearings)
                    {
                        rims.push([met, x, y]);
                    }
                }
            }

            rims.sort(comparePeaks);
            parts.length = 0;

            for (const [, x, y] of rims)
            {
                let taken = false;

                for (const part of parts)
                {
                    const partX = (part.box.x0 + part.box.x1 - 1) / 2;
                    const partY = (part.box.y0 + part.box.y1 - 1) / 2;

                    taken = taken || (x - partX) * (x - partX) + (y - partY) * (y - partY) < 0.25 * typical * typical;
                }

                if (!taken)
                {
                    const radius = Math.round(typical) - 3;

                    parts.push({ box: { x0: x - radius, y0: y - radius, x1: x + radius + 1, y1: y + radius + 1 }, links: [], round: true, radius: radius + 3 });
                }
            }
        }
        else
        {
            // A pie the squares found is put where its rim is: of two pies that overlap,
            // the square fits best a little toward the other, off the middle of the one
            // under it, and a branch that leaves along its far edge is then clear of the
            // disc it was given (Poole 2022 fig. 9, the stem of Rhabdodontidae from the
            // foot of a pie placed 12 pixels high, and the three tips on it left apart).
            for (const part of parts)
            {
                const partX = Math.round((part.box.x0 + part.box.x1 - 1) / 2);
                const partY = Math.round((part.box.y0 + part.box.y1 - 1) / 2);
                const reach = Math.round(0.4 * typical);
                const before = countRim(partX, partY);
                let best = before;
                let bestX = partX;
                let bestY = partY;

                if (Math.abs((part.radius as number) - typical) > 0.12 * typical)
                {
                    continue;
                }

                for (let y = partY - reach; y <= partY + reach; y += 2)
                {
                    for (let x = partX - reach; x <= partX + reach; x += 2)
                    {
                        const met = countRim(x, y);

                        if (met > best)
                        {
                            best = met;
                            bestX = x;
                            bestY = y;
                        }
                    }
                }

                // Only a pie placed well off its rim is moved, a quarter of a radius or more:
                // a shift of a few pixels changes where its lines are met and gains nothing.
                const shift = Math.sqrt((bestX - partX) * (bestX - partX) + (bestY - partY) * (bestY - partY));

                if (2 * best >= bearings && best > before && shift >= 0.25 * typical)
                {
                    const radius = Math.round(typical) - 3;

                    part.box = { x0: bestX - radius, y0: bestY - radius, x1: bestX + radius + 1, y1: bestY + radius + 1 };
                    part.radius = radius + 3;
                }
            }
        }

        // A pie drawn over two others, in a cluster of three, has no place where a square
        // fits it alone, and the squares find the two under it. Its rim is whole, being
        // drawn last: a point with dark ink at the pie radius on three quarters of the
        // compass, clear of the pies found, is a pie more (Poole 2022 fig. 9, the pie of
        // Altirhinus and Jeyawati between two others).
        if (parts.length >= 2 && !chained)
        {
            const more = new Array<Array<number>>();

            for (let y = clump.y0; y < clump.y1; y += 2)
            {
                for (let x = clump.x0; x < clump.x1; x += 2)
                {
                    if (round[y * width + x] === 0)
                    {
                        continue;
                    }

                    const met = countRim(x, y);

                    if (4 * met >= 3 * bearings)
                    {
                        more.push([met, x, y]);
                    }
                }
            }

            more.sort(comparePeaks);

            for (const [, x, y] of more)
            {
                let taken = false;

                for (const part of parts)
                {
                    const partX = (part.box.x0 + part.box.x1 - 1) / 2;
                    const partY = (part.box.y0 + part.box.y1 - 1) / 2;

                    taken = taken || (x - partX) * (x - partX) + (y - partY) * (y - partY) < 0.36 * typical * typical;
                }

                if (!taken)
                {
                    const radius = Math.round(typical) - 3;

                    parts.push({ box: { x0: x - radius, y0: y - radius, x1: x + radius + 1, y1: y + radius + 1 }, links: [], round: true, radius: radius + 3 });
                }
            }
        }

        // One disc found in a piece is the piece itself, and it was no circle.
        if (parts.length >= 2)
        {
            for (const part of parts)
            {
                discs.push(part);
            }
        }
        else
        {
            // Unless its rim is whole: one pie with a bar across it is a piece of that
            // kind, and is looked for as the pies of the larger pieces are.
            sprawls.push(clump);
        }
    }

    // A pie run together with bars, the pale bar of its node's age behind it or the bars
    // of tips beside it, is no piece of its own and no clump of pies. It is whole all the
    // same, drawn over the bars: a point inside solid ink with dark ink at the pies'
    // radius on three quarters of the compass is its middle (Sallam 2018, eight of
    // nineteen pies, each on a bar that a hatched band or another bar kept from being
    // told apart as a plain strip).
    for (const sprawl of radii.length >= 5 && !smallDiscs ? sprawls : [])
    {
        const known = [...radii].sort(compareNumbers);
        const typical = known[Math.floor(known.length / 2)];
        const least = Math.floor(0.5 * typical);
        const rims = new Array<Array<number>>();

        if (Math.min(sprawl.x1 - sprawl.x0, sprawl.y1 - sprawl.y0) < 1.5 * slightest)
        {
            continue;
        }

        for (let y = sprawl.y0; y < sprawl.y1; y += 2)
        {
            for (let x = sprawl.x0; x < sprawl.x1; x += 2)
            {
                if (round[y * width + x] === 0 || measureSquareAt(x, y, least) < least)
                {
                    continue;
                }

                const met = countRimAt(x, y, typical);

                if (4 * met >= 3 * bearings)
                {
                    rims.push([met, x, y]);
                }
            }
        }

        rims.sort(compareRims);

        for (const [, x, y] of rims)
        {
            let taken = false;

            for (const disc of discs)
            {
                const discX = (disc.box.x0 + disc.box.x1 - 1) / 2;
                const discY = (disc.box.y0 + disc.box.y1 - 1) / 2;

                taken = taken || (x - discX) * (x - discX) + (y - discY) * (y - discY) < 0.36 * typical * typical;
            }

            if (!taken)
            {
                const radius = Math.round(typical) - 3;

                discs.push({ box: { x0: x - radius, y0: y - radius, x1: x + radius + 1, y1: y + radius + 1 }, links: [], round: true, radius: radius + 3 });
            }
        }
    }

    for (let start = 0; start < count; start++)
    {
        if (opened[start] === 0 || colored[start] === 0 || labels[start] !== 0)
        {
            continue;
        }

        const box = { x0: width, y0: height, x1: 0, y1: 0 };
        const rowStarts = new Map<number, number>();
        const rowEnds = new Map<number, number>();
        labels[start] = 1;
        stack.push(start);

        while (stack.length > 0)
        {
            const index = stack.pop() as number;
            const x = index % width;
            const y = (index - x) / width;
            rowStarts.set(y, Math.min(rowStarts.get(y) ?? width, x));
            rowEnds.set(y, Math.max(rowEnds.get(y) ?? 0, x + 1));
            box.x0 = Math.min(box.x0, x);
            box.y0 = Math.min(box.y0, y);
            box.x1 = Math.max(box.x1, x + 1);
            box.y1 = Math.max(box.y1, y + 1);

            for (const step of [-1, 1, -width, width])
            {
                const next = index + step;

                if (next < 0 || next >= count || (step === -1 && x === 0) || (step === 1 && x === width - 1) || opened[next] === 0 || colored[next] === 0 || labels[next] !== 0)
                {
                    continue;
                }

                const difference = Math.abs(data[4 * next] - data[4 * index]) + Math.abs(data[4 * next + 1] - data[4 * index + 1]) + Math.abs(data[4 * next + 2] - data[4 * index + 2]);

                if (difference <= sameColor)
                {
                    labels[next] = 1;
                    stack.push(next);
                }
            }
        }

        // Two boxes of one color that stand against each other are one piece: a square
        // on a node with the bar of a tip under it. The piece is cut where its rows change
        // their extent.
        let bandTop = box.y0;

        for (let y = box.y0 + 1; y <= box.y1; y++)
        {
            const changed = y === box.y1
                || Math.abs((rowStarts.get(y) ?? 0) - (rowStarts.get(y - 1) ?? 0)) > 3
                || Math.abs((rowEnds.get(y) ?? 0) - (rowEnds.get(y - 1) ?? 0)) > 3;

            if (changed)
            {
                const middle = Math.floor((bandTop + y - 1) / 2);

                addBox({ x0: rowStarts.get(middle) ?? box.x0, y0: bandTop, x1: rowEnds.get(middle) ?? box.x1, y1: y });
                bandTop = y;
            }
        }
    }

    for (const disc of discs)
    {
        found.push(disc);
    }

    return { discSize, found };
}

/**
 * Finds the lines and the other boxes that meet each box, and writes them to the box as
 * its links.
 *
 * @param image - The figure.
 * @param ink - The figure's inks.
 * @param smallDiscs - Whether small discs are looked for in place of the usual ones.
 * @param discSize - Side of the square that discs were opened with.
 * @param found - The boxes and the discs; their links are filled in place.
 * @returns The breadth of each line that was met.
 */
function findBoxLinks(image: RgbaImage, ink: SurveyInk, smallDiscs: boolean, discSize: number, found: Array<LetteredBox>): Array<number>
{
    const { width, height, data } = image;
    const { dark, colored, solid, size } = ink;

    // The lines that meet each box: dark ink just outside an edge that goes on away from it.
    function isDark(x: number, y: number): boolean
    {
        return x >= 0 && y >= 0 && x < width && y < height && dark[y * width + x] === 1;
    }

    const breadths = new Array<number>();

    function addLineLinks(lettered: LetteredBox): void
    {
        const { box } = lettered;
        const out = 3;
        // A line may turn a few pixels from the box (Vila 2022, the branch to Saltasaurus).
        const far = out + 5;
        const sides: Array<BoxLink["side"]> = ["left", "right", "top", "bottom"];

        for (const side of sides)
        {
            const upright = side === "left" || side === "right";
            const from = upright ? box.y0 : box.x0;
            const to = upright ? box.y1 : box.x1;
            let runStart = -1;

            for (let along = from; along <= to; along++)
            {
                let near = false;
                let beyond = false;

                if (along < to)
                {
                    const nearX = side === "left" ? box.x0 - out : side === "right" ? box.x1 - 1 + out : along;
                    const nearY = side === "top" ? box.y0 - out : side === "bottom" ? box.y1 - 1 + out : along;
                    const farX = side === "left" ? box.x0 - far : side === "right" ? box.x1 - 1 + far : along;
                    const farY = side === "top" ? box.y0 - far : side === "bottom" ? box.y1 - 1 + far : along;

                    near = isDark(nearX, nearY);
                    beyond = isDark(farX, farY);
                }

                if (near && beyond && runStart < 0)
                {
                    runStart = along;
                }
                else if (!(near && beyond) && runStart >= 0)
                {
                    // A line crosses the edge in a run no longer than a line is broad.
                    if (along - runStart <= Math.max(6, Math.round(size / 3)))
                    {
                        lettered.links.push({ side, at: Math.round((runStart + along - 1) / 2), neighbor: null });
                        breadths.push(along - runStart);
                    }

                    runStart = -1;
                }
            }
        }
    }

    // A line may also come down beside a box and end against its side, where the box was
    // set a little off the line (Vila 2022, the stem into the box at Maxakalisaurus). It
    // shows as dark ink along a side that begins beyond one corner and ends short of the
    // other.
    function addEndingLinks(lettered: LetteredBox): void
    {
        const { box } = lettered;
        const sides: Array<BoxLink["side"]> = ["left", "right", "top", "bottom"];

        for (const side of sides)
        {
            const upright = side === "left" || side === "right";
            const from = (upright ? box.y0 : box.x0) - size;
            const to = (upright ? box.y1 : box.x1) + size;
            const first = upright ? box.y0 : box.x0;
            const last = upright ? box.y1 : box.x1;
            let runStart = -1;

            for (let along = from; along <= to; along++)
            {
                let near = false;

                for (let out = 2; out <= 5 && along < to && !near; out++)
                {
                    const x = side === "left" ? box.x0 - out : side === "right" ? box.x1 - 1 + out : along;
                    const y = side === "top" ? box.y0 - out : side === "bottom" ? box.y1 - 1 + out : along;

                    near = isDark(x, y);
                }

                if (near && runStart < 0)
                {
                    runStart = along;
                }
                else if (!near && runStart >= 0)
                {
                    const inset = Math.round(size / 4);

                    if (along - runStart >= size && runStart < first && along > first + inset && along < last - inset)
                    {
                        lettered.links.push({ side, at: along - 2, neighbor: null });
                    }
                    else if (along - runStart >= size && along > last && runStart > first + inset && runStart < last - inset)
                    {
                        lettered.links.push({ side, at: runStart + 1, neighbor: null });
                    }

                    runStart = -1;
                }
            }
        }
    }

    // The lines that meet a disc are looked for around its rim, not its square: the
    // corners of the square hold the lines of whatever stands beside it. A line shows as a
    // short run of dark ink just off the rim that is still there a little further out. It
    // may leave along a chord, level or upright, so further out it is looked for a little
    // to either side as well as straight on.
    function addRimLinks(lettered: LetteredBox): void
    {
        const { box } = lettered;
        const centerX = (box.x0 + box.x1 - 1) / 2;
        const centerY = (box.y0 + box.y1 - 1) / 2;
        const radius = lettered.radius ?? measureRadius(box, discSize);
        const steps = Math.max(16, Math.round(2 * Math.PI * (radius + 3)));
        const near = new Uint8Array(steps);
        const far = new Uint8Array(steps);
        const between = new Uint8Array(steps);

        for (let step = 0; step < steps; step++)
        {
            const angle = (2 * Math.PI * step) / steps;

            between[step] = isDark(Math.round(centerX + (radius + 7) * Math.cos(angle)), Math.round(centerY + (radius + 7) * Math.sin(angle))) ? 1 : 0;

            near[step] = isDark(Math.round(centerX + (radius + 3) * Math.cos(angle)), Math.round(centerY + (radius + 3) * Math.sin(angle))) ? 1 : 0;
            far[step] = isDark(Math.round(centerX + (radius + 10) * Math.cos(angle)), Math.round(centerY + (radius + 10) * Math.sin(angle))) ? 1 : 0;
        }

        // Begin at a gap, so that a run across the first step is not cut in two.
        let origin = 0;

        while (origin < steps && near[origin] === 1)
        {
            origin++;
        }

        if (origin === steps)
        {
            return;
        }

        const longest = Math.max(6, Math.round(size / 3));
        const aside = Math.max(4, Math.round(size / 3));
        let runStart = -1;
        const blots = new Array<BoxLink>();

        for (let count = 1; count <= steps; count++)
        {
            const step = (origin + count) % steps;

            if (near[step] === 1 && runStart < 0)
            {
                runStart = count;
            }
            else if (near[step] === 0 && runStart >= 0)
            {
                const middle = (origin + Math.round((runStart + count - 1) / 2)) % steps;
                let onward = false;

                // Further out, or between the two rings: a line may leave by a stub of a few
                // pixels and turn level at once, under the outer ring (Sallam 2018, both
                // branches of a pie, turned 9 pixels off its rim where the ring is at 13).
                // Such a line lies along the ring between for a stretch, where one that
                // crosses it, a stroke of hatching or the edge of a dot, is in it for a
                // few steps.
                let along = 0;

                for (let offset = -aside; offset <= aside; offset++)
                {
                    onward = onward || far[(middle + offset + steps) % steps] === 1;
                }

                for (let offset = -2 * aside; offset <= 2 * aside && !smallDiscs; offset++)
                {
                    along += between[(middle + offset + steps) % steps];
                }

                onward = onward || along >= aside + 2;

                // A branch may leave a pie along its edge: level from the top of the rim or
                // the foot of it, a tangent. The rim's circle then lies in the line for a
                // long run, far longer than a line is broad, and further out the line is
                // found past one end of the run only (Poole 2022, the first pie of three in
                // a row, met so by both its branches and taken for a disc met by its stem
                // alone). Such a run is a line that leaves to that side, at the height of
                // the run's far end.
                const first = (origin + runStart) % steps;
                const last = (origin + count - 1) % steps;
                const tangentLimit = Math.round(2.6 * Math.sqrt(2 * (radius + 3) * (2 * longest / 3 + 6)));
                let atFirst = false;
                let atLast = false;

                for (let offset = 0; offset <= aside; offset++)
                {
                    atFirst = atFirst || far[(first - offset + steps) % steps] === 1 || far[(first + Math.min(offset, 2)) % steps] === 1;
                    atLast = atLast || far[(last + offset) % steps] === 1 || far[(last - Math.min(offset, 2) + steps) % steps] === 1;
                }

                // Well longer than a line is broad: a run a pixel or two over is a line met a
                // little aslant, which the figure may read by its other lines already (Fanti
                // 2015 fig. 23, runs of 8 against 7, two splits lost with them taken so).
                // Around a small pie the ring is short, and a branch along the edge is in it
                // for no longer than a line is broad; further out it is found a good way
                // round, where a line straight out would be found at once. A run with nothing
                // straight out of it, and ink further out within an eighth of the compass past
                // one end only, is such a branch too (Zhang 2024, the lower tip of a pair).
                let pastFirst = false;
                let pastLast = false;

                // On a pie of the usual size the same holds of a longer run with nothing
                // further out near either end: a branch that turns level a few pixels off
                // the rim lies in the ring itself for a stretch, and reaches the outer
                // ring a good way round (Sallam 2018, the branch to the pie of Alamosaurus
                // and Baurutitan, level 5 pixels over the pie under it).
                const lying = !smallDiscs && !onward && !atFirst && !atLast && count - runStart > longest && count - runStart <= tangentLimit;

                for (let offset = 0; (smallDiscs || lying) && !onward && offset <= Math.round(steps / 8); offset++)
                {
                    pastFirst = pastFirst || far[(first - offset + steps) % steps] === 1;
                    pastLast = pastLast || far[(last + offset) % steps] === 1;
                }

                const grazing = ((smallDiscs && count - runStart <= longest) || lying) && !onward && pastFirst !== pastLast;

                if (grazing)
                {
                    atFirst = pastFirst;
                    atLast = pastLast;
                }

                if ((grazing || count - runStart > longest) && count - runStart <= tangentLimit && atFirst !== atLast)
                {
                    const end = atFirst ? first : last;
                    const angle = (2 * Math.PI * end) / steps;
                    const x = Math.round(centerX + (radius + 3) * Math.cos(angle));
                    const y = Math.round(centerY + (radius + 3) * Math.sin(angle));
                    const middleAngle = (2 * Math.PI * middle) / steps;
                    const level = Math.abs(Math.sin(middleAngle)) >= Math.abs(Math.cos(middleAngle));

                    // Level along the top or the foot: it leaves to the right or the left.
                    if (level)
                    {
                        lettered.links.push({ side: Math.cos(angle) > Math.cos(middleAngle) ? "right" : "left", at: y, neighbor: null, rim: { x, y } });
                    }
                    else
                    {
                        lettered.links.push({ side: Math.sin(angle) > Math.sin(middleAngle) ? "bottom" : "top", at: x, neighbor: null, rim: { x, y } });
                    }
                }

                // Or the line that leaves is a stub a few pixels long with the tip's own dot
                // at the end of it, hard against the pie: the run is then as long as the dot
                // is broad, with ink further out all along it (Fanti 2015 fig. 23,
                // Brachytrachelopan under the pie of its node). It is met at the run's middle.
                const blot = count - runStart > longest && count - runStart <= tangentLimit && atFirst && atLast && onward;

                if ((count - runStart <= longest && onward) || blot)
                {
                    const angle = (2 * Math.PI * middle) / steps;
                    const x = Math.round(centerX + (radius + 3) * Math.cos(angle));
                    const y = Math.round(centerY + (radius + 3) * Math.sin(angle));
                    const level = Math.abs(Math.cos(angle)) >= Math.abs(Math.sin(angle));

                    const link: BoxLink = { side: level ? (Math.cos(angle) > 0 ? "right" : "left") : (Math.sin(angle) > 0 ? "bottom" : "top"), at: level ? y : x, neighbor: null, rim: { x, y } };

                    if (!blot)
                    {
                        link.breadth = count - runStart;
                    }

                    lettered.links.push(link);

                    if (blot)
                    {
                        blots.push(link);
                    }
                    else
                    {
                        breadths.push(count - runStart);
                    }
                }

                runStart = -1;
            }
        }

        // The dot at the end of a stub is the stub's own tip: where the stub was met as a
        // line on that side too, a little way off, the dot is no second line.
        for (const blot of blots)
        {
            let doubled = false;

            for (const other of lettered.links)
            {
                doubled = doubled || (other !== blot && !blots.includes(other) && other.side === blot.side && Math.abs(other.at - blot.at) <= radius);
            }

            if (doubled)
            {
                lettered.links.splice(lettered.links.indexOf(blot), 1);
            }
        }
    }

    /**
     * Tells whether dark ink lies at a point or within two pixels of it.
     */
    function isInkNear(x: number, y: number): boolean
    {
        let inked = false;

        for (let offsetY = -2; offsetY <= 2 && !inked; offsetY++)
        {
            for (let offsetX = -2; offsetX <= 2 && !inked; offsetX++)
            {
                inked = isDark(x + offsetX, y + offsetY);
            }
        }

        return inked;
    }

    /**
     * Tells whether one line runs from a disc's top or foot round a corner into another
     * disc's side: ink all the way from where the upright was met to the corner and from
     * the corner to where the level line was met, and none on past the corner either
     * way. A branch that runs on is a tee, the stem of something else (Poole 2022 fig. 9,
     * pies down a staircase, each one's stem ending on the line under the one before).
     */
    function isCornerBetween(upright: BoxLink, level: BoxLink): boolean
    {
        if (upright.rim === undefined || level.rim === undefined)
        {
            return false;
        }

        const x = upright.at;
        const y = level.at;
        const down = y >= upright.rim.y ? 1 : -1;
        const along = level.rim.x >= x ? 1 : -1;

        if (Math.abs(y - upright.rim.y) < 4 || Math.abs(level.rim.x - x) < 4)
        {
            return false;
        }

        for (let at = upright.rim.y; at !== y; at += down)
        {
            if (!isInkNear(x, at))
            {
                return false;
            }
        }

        for (let at = x; at !== level.rim.x; at += along)
        {
            if (!isInkNear(at, y))
            {
                return false;
            }
        }

        return !isInkNear(x, y + 8 * down) && !isInkNear(x - 8 * along, y);
    }

    /**
     * Finds the side of a dot its tip's name is on: the side with ink within three dots'
     * breadth of it, at its height.
     */
    function findNameSide(dotX: number, dotY: number, across: number): "left" | "right" | null
    {
        let onLeft = 0;
        let onRight = 0;

        for (let y = Math.max(0, Math.round(dotY - across / 4)); y <= Math.min(height - 1, Math.round(dotY + across / 4)); y++)
        {
            for (let offset = Math.round(across / 2) + 4; offset <= 3 * across; offset++)
            {
                onLeft += dotX - offset >= 0 && dark[y * width + dotX - offset] === 1 ? 1 : 0;
                onRight += dotX + offset < width && dark[y * width + dotX + offset] === 1 ? 1 : 0;
            }
        }

        if (onLeft === onRight)
        {
            return null;
        }

        return onRight > onLeft ? "right" : "left";
    }

    /**
     * Meets the dots of tips that stand hard against a pie, with no line between: the tip
     * hangs from the node itself, and its dot is all there is of its branch (Fanti 2015
     * fig. 22, Brachytrachelopan, Dicraeosaurus, Barosaurus and Diplodocus). Each is met
     * as a line to the dot's middle, in place of what the rim made of the dot.
     */
    function addDotLinks(lettered: LetteredBox): void
    {
        const { box } = lettered;
        const centerX = (box.x0 + box.x1 - 1) / 2;
        const centerY = (box.y0 + box.y1 - 1) / 2;
        const radius = lettered.radius ?? measureRadius(box, discSize);
        const steps = Math.max(16, Math.round(2 * Math.PI * (radius + 10)));
        const reach = Math.round(1.2 * radius);
        const span = 2 * reach + 1;
        const seen = new Uint8Array(span * span);
        const stack = new Array<number>();
        const pixels = new Array<number>();
        const inner = (radius + 4) * (radius + 4);

        for (let step = 0; step < steps; step++)
        {
            const angle = (2 * Math.PI * step) / steps;
            const startX = Math.round(centerX + (radius + 10) * Math.cos(angle));
            const startY = Math.round(centerY + (radius + 10) * Math.sin(angle));

            if (startX < 0 || startY < 0 || startX >= width || startY >= height || solid[startY * width + startX] === 0)
            {
                continue;
            }

            // The ink outside the pie that hangs together with this point, within a window
            // a little over a pie across: a line runs out of the window, a dot does not.
            seen.fill(0);
            stack.length = 0;
            stack.push(startX, startY);
            seen[reach * span + reach] = 1;

            let left = startX;
            let right = startX;
            let top = startY;
            let bottom = startY;
            let area = 0;
            let closed = true;
            let touching = false;
            let farX = startX;
            let farY = startY;
            let farthest = 0;

            pixels.length = 0;

            while (stack.length > 0)
            {
                const y = stack.pop() as number;
                const x = stack.pop() as number;
                const distance = (x - centerX) * (x - centerX) + (y - centerY) * (y - centerY);

                if (distance > farthest)
                {
                    farthest = distance;
                    farX = x;
                    farY = y;
                }

                pixels.push(x, y);
                area++;
                left = Math.min(left, x);
                right = Math.max(right, x);
                top = Math.min(top, y);
                bottom = Math.max(bottom, y);

                for (let turn = 0; turn < 4; turn++)
                {
                    const nextX = x + (turn === 0 ? 1 : turn === 1 ? -1 : 0);
                    const nextY = y + (turn === 2 ? 1 : turn === 3 ? -1 : 0);
                    const windowX = nextX - startX + reach;
                    const windowY = nextY - startY + reach;

                    if (nextX < 0 || nextY < 0 || nextX >= width || nextY >= height || solid[nextY * width + nextX] === 0)
                    {
                        continue;
                    }

                    if ((nextX - centerX) * (nextX - centerX) + (nextY - centerY) * (nextY - centerY) <= inner)
                    {
                        touching = true;
                        continue;
                    }

                    if (windowX < 0 || windowY < 0 || windowX >= span || windowY >= span)
                    {
                        closed = false;
                        continue;
                    }

                    if (seen[windowY * span + windowX] === 0)
                    {
                        seen[windowY * span + windowX] = 1;
                        stack.push(nextX, nextY);
                    }
                }
            }

            const wide = right - left + 1;
            const tall = bottom - top + 1;
            const least = Math.max(12, Math.round(0.3 * radius));
            const longer = Math.max(wide, tall);
            const shorter = Math.min(wide, tall);

            // Its ink runs into the pie's: the last digit of a support value stands by the
            // pie as near, as round and as solid, with white between (Isasmendi 2024, the
            // 4 of 35/14 taken for a dot and a tip drawn to it).
            if (!closed || !touching || shorter < least || longer > reach || 2 * shorter < longer)
            {
                continue;
            }

            // The pie cuts a piece off the dot that touches it, so the dot is judged as a
            // circle of its own breadth set back from its farthest point: nearly all of the
            // ink lies in that circle, and fills what of the circle is outside the pie. A
            // digit of a support value by the pie fills little over half of it. The
            // breadth is the longer side of the ink; or the shorter, where a stub a few
            // pixels long shows between the pie and the dot (Histriasaurus).
            const farLength = Math.hypot(farX - centerX, farY - centerY);
            let across = 0;
            let middleX = 0;
            let middleY = 0;

            for (let attempt = 0; attempt < 2 && across === 0; attempt++)
            {
                const breadth = attempt === 0 ? longer : shorter;
                const tryX = farX - ((farX - centerX) / farLength) * (breadth / 2);
                const tryY = farY - ((farY - centerY) / farLength) * (breadth / 2);
                const outer = (breadth / 2 + 2) * (breadth / 2 + 2);
                let within = 0;
                let whole = 0;

                for (let index = 0; index < pixels.length; index += 2)
                {
                    within += (pixels[index] - tryX) * (pixels[index] - tryX) + (pixels[index + 1] - tryY) * (pixels[index + 1] - tryY) <= outer ? 1 : 0;
                }

                for (let y = Math.floor(tryY - breadth / 2); y <= Math.ceil(tryY + breadth / 2); y++)
                {
                    for (let x = Math.floor(tryX - breadth / 2); x <= Math.ceil(tryX + breadth / 2); x++)
                    {
                        const inDot = (x - tryX) * (x - tryX) + (y - tryY) * (y - tryY) <= (breadth * breadth) / 4;

                        whole += inDot && (x - centerX) * (x - centerX) + (y - centerY) * (y - centerY) > inner ? 1 : 0;
                    }
                }

                if ((attempt === 0 ? 20 * within >= 19 * area : 20 * within >= 17 * area) && 5 * within >= 4 * whole)
                {
                    across = breadth;
                    middleX = tryX;
                    middleY = tryY;
                }
            }

            if (across === 0)
            {
                continue;
            }

            const dotX = Math.round(middleX);
            const dotY = Math.round(middleY);
            const dotReach = across / 2 + 6;
            let known = false;

            for (let index = lettered.links.length - 1; index >= 0; index--)
            {
                const link = lettered.links[index];

                if (link.dot !== undefined && link.rim !== undefined && Math.abs(link.rim.x - dotX) <= across / 2 && Math.abs(link.rim.y - dotY) <= 2)
                {
                    known = true;
                }
                else if (link.neighbor === null && link.rim !== undefined && Math.hypot(link.rim.x - dotX, link.rim.y - dotY) <= dotReach)
                {
                    lettered.links.splice(index, 1);
                }
            }

            if (!known)
            {
                const level = Math.abs(dotX - centerX) >= Math.abs(dotY - centerY);
                let along = dotX;

                // A dot above or below the pie, a little aside of the line that leaves the
                // pie's other end, hangs from that line's upright: drawn at its own
                // middle, the two uprights stood a line's breadth apart with nothing the
                // tracer could join them by (Fanti 2015 fig. 22, Dicraeosaurus).
                // The name is on the side away from the pie's stem; with no line on one
                // side alone, on the side with ink. A support value stands on the stem's
                // side as near the dot as the name does, and in bolder type.
                let fromLeft = false;
                let fromRight = false;

                for (const other of lettered.links)
                {
                    fromLeft = fromLeft || (other.dot === undefined && other.side === "left");
                    fromRight = fromRight || (other.dot === undefined && other.side === "right");
                }

                for (const other of lettered.links)
                {
                    if (!level && other.dot === undefined && (other.side === "top" || other.side === "bottom") && Math.abs(other.at - dotX) <= across / 2)
                    {
                        along = other.at;
                    }
                }

                lettered.links.push({ side: level ? (dotX > centerX ? "right" : "left") : (dotY > centerY ? "bottom" : "top"), at: level ? dotY : along, neighbor: null, rim: { x: along, y: dotY }, dot: { x: dotX, y: dotY, breadth: across, toward: level ? null : fromLeft !== fromRight ? (fromLeft ? "right" : "left") : findNameSide(dotX, dotY, across), ink: { x0: left, y0: top, x1: right + 1, y1: bottom + 1 } } });
            }
        }
    }

    /**
     * Meets the marker of a tip drawn on a pie: a small box with a dark outline, set on
     * the pie's own color inside its rim, with the tip's name beside the pie and no line
     * to it (Poole 2022, Dakotadon). It is erased with the pie otherwise. Met as the dot
     * of a tip is, by a line to its middle.
     *
     * The marker is a piece of the pie's color closed in by darker ink on every side, at
     * most twice as long as broad, filling its own box: a sector of the pie is a wedge
     * and fills half of its box.
     */
    function addMarkerLinks(lettered: LetteredBox): void
    {
        const { box } = lettered;
        const centerX = (box.x0 + box.x1 - 1) / 2;
        const centerY = (box.y0 + box.y1 - 1) / 2;
        const radius = lettered.radius ?? measureRadius(box, discSize);
        const margin = 6;
        const left = Math.max(0, box.x0 - margin);
        const top = Math.max(0, box.y0 - margin);
        const span = Math.min(width, box.x1 + margin) - left;
        const rise = Math.min(height, box.y1 + margin) - top;
        const seen = new Uint8Array(span * rise);
        const stack = new Array<number>();
        const least = Math.max(8, Math.round(0.25 * radius));
        const most = Math.round(0.8 * radius);

        function readLuminance(x: number, y: number): number
        {
            const offset = 4 * (y * width + x);

            return 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2];
        }

        // The outline is a thin line, and soft at its edge: a pixel clearly darker than
        // the lightest within two pixels of it is outline, as one dark outright is.
        function isOutline(x: number, y: number): boolean
        {
            if (dark[y * width + x] === 1)
            {
                return true;
            }

            let lightest = 0;

            for (let nearY = Math.max(0, y - 2); nearY <= Math.min(height - 1, y + 2); nearY++)
            {
                for (let nearX = Math.max(0, x - 2); nearX <= Math.min(width - 1, x + 2); nearX++)
                {
                    lightest = colored[nearY * width + nearX] === 1 ? Math.max(lightest, readLuminance(nearX, nearY)) : lightest;
                }
            }

            return readLuminance(x, y) < lightest - 10;
        }

        for (let start = 0; start < span * rise; start++)
        {
            const startX = left + (start % span);
            const startY = top + Math.floor(start / span);

            if (seen[start] === 1 || colored[startY * width + startX] === 0 || isOutline(startX, startY))
            {
                continue;
            }

            let x0 = startX;
            let x1 = startX;
            let y0 = startY;
            let y1 = startY;
            let area = 0;
            let closed = true;
            seen[start] = 1;
            stack.length = 0;
            stack.push(startX, startY);

            while (stack.length > 0)
            {
                const y = stack.pop() as number;
                const x = stack.pop() as number;
                area++;
                x0 = Math.min(x0, x);
                x1 = Math.max(x1, x);
                y0 = Math.min(y0, y);
                y1 = Math.max(y1, y);

                for (let turn = 0; turn < 4; turn++)
                {
                    const nextX = x + (turn === 0 ? 1 : turn === 1 ? -1 : 0);
                    const nextY = y + (turn === 2 ? 1 : turn === 3 ? -1 : 0);

                    if (nextX < left || nextY < top || nextX >= left + span || nextY >= top + rise)
                    {
                        closed = false;
                        continue;
                    }

                    if (dark[nextY * width + nextX] === 1)
                    {
                        continue;
                    }

                    // White beside it: the piece is open to the ground, and no marker.
                    if (colored[nextY * width + nextX] === 0)
                    {
                        closed = false;
                        continue;
                    }

                    if (isOutline(nextX, nextY))
                    {
                        continue;
                    }

                    if (seen[(nextY - top) * span + nextX - left] === 0)
                    {
                        seen[(nextY - top) * span + nextX - left] = 1;
                        stack.push(nextX, nextY);
                    }
                }
            }

            const wide = x1 - x0 + 1;
            const tall = y1 - y0 + 1;

            if (!closed || wide < least || tall < least || wide > most || tall > most || Math.max(wide, tall) > 2 * Math.min(wide, tall) || 20 * area < 17 * wide * tall)
            {
                continue;
            }

            const dotX = Math.round((x0 + x1) / 2);
            const dotY = Math.round((y0 + y1) / 2);
            const across = Math.max(wide, tall) + 2;
            let known = false;
            let fromLeft = false;
            let fromRight = false;

            for (const link of lettered.links)
            {
                known = known || (link.dot !== undefined && Math.hypot(link.dot.x - dotX, link.dot.y - dotY) <= across);
                fromLeft = fromLeft || (link.dot === undefined && link.side === "left");
                fromRight = fromRight || (link.dot === undefined && link.side === "right");
            }

            // On the pie's middle it is no tip's marker but a mark of the node.
            if (known || Math.hypot(dotX - centerX, dotY - centerY) < 0.3 * radius)
            {
                continue;
            }

            const level = Math.abs(dotX - centerX) >= Math.abs(dotY - centerY);

            lettered.links.push({ side: level ? (dotX > centerX ? "right" : "left") : (dotY > centerY ? "bottom" : "top"), at: level ? dotY : dotX, neighbor: null, rim: { x: dotX, y: dotY }, dot: { x: dotX, y: dotY, breadth: across, toward: level ? null : fromLeft !== fromRight ? (fromLeft ? "right" : "left") : findNameSide(dotX, dotY, across) } });
        }
    }

    for (const lettered of found)
    {
        if (lettered.round === true)
        {
            addRimLinks(lettered);

            if (!smallDiscs)
            {
                addDotLinks(lettered);
                addMarkerLinks(lettered);
            }

            for (const link of lettered.links)
            {
                if (link.neighbor !== null || link.rim === undefined || link.dot !== undefined || (link.side !== "top" && link.side !== "bottom"))
                {
                    continue;
                }

                // Straight on from the rim, to where the ink ends or turns.
                const way = link.side === "top" ? -1 : 1;
                const most = 4 * (lettered.radius ?? measureRadius(lettered.box, discSize));
                let run = 0;
                let gap = 0;

                for (let step = 1; step <= most && gap < 3; step++)
                {
                    const y = link.rim.y + way * step;

                    if (isDark(link.at, y) || isDark(link.at - 1, y) || isDark(link.at + 1, y))
                    {
                        run = step;
                        gap = 0;
                    }
                    else
                    {
                        gap++;
                    }
                }

                link.run = run;
            }
        }
        else
        {
            addLineLinks(lettered);
            addEndingLinks(lettered);
        }
    }

    // The boxes that stand against each other, with no line between.
    const near = 4;

    // Two pies that touch are joined where they touch: a line runs from one node to the
    // other under them, and shows on neither rim.
    for (let first = 0; first < found.length; first++)
    {
        for (let second = 0; second < found.length; second++)
        {
            const one = found[first];
            const other = found[second];

            if (first === second || one.round !== true || other.round !== true)
            {
                continue;
            }

            const oneX = (one.box.x0 + one.box.x1 - 1) / 2;
            const oneY = (one.box.y0 + one.box.y1 - 1) / 2;
            const otherX = (other.box.x0 + other.box.x1 - 1) / 2;
            const otherY = (other.box.y0 + other.box.y1 - 1) / 2;
            const reach = (one.radius as number) + (other.radius as number) + 4;

            if ((oneX - otherX) * (oneX - otherX) + (oneY - otherY) * (oneY - otherY) > reach * reach)
            {
                continue;
            }

            if (Math.abs(otherY - oneY) >= Math.abs(otherX - oneX))
            {
                one.links.push({ side: otherY > oneY ? "bottom" : "top", at: Math.round((oneX + otherX) / 2), neighbor: second });
            }
            else
            {
                one.links.push({ side: otherX > oneX ? "right" : "left", at: Math.round((oneY + otherY) / 2), neighbor: second });
            }
        }
    }

    // The lines met at a pie's rim are sifted once all are known. Two things pass for
    // lines there and are none of the node's (Poole 2022 fig. 9, at Shuangmiaosaurus and
    // the two pies beside it):
    // - the rim of a neighboring pie that overlaps this one, and whatever is met within it;
    // - the two edges of a tip's square set hard against the pie, which are one branch.
    // A hairline is not put aside for being thin: tried, it took real lines with the
    // rules of the time scale (Poole 2022 fig. 9, 47 correct splits to 41).
    const sorted = [...breadths].sort(compareNumbers);
    const usual = sorted.length === 0 ? 3 : Math.max(2, sorted[Math.floor(sorted.length / 2)]);

    for (const lettered of found)
    {
        if (lettered.round !== true)
        {
            continue;
        }

        // A line met on the rim's shoulder is taken for one through the top or the foot
        // when it is a level branch that passes there, and for one through a side when it
        // is an upright. Followed in the ink from where it was met, it shows which: it runs
        // on to the side, away from the pie's middle, and not up or down (Poole 2022 fig.
        // 9, the stem of Rhabdodontidae level from the foot of its pie, met as a line
        // through the foot).
        const ownX = (lettered.box.x0 + lettered.box.x1 - 1) / 2;
        const ownY = (lettered.box.y0 + lettered.box.y1 - 1) / 2;

        function followInk(fromX: number, fromY: number, stepX: number, stepY: number): number
        {
            let run = 0;
            let gap = 0;

            for (let step = 1; step <= 8 * usual && gap <= 3; step++)
            {
                if (isDark(fromX + step * stepX, fromY + step * stepY))
                {
                    run++;
                    gap = run > 0 ? 0 : gap;
                }
                else
                {
                    gap++;
                }
            }

            return run;
        }

        let paired = false;

        for (const link of lettered.links)
        {
            paired = paired || link.neighbor !== null;
        }

        for (const link of lettered.links)
        {
            if (link.neighbor !== null || link.rim === undefined || link.breadth === undefined)
            {
                continue;
            }

            const upright = link.side === "top" || link.side === "bottom";
            const sideways = upright ? (link.rim.x >= ownX ? 1 : -1) : (link.rim.y >= ownY ? 1 : -1);
            const onward = followInk(link.rim.x, link.rim.y, upright ? 0 : (link.side === "right" ? 1 : -1), upright ? (link.side === "bottom" ? 1 : -1) : 0);
            const aside = followInk(link.rim.x, link.rim.y, upright ? sideways : 0, upright ? 0 : sideways);

            if (upright && paired && onward < 2 * usual && aside >= 5 * usual)
            {
                link.side = upright ? (sideways > 0 ? "right" : "left") : (sideways > 0 ? "bottom" : "top");
                link.at = upright ? link.rim.y : link.rim.x;
            }
        }

        // And a line that passes between two overlapping pies is met on both. It is the
        // branch of the one it leaves nearer the middle of: a level branch nearer in
        // height, an upright nearer in column.
        for (let at = lettered.links.length - 1; at >= 0; at--)
        {
            const link = lettered.links[at];

            if (link.neighbor !== null || link.rim === undefined)
            {
                continue;
            }

            let theirs = false;

            for (const other of lettered.links)
            {
                if (other.neighbor === null)
                {
                    continue;
                }

                const neighbor = found[other.neighbor];
                const centerX = (neighbor.box.x0 + neighbor.box.x1 - 1) / 2;
                const centerY = (neighbor.box.y0 + neighbor.box.y1 - 1) / 2;
                const level = link.side === "left" || link.side === "right";
                const mine = level ? Math.abs(link.rim.y - ownY) : Math.abs(link.rim.x - ownX);
                const yours = level ? Math.abs(link.rim.y - centerY) : Math.abs(link.rim.x - centerX);

                for (const same of neighbor.links)
                {
                    theirs = theirs || (same.neighbor === null && same.rim !== undefined && Math.abs(same.rim.x - link.rim.x) <= 2.5 * usual && Math.abs(same.rim.y - link.rim.y) <= 2.5 * usual && yours < mine);
                }
            }

            if (theirs)
            {
                lettered.links.splice(at, 1);
            }
        }

        // The two edges of a square first, while both are there: two hairlines on one side,
        // as far apart as a small square is broad, are that square's outline, and one line
        // of the usual breadth between them.
        for (let at = lettered.links.length - 1; at >= 0; at--)
        {
            const link = lettered.links[at];

            for (let before = 0; before < at && link.neighbor === null && link.breadth !== undefined && usual >= 5 && 5 * link.breadth < 2 * usual; before++)
            {
                const other = lettered.links[before];
                const apart = Math.abs(other.at - link.at);

                if (other.neighbor === null && other.breadth !== undefined && 5 * other.breadth < 2 * usual && other.side === link.side && apart >= usual && apart <= 3.5 * usual && other.rim !== undefined && link.rim !== undefined)
                {
                    other.at = Math.round((other.at + link.at) / 2);
                    other.rim = { x: Math.round((other.rim.x + link.rim.x) / 2), y: Math.round((other.rim.y + link.rim.y) / 2) };
                    other.breadth = usual;
                    lettered.links.splice(at, 1);
                    break;
                }
            }
        }

        for (let at = lettered.links.length - 1; at >= 0; at--)
        {
            const link = lettered.links[at];

            if (link.neighbor !== null || link.rim === undefined)
            {
                continue;
            }

            let dropped = false;

            for (const other of lettered.links)
            {
                if (other.neighbor === null)
                {
                    continue;
                }

                const neighbor = found[other.neighbor];
                const centerX = (neighbor.box.x0 + neighbor.box.x1 - 1) / 2;
                const centerY = (neighbor.box.y0 + neighbor.box.y1 - 1) / 2;
                const reach = (neighbor.radius ?? Math.max(neighbor.box.x1 - neighbor.box.x0, neighbor.box.y1 - neighbor.box.y0) / 2) + usual;

                // A line may run on under the neighbor and out of its far side: one upright
                // through two pies set one over the other. It is then met on that side of
                // the neighbor as well, at the same place, and is kept (Sallam 2018).
                let through = false;

                for (const beyond of neighbor.links)
                {
                    through = through || (beyond.neighbor === null && beyond.side === link.side && Math.abs(beyond.at - link.at) <= 2 * usual);
                }

                // Or it leaves between the two pies and goes on clear of both: followed
                // straight out from where it was met, it is still ink a line's breadth
                // beyond the neighbor's rim (Sallam 2018, a branch level from the foot of
                // one pie where the next touches it). The neighbor's own outline is not.
                // Straight out by the side it was met on, and also along the rim's shoulder,
                // away from this pie's middle: a level branch met on the shoulder under the
                // pie counts as met at its foot.
                const ownX = (lettered.box.x0 + lettered.box.x1 - 1) / 2;
                const ownY = (lettered.box.y0 + lettered.box.y1 - 1) / 2;
                const upright = link.side === "top" || link.side === "bottom";
                const ways = [
                    [link.side === "left" ? -1 : link.side === "right" ? 1 : 0, link.side === "top" ? -1 : link.side === "bottom" ? 1 : 0],
                    [upright ? (link.rim.x >= ownX ? 1 : -1) : 0, upright ? 0 : (link.rim.y >= ownY ? 1 : -1)],
                ];
                let clear = 0;

                for (const [stepX, stepY] of ways)
                {
                    let run = 0;

                    for (let step = 1; step <= 2 * reach + 3 * usual && run < usual; step++)
                    {
                        const x = link.rim.x + step * stepX;
                        const y = link.rim.y + step * stepY;
                        const outside = (x - centerX) * (x - centerX) + (y - centerY) * (y - centerY) > (reach + 2) * (reach + 2);

                        if (!isDark(x, y))
                        {
                            if (outside)
                            {
                                break;
                            }

                            continue;
                        }

                        run += outside ? 1 : 0;
                    }

                    clear = Math.max(clear, run);
                }

                through = through || clear >= usual;

                dropped = dropped || (!through && (link.rim.x - centerX) * (link.rim.x - centerX) + (link.rim.y - centerY) * (link.rim.y - centerY) <= reach * reach);
            }

            if (dropped)
            {
                lettered.links.splice(at, 1);
            }
        }
    }

    // Two pies that touch may have a branch drawn between them all the same: out of the
    // foot or the top of one, round a corner, and into the side of the other. The corner
    // is the join, and the touching is where the drawing ran short of room; joined both
    // ways, the two nodes made a ring (Sallam 2018, the pies of 0.05 and 0.12, and
    // Diamantinasaurus lost from the second).
    for (let first = 0; first < found.length; first++)
    {
        const one = found[first];

        for (let at = one.links.length - 1; at >= 0 && one.round === true; at--)
        {
            const touch = one.links[at];
            const other = touch.neighbor === null ? null : found[touch.neighbor];

            if (other === null || other.round !== true)
            {
                continue;
            }

            let cornered = false;

            for (const upright of one.links)
            {
                for (const level of other.links)
                {
                    if (upright.neighbor !== null || level.neighbor !== null || (upright.side !== "top" && upright.side !== "bottom") || (level.side !== "left" && level.side !== "right"))
                    {
                        continue;
                    }

                    cornered = cornered || isCornerBetween(upright, level);
                }
            }

            for (const level of one.links)
            {
                for (const upright of other.links)
                {
                    if (upright.neighbor !== null || level.neighbor !== null || (upright.side !== "top" && upright.side !== "bottom") || (level.side !== "left" && level.side !== "right"))
                    {
                        continue;
                    }

                    cornered = cornered || isCornerBetween(upright, level);
                }
            }

            if (cornered)
            {
                one.links.splice(at, 1);

                continue;
            }

            // Or one upright runs through both: out of the foot of one and on under the
            // other, where it is met again at the same place. Where they touch is then
            // the join, and the line met at the first is the same join again (Sallam
            // 2018, the pies of 0.11 and 0.05 on their parent's upright; joined twice,
            // the two made a ring and Saltasaurus and Neuquensaurus were left apart).
            for (let own = one.links.length - 1; own >= 0; own--)
            {
                const line = one.links[own];
                let again = false;

                for (const beyond of other.links)
                {
                    again = again || (line.neighbor === null && beyond.neighbor === null && line.side === touch.side && beyond.side === touch.side && (line.side === "top" || line.side === "bottom") && Math.abs(line.at - beyond.at) <= 6);
                }

                if (again)
                {
                    one.links.splice(own, 1);
                    at -= own < at ? 1 : 0;
                }
            }
        }
    }

    for (let first = 0; first < found.length; first++)
    {
        for (let second = 0; second < found.length; second++)
        {
            const a = found[first].box;
            const b = found[second].box;

            // Discs do not stand against things as boxes do: their squares overlap where
            // the discs themselves are apart.
            if (first === second || found[first].round === true || found[second].round === true)
            {
                continue;
            }

            const overlapX = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
            const overlapY = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);

            // Against each other or a little into each other: a square is often set over
            // the end of a bar.
            if (overlapX < -near || overlapY < -near || (overlapX <= 0 && overlapY <= 0))
            {
                continue;
            }

            if (overlapX < overlapY)
            {
                found[first].links.push({ side: a.x0 + a.x1 < b.x0 + b.x1 ? "right" : "left", at: Math.round((Math.max(a.y0, b.y0) + Math.min(a.y1, b.y1)) / 2), neighbor: second });
            }
            else
            {
                found[first].links.push({ side: a.y0 + a.y1 < b.y0 + b.y1 ? "bottom" : "top", at: Math.round((Math.max(a.x0, b.x0) + Math.min(a.x1, b.x1)) / 2), neighbor: second });
            }
        }
    }

    return breadths;
}

/**
 * Surveys a figure for lettered boxes and for the thin colored pieces behind its drawing.
 *
 * @param image - The figure.
 * @param smallDiscs - Whether small discs are looked for in place of the usual ones.
 * @param ink - The figure's inks, where a survey before this one made them.
 * @returns The survey.
 */
function surveyBoxes(image: RgbaImage, smallDiscs = false, ink: SurveyInk = prepareSurveyInk(image)): BoxSurvey
{
    const { width, height, data } = image;
    const count = width * height;
    const { colored, plain, opened } = ink;
    const { outlined, bare } = findBareInk(image, ink, smallDiscs);
    const { discSize, found } = findBoxesAndDiscs(image, ink, smallDiscs, bare);
    const breadths = findBoxLinks(image, ink, smallDiscs, discSize, found);

    // The colored pieces too thin to be boxes, where their color is plain: the fringe of a
    // black line is gray.
    const thin = new Uint8Array(count);

    for (let index = 0; index < count; index++)
    {
        const offset = 4 * index;
        const chroma = Math.max(data[offset], data[offset + 1], data[offset + 2]) - Math.min(data[offset], data[offset + 1], data[offset + 2]);

        const luminance = 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2];

        // Thin, or pale: where a bar passes behind a box the two are one thick piece.
        thin[index] = colored[index] === 1 && chroma >= 25 && (opened[index] === 0 || luminance >= 150) ? 1 : 0;
    }

    breadths.sort(compareNumbers);

    return { boxes: found, thin, plain, small: smallDiscs, thickness: breadths.length === 0 ? 3 : Math.max(2, breadths[Math.floor(breadths.length / 2)]), outlined };
}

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
 * Orders rim counts, each a count with the point it was taken at, largest first.
 *
 * @param first - One count.
 * @param second - Another.
 * @returns Negative when the first is the larger.
 */
function compareRims(first: Array<number>, second: Array<number>): number
{
    return second[0] - first[0];
}

/**
 * Orders numbers ascending.
 *
 * @param first - A number.
 * @param second - Another.
 * @returns Negative, zero or positive.
 */
function compareNumbers(first: number, second: number): number
{
    return first - second;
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
 * Replaces the boxes and discs of a survey by lines, where the figure is of a kind that has
 * them on its nodes.
 *
 * @param image - The figure.
 * @param survey - What was found on it.
 * @returns The image, and how many marks were read.
 */
function resolveSurveyed(image: RgbaImage, survey: BoxSurvey): NodeBoxResult
{
    const { width, height } = image;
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
        return { image, nodes: 0, bars: 0, pies: 0, shortestUpright: Infinity };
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

    const data = new Uint8ClampedArray(image.data);
    const half = Math.floor(survey.thickness / 2);

    function paint(x0: number, y0: number, x1: number, y1: number, value: number): void
    {
        for (let y = Math.max(0, Math.min(y0, y1)); y <= Math.min(height - 1, Math.max(y0, y1)); y++)
        {
            for (let x = Math.max(0, Math.min(x0, x1)); x <= Math.min(width - 1, Math.max(x0, x1)); x++)
            {
                const offset = 4 * (y * width + x);

                data[offset] = value;
                data[offset + 1] = value;
                data[offset + 2] = value;
                data[offset + 3] = 255;
            }
        }
    }

    function drawAcross(x0: number, x1: number, y: number): void
    {
        paint(x0 - half, y - half, x1 + half, y - half + survey.thickness - 1, 0);
    }

    // The uprights drawn for one pie, those in one column taken together from the highest
    // to the lowest, are its node's uprights; the shortest over the figure is kept for the
    // caller. Column by column: a branch that leaves from the pie's shoulder has an
    // upright of its own, a third of the node's in length (Sallam 2018, Saltasaurus).
    const spans = new Array<Array<number>>();
    let shortestUpright = Infinity;

    let counted = false;

    // How far apart two uprights of one pie may stand and be one: a quarter of the pie,
    // and any distance on a small pie, whose lines are met a few pixels off wherever they
    // leave it (Zhang 2024).
    let aside = survey.thickness;

    function closeSpan(): void
    {
        for (const [, top, bottom] of counted ? spans : [])
        {
            if (bottom - top > 2 * survey.thickness)
            {
                shortestUpright = Math.min(shortestUpright, bottom - top);
            }
        }

        spans.length = 0;
    }

    function drawUpright(x: number, y0: number, y1: number): void
    {
        paint(x - half, y0 - half, x - half + survey.thickness - 1, y1 + half, 0);

        for (const span of spans)
        {
            if (Math.abs(span[0] - x) <= aside)
            {
                span[1] = Math.min(span[1], y0);
                span[2] = Math.max(span[2], y1);

                return;
            }
        }

        spans.push([x, Math.min(y0, y1), Math.max(y0, y1)]);
    }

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

    const rim = 2;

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
                        paint(x, y, x, y, 255);
                    }
                }
            }
        }
        else if (kinds[index] !== "other")
        {
            const { box } = boxes[index];

            paint(box.x0 - rim, box.y0 - rim, box.x1 - 1 + rim, box.y1 - 1 + rim, 255);
        }
    }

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
                if (boxes[own].links[at].neighbor === other)
                {
                    boxes[own].links.splice(at, 1);
                }
            }
        }
    }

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
        paint(bar.x0 - (bar.y1 - bar.y0), bar.y0 - 1, bar.x1 + (bar.y1 - bar.y0), bar.y1, 255);
        drawAcross(bar.x0 - (bar.y1 - bar.y0), bar.x1 - 1, level);
    }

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
                drawAcross(box.x0 - rim - survey.thickness, box.x1 + rim, link.at);
            }
            else
            {
                drawUpright(link.at, link.side === "top" ? box.y0 - rim - survey.thickness : middle, link.side === "top" ? middle : box.y1 + rim + survey.thickness);
                drawAcross(link.at, box.x1 + rim, middle);
            }

            continue;
        }

        if (kinds[index] !== "node")
        {
            continue;
        }

        // The span of the node before is closed; a box's uprights are not counted.
        closeSpan();
        counted = boxes[index].round === true;
        aside = survey.small ? width : Math.max(survey.thickness, Math.round((box.x1 - box.x0) / 4));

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
                    drawUpright(x, box.y0 - rim - survey.thickness, box.y1 + rim + survey.thickness);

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
                paint(dot.ink.x0 - 1, dot.ink.y0 - 1, dot.ink.x1, dot.ink.y1, 255);
            }

            for (let y = dot.y - reach; y <= dot.y + reach; y++)
            {
                const chord = Math.floor(Math.sqrt(Math.max(0, reach * reach - (y - dot.y) * (y - dot.y))));

                paint(dot.x - chord, y, dot.x + chord, y, 255);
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

                drawUpright(link.at, Math.min(middle, dot.y), Math.max(middle, dot.y));
                drawAcross(Math.min(link.at, end), Math.max(link.at, end), dot.y);
                uprights.push(link.at);
            }
            else if ((link.side === "top" || link.side === "bottom") && link.turn !== undefined && link.rim !== undefined)
            {
                // A line turned into the upright of a pair of pies: its own stretch from
                // the rim to its end is taken out, and it is drawn up the pair's column
                // and across to where it ended.
                paint(link.at - 2 * survey.thickness, Math.min(link.rim.y, link.turn.y) + (link.side === "top" ? 2 * survey.thickness : 0), link.at + 2 * survey.thickness, Math.max(link.rim.y, link.turn.y) - (link.side === "bottom" ? 2 * survey.thickness : 0), 255);
                drawUpright(link.turn.column, Math.min(link.turn.y, middle), Math.max(link.turn.y, middle));
                drawAcross(Math.min(link.turn.column, link.at), Math.max(link.turn.column, link.at), link.turn.y);
                uprights.push(link.turn.column);
            }
            else if ((link.side === "top" || link.side === "bottom") && link.rim !== undefined && boxes[index].round === true && !survey.small && findTeeColumn(met, link, box, aside) !== null)
            {
                // A branch that leaves level from the far shoulder, on a pie whose other
                // branch leaves straight from the middle of its other end: the node's
                // upright is that other one's, run on to this branch's height, and the
                // branch leaves it there. With an upright of its own at the shoulder, the
                // stem ran through the first upright to reach the second, a tee the
                // tracer does not take (Sallam 2018, Saltasaurus over Neuquensaurus).
                const column = findTeeColumn(met, link, box, aside) as number;

                drawUpright(column, Math.min(link.rim.y, middle), Math.max(link.rim.y, middle));
                drawAcross(Math.min(column, link.at), Math.max(column, link.at), link.rim.y);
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

                drawUpright(link.at, link.side === "top" ? Math.min(from, middle) : middle, link.side === "top" ? middle : Math.max(to, middle));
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

            drawAcross(Math.min(edge, join), Math.max(edge, join), link.at);
            drawUpright(join, Math.min(link.at, middle), Math.max(link.at, middle));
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
            drawAcross(first, last, middle);
        }
    }

    closeSpan();

    // The steps between pies that overlap on a slant: down or up the parent's column to
    // the child's height, and across to the child's column.
    for (const step of steps)
    {
        const parent = boxes[step.parent].box;
        const child = boxes[step.child].box;
        const column = Math.round((parent.x0 + parent.x1 - 1) / 2);
        const level = Math.round((child.y0 + child.y1 - 1) / 2);
        const from = Math.round((parent.y0 + parent.y1 - 1) / 2);

        drawUpright(column, Math.min(from, level), Math.max(from, level));
        drawAcross(column, Math.round((child.x0 + child.x1 - 1) / 2), level);
    }

    return { image: { width, height, data }, nodes, bars, pies, shortestUpright: pies > 0 ? shortestUpright : Infinity };
}
