/**
 * The lettered boxes and the discs of pie charts found in the solid ink.
 */

import type { Box, RgbaImage } from "../types.ts";
import type { LetteredBox } from "./boxes.ts";
import { measureRadius } from "./boxes.ts";
import { compareNumbers } from "../raster.ts";
import type { SurveyInk } from "./survey-ink.ts";
import { darkest, sameColor, sumMask, sumOver, openMask } from "./survey-ink.ts";
import { MaskReader } from "../pixels.ts";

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
 * The pieces of solid ink that are discs, or may hold some.
 */
type DiscCandidates = {
    /**
     * The discs: pies that stand alone.
     */
    discs: Array<LetteredBox>;

    /**
     * Pieces that may be several pies run together.
     */
    clumps: Array<Box>;

    /**
     * Pieces of a disc's size that failed the tests of a disc by their shape.
     */
    doubted: Array<Box>;

    /**
     * Pieces that may hold a pie run together with bars.
     */
    sprawls: Array<Box>;
};

/**
 * Sorts the pieces of the opened ink into discs and the pieces that may hold some.
 *
 * @param image - The figure.
 * @param ink - The figure's inks.
 * @param round - The solid ink opened with the square for discs.
 * @param discSize - Side of that square.
 * @param smallDiscs - Whether small discs are looked for in place of the usual ones.
 * @returns The discs and the other pieces.
 */
function findDiscCandidates(image: RgbaImage, ink: SurveyInk, round: Uint8Array, discSize: number, smallDiscs: boolean): DiscCandidates
{
    const { width, height, data } = image;
    const count = width * height;
    const { solid, size } = ink;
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

    return { discs, clumps, doubted, sprawls };
}

/**
 * What the search for pies inside larger pieces of ink measures with.
 */
type DiscMeasures = {
    /**
     * Width of the figure.
     */
    width: number;

    /**
     * Height of the figure.
     */
    height: number;

    /**
     * Reads the dark pixels: lines and lettering.
     */
    pixels: MaskReader;

    /**
     * Side of the square that boxes are opened with.
     */
    size: number;

    /**
     * The solid ink opened with the square for discs.
     */
    round: Uint8Array;

    /**
     * Sums over the opened ink.
     */
    opening: Int32Array;

    /**
     * The radii of the pies found whole.
     */
    radii: Array<number>;

    /**
     * The diameter of the widest of them.
     */
    widest: number;

    /**
     * The radius of the smallest of them.
     */
    slightest: number;

    /**
     * Whether small discs are looked for in place of the usual ones.
     */
    smallDiscs: boolean;
};

/**
 * Bearings of the compass that a rim is counted on.
 */
const bearings = 72;

/**
 * Measures the largest square of opened ink that fits around a point.
 *
 * @param measures - The measures of the search.
 * @param x - Column.
 * @param y - Row.
 * @param most - The largest half side to try.
 * @returns Half the side of the square.
 */
function measureSquareAt(measures: DiscMeasures, x: number, y: number, most: number): number
{
    const { width, height, opening } = measures;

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

/**
 * Whether a disc lies in the opened ink: ninety-five hundredths of it filled.
 *
 * @param measures - The measures of the search.
 * @param centerX - Column of its center.
 * @param centerY - Row of its center.
 * @param radius - Its radius.
 * @returns True when it does.
 */
function fitsDisc(measures: DiscMeasures, centerX: number, centerY: number, radius: number): boolean
{
    const { width, height, round } = measures;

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

/**
 * Whether a radius is that of a pie found whole, to within 12 hundredths.
 *
 * @param radii - The radii of the pies found whole.
 * @param radius - The radius.
 * @returns True when it is.
 */
function isKnownRadius(radii: Array<number>, radius: number): boolean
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

/**
 * Counts the bearings around a point, of 72, on which dark ink lies at a radius: the
 * outline of a pie centered there.
 *
 * @param measures - The measures of the search.
 * @param x - Column.
 * @param y - Row.
 * @param radius - The radius.
 * @returns The count.
 */
function countRimAt(measures: DiscMeasures, x: number, y: number, radius: number): number
{
    let met = 0;

    for (let bearing = 0; bearing < bearings; bearing++)
    {
        const angle = (2 * Math.PI * bearing) / bearings;
        let dark = false;

        for (let offset = -3; offset <= 1 && !dark; offset++)
        {
            dark = measures.pixels.isSet(Math.round(x + (radius + offset) * Math.cos(angle)), Math.round(y + (radius + offset) * Math.sin(angle)));
        }

        met += dark ? 1 : 0;
    }

    return met;
}

/**
 * Orders peaks, each a half-side or a count with its place, from the greatest down.
 *
 * @param first - One peak.
 * @param second - Another.
 * @returns Negative when the first is the greater.
 */
function comparePeaks(first: Array<number>, second: Array<number>): number
{
    return second[0] - first[0];
}

/**
 * Takes clumps of pies apart into their discs, and hands those it cannot to the sprawls.
 *
 * @param measures - The measures of the search.
 * @param discs - The discs; those found are added.
 * @param clumps - The clumps.
 * @param sprawls - The sprawls; clumps that are none of pies are added.
 */
function splitClumps(measures: DiscMeasures, discs: Array<LetteredBox>, clumps: Array<Box>, sprawls: Array<Box>): void
{
    const { width, size, round, radii, widest, slightest, smallDiscs } = measures;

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
                    const half = measureSquareAt(measures, x, y, most);

                    if (2 * half + 1 >= size)
                    {
                        peaks.push([half, x, y]);
                    }
                }
            }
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

            if (!taken && isKnownRadius(radii, radius + 3) && fitsDisc(measures, x, y, radius - 2))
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

                    const met = countRimAt(measures, x, y, typical);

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
                const before = countRimAt(measures, partX, partY, typical);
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
                        const met = countRimAt(measures, x, y, typical);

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

                    const met = countRimAt(measures, x, y, typical);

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
}

/**
 * Finds the pies that are run together with bars.
 *
 * @param measures - The measures of the search.
 * @param discs - The discs; those found are added.
 * @param sprawls - The pieces to look through.
 */
function findDiscsInSprawls(measures: DiscMeasures, discs: Array<LetteredBox>, sprawls: Array<Box>): void
{
    const { width, round, radii, slightest, smallDiscs } = measures;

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
                if (round[y * width + x] === 0 || measureSquareAt(measures, x, y, least) < least)
                {
                    continue;
                }

                const met = countRimAt(measures, x, y, typical);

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
}

/**
 * Finds the solid boxes of one color that hold lettering.
 *
 * @param image - The figure.
 * @param ink - The figure's inks.
 * @param discs - The discs; a sector of one is no box.
 * @returns The boxes.
 */
function findSolidBoxes(image: RgbaImage, ink: SurveyInk, discs: Array<LetteredBox>): Array<LetteredBox>
{
    const { width, height, data } = image;
    const count = width * height;
    const { colored, size, opened, darkTable, solidTable } = ink;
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

    return found;
}

/**
 * Finds the solid boxes that hold lettering and the discs of pie charts.
 *
 * @param image - The figure.
 * @param ink - The figure's inks.
 * @param smallDiscs - Whether small discs are looked for in place of the usual ones.
 * @param bare - Solid ink without the outlined bars.
 * @returns What was found.
 */
export function findBoxesAndDiscs(image: RgbaImage, ink: SurveyInk, smallDiscs: boolean, bare: Uint8Array): FoundBoxes
{
    const { width, height } = image;
    const { dark, size } = ink;

    // Small pies are looked for with a smaller square, still thicker than any line, when
    // the figure has none of the usual size (Zhang 2024: pies of 22 pixels where the
    // square for boxes is 29).
    const discSize = smallDiscs ? Math.max(8, Math.round(size / 2.5)) : size;
    const round = openMask(bare, width, height, discSize);
    const { discs, clumps, doubted, sprawls } = findDiscCandidates(image, ink, round, discSize, smallDiscs);

    // Pies that touch or overlap are one piece of ink and no circle. Such a piece is taken
    // apart at the middles of its discs: the places where the largest square fits around a
    // point, which in a disc is its center. Each gives a disc of the radius that square
    // has inside it, and the next is looked for clear of those found.
    const opening = sumMask(round, width, height);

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

    // The radius of the smallest pie found whole.
    let slightest = Infinity;

    for (const radius of radii)
    {
        slightest = Math.min(slightest, radius);
    }

    const measures: DiscMeasures = { width, height, pixels: new MaskReader(dark, width, height), size, round, opening, radii, widest, slightest, smallDiscs };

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

        if (isKnownRadius(radii, radius) && 10 * countRimAt(measures, centerX, centerY, radius) >= 7 * bearings)
        {
            discs.push({ box, links: [], round: true, radius });
        }
    }

    splitClumps(measures, discs, clumps, sprawls);
    findDiscsInSprawls(measures, discs, sprawls);

    const found = findSolidBoxes(image, ink, discs);

    for (const disc of discs)
    {
        found.push(disc);
    }

    return { discSize, found };
}
