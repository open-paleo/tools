/**
 * Dotted guide lines. A row of small dots ruled across a figure, a stage boundary or a grid
 * line of the time scale, is neither a branch nor lettering, and is taken out of the image
 * before anything is measured.
 */

import type { Box, Mask, RgbaImage } from "./types.ts";
import type { Component } from "./raster.ts";
import { findConnectedComponents } from "./raster.ts";

/**
 * What erasing the dotted lines did.
 */
export type DottedLineResult = {
    /**
     * The image without them; the given image when there were none.
     */
    image: RgbaImage;

    /**
     * Number of dotted lines erased.
     */
    lines: number;
};

/**
 * Fewest dots in a row, evenly spaced, for the row to be a dotted line.
 */
const fewestDots = 8;

/**
 * Orders dots along a row.
 *
 * @param left - First dot.
 * @param right - Second dot.
 * @returns Negative when the first is further left.
 */
function compareDotColumns(left: Component, right: Component): number
{
    return left.box.x0 - right.box.x0;
}

/**
 * Orders dots along a column.
 *
 * @param left - First dot.
 * @param right - Second dot.
 * @returns Negative when the first is higher.
 */
function compareDotRows(left: Component, right: Component): number
{
    return left.box.y0 - right.box.y0;
}

/**
 * Measures the gap between two runs of dots on one line, in dots' lengths.
 *
 * @param before - The earlier run.
 * @param after - The later one.
 * @param alongX - Whether they share a row.
 * @returns The gap, as a multiple of the length of the earlier run's last dot.
 */
function measureRunGap(before: Array<Component>, after: Array<Component>, alongX: boolean): number
{
    const last = before[before.length - 1].box;
    const next = after[0].box;
    const length = Math.max(1, alongX ? last.x1 - last.x0 : last.y1 - last.y0);

    return (alongX ? next.x0 - last.x1 : next.y0 - last.y1) / length;
}

/**
 * Measures the step from one dot of a run to the next.
 *
 * @param run - The run, of two dots or more.
 * @param alongX - Whether they share a row.
 * @returns The step in pixels.
 */
function measureRunPitch(run: Array<Component>, alongX: boolean): number
{
    return alongX ? run[1].box.x0 - run[0].box.x0 : run[1].box.y0 - run[0].box.y0;
}

/**
 * Whether two dots are one size to a pixel and more than specks: specks of a pixel beside a
 * name are bits of its letters (Alarcon-Munoz 2023, six in a row at a name's foot).
 *
 * @param first - One dot.
 * @param second - The other.
 * @returns Whether they are alike.
 */
function isDotAlike(first: Box, second: Box): boolean
{
    const wide = first.x1 - first.x0;
    const tall = first.y1 - first.y0;

    return wide * tall >= 4 && Math.abs(wide - (second.x1 - second.x0)) <= 1 && Math.abs(tall - (second.y1 - second.y0)) <= 1;
}

/**
 * Measures where a run lies across its direction: the middle of its first dot.
 *
 * @param run - The run.
 * @param alongX - Whether its dots share a row.
 * @returns The row or column of the middle, in pixels.
 */
function measureRunLevel(run: Array<Component>, alongX: boolean): number
{
    return alongX ? (run[0].box.y0 + run[0].box.y1) / 2 : (run[0].box.x0 + run[0].box.x1) / 2;
}

/**
 * Finds the runs of evenly spaced dots among dots that share a row or a column.
 *
 * @param dots - Dots of one row or column, in order along it.
 * @param alongX - Whether they share a row.
 * @param fewest - Fewest dots that make a run.
 * @returns The dots that belong to a dotted line, run by run.
 */
function findEvenRuns(dots: Array<Component>, alongX: boolean, fewest = fewestDots): Array<Array<Component>>
{
    const runs = new Array<Array<Component>>();
    let run = new Array<Component>();
    let pitch = 0;

    function closeRun(): void
    {
        if (run.length >= fewest)
        {
            runs.push(run);
        }

        run = [];
        pitch = 0;
    }

    for (const dot of dots)
    {
        const at = alongX ? dot.box.x0 : dot.box.y0;
        const last = run.length === 0 ? null : run[run.length - 1];
        const step = last === null ? 0 : at - (alongX ? last.box.x0 : last.box.y0);

        // The dots of a line stand close, a dot or three apart. The dots of the letter i down
        // a column of labels are evenly spaced too, a row of text apart (Dai 2022).
        const size = Math.max(dot.box.x1 - dot.box.x0, dot.box.y1 - dot.box.y0);
        const close = step <= 4 * size + 2;

        if (last === null)
        {
            run.push(dot);
        }
        else if (close && (run.length === 1 || Math.abs(step - pitch) <= 2))
        {
            pitch = run.length === 1 ? step : pitch;
            run.push(dot);
        }
        else
        {
            closeRun();
            run.push(dot);
        }
    }

    closeRun();

    return runs;
}

/**
 * Erases dotted lines from an image: eight or more dots, each a few pixels across, evenly
 * spaced on one row or in one column. Each dot is painted over with the color beside it.
 * Dashes are left alone, since a doubtful branch is drawn dashed.
 *
 * @param image - Image.
 * @returns The image without its dotted lines, and how many there were.
 */
export function eraseDottedLines(image: RgbaImage): DottedLineResult
{
    const { width, height, data } = image;
    const dark: Mask = { width, height, data: new Uint8Array(width * height) };

    for (let index = 0; index < width * height; index++)
    {
        const offset = 4 * index;
        dark.data[index] = 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2] < 200 ? 1 : 0;
    }

    const largest = Math.max(4, Math.round(Math.min(width, height) / 150));
    const rows = new Map<number, Array<Component>>();
    const columns = new Map<number, Array<Component>>();

    const labeling = findConnectedComponents(dark);

    for (const component of labeling.components)
    {
        const { box } = component;

        // A dot is small and solid. The letters of a word in small type are as small and as
        // evenly spaced, but are strokes with white between them (Dai 2022, "aurus").
        // A speck of four pixels or under is ragged at its edge and too small to be a letter.
        const speck = box.x1 - box.x0 <= 4 && box.y1 - box.y0 <= 4;

        if (box.x1 - box.x0 > largest || box.y1 - box.y0 > largest || (!speck && component.area < 0.7 * (box.x1 - box.x0) * (box.y1 - box.y0)))
        {
            continue;
        }

        // Dots of one line can sit a pixel apart in height, so each is entered under two rows.
        for (const key of [Math.floor((box.y0 + box.y1) / 4), Math.floor((box.y0 + box.y1 + 2) / 4)])
        {
            const row = rows.get(key) ?? [];
            row.push(component);
            rows.set(key, row);
        }

        for (const key of [Math.floor((box.x0 + box.x1) / 4), Math.floor((box.x0 + box.x1 + 2) / 4)])
        {
            const column = columns.get(key) ?? [];
            column.push(component);
            columns.set(key, column);
        }
    }

    const erased = new Set<Component>();
    let lines = 0;

    // What a run of dashes comes to past one of its ends: 1 for a line of the drawing, a
    // piece of ink many dots across; 2 for a bar, ink that runs on for two dashes and
    // stands two to twelve dashes' breadth tall; 0 for neither.
    function findEnd(run: Array<Component>, alongX: boolean, forward: boolean): number
    {
        const dot = forward ? run[run.length - 1].box : run[0].box;
        const length = alongX ? dot.x1 - dot.x0 : dot.y1 - dot.y0;
        const breadth = alongX ? dot.y1 - dot.y0 : dot.x1 - dot.x0;
        const across = Math.floor(alongX ? (dot.y0 + dot.y1) / 2 : (dot.x0 + dot.x1) / 2);
        const end = forward ? (alongX ? dot.x1 : dot.y1) : (alongX ? dot.x0 : dot.y0) - 1;

        function isInk(along: number, offset: number): boolean
        {
            const x = alongX ? along : across + offset;
            const y = alongX ? across + offset : along;

            return x >= 0 && y >= 0 && x < width && y < height && dark.data[y * width + x] === 1;
        }

        // Past a dash or two that fell out of the run, where a rule crosses it: white for
        // more than three dashes ends the looking.
        let blank = 0;

        for (let step = 0; step <= 24 * length && blank <= 3 * length; step++)
        {
            const along = forward ? end + step : end - step;

            if (!isInk(along, 0))
            {
                blank++;
                continue;
            }

            blank = 0;

            const piece = labeling.components[labeling.labels[(alongX ? across : along) * width + (alongX ? along : across)] - 1].box;

            // How far the ink runs on, and how tall it stands a little way in.
            let onward = 0;

            while (onward <= 3 * length && isInk(forward ? along + onward : along - onward, 0))
            {
                onward++;
            }

            const inside = forward ? along + Math.min(onward - 1, length) : along - Math.min(onward - 1, length);
            let tall = 1;

            for (const way of [-1, 1])
            {
                for (let offset = 1; offset <= 14 * breadth && isInk(inside, way * offset); offset++)
                {
                    tall++;
                }
            }

            if (onward > 2 * length && tall >= 2 * breadth && tall <= 12 * breadth)
            {
                return 2;
            }

            if (piece.x1 - piece.x0 > 6 * largest || piece.y1 - piece.y0 > 6 * largest)
            {
                return 1;
            }

            step += onward - 1;
        }

        return 0;
    }

    // A branch drawn in dashes as small as dots is no guide line: its dashes are longer
    // than they are thick, it leaves a line of the tree at one end, and at the other it
    // ends in the bar of its tip. A guide line's dots are round, or it runs from frame to
    // frame (Tortosa 2014, six branches of 7 by 4 pixel dashes erased so, and their tips
    // never made).
    function isDashedBranch(head: Array<Component>, tail: Array<Component>, run: Array<Component>, alongX: boolean): boolean
    {
        let long = 0;

        for (const dot of run)
        {
            const length = alongX ? dot.box.x1 - dot.box.x0 : dot.box.y1 - dot.box.y0;
            const breadth = alongX ? dot.box.y1 - dot.box.y0 : dot.box.x1 - dot.box.x0;

            long += 2 * length >= 3 * breadth ? 1 : 0;
        }

        if (4 * long < 3 * run.length)
        {
            return false;
        }

        const before = findEnd(head, alongX, false);
        const after = findEnd(tail, alongX, true);

        return (before === 1 && after === 2) || (before === 2 && after === 1);
    }

    for (const [groups, alongX] of [[rows, true], [columns, false]] as Array<[Map<number, Array<Component>>, boolean]>)
    {
        for (const dots of groups.values())
        {
            if (dots.length < fewestDots)
            {
                continue;
            }

            dots.sort(alongX ? compareDotColumns : compareDotRows);

            const found = findEvenRuns(dots, alongX);
            const guides = new Array<Array<Component>>();

            for (let at = 0; at < found.length; at++)
            {
                const run = found[at];

                // A rule that crosses the branch takes a dash of it, and the branch comes
                // as two runs with the crossing between: they are judged as one, from
                // the first's beginning to the last's end.
                let first = at;
                let last = at;

                while (first > 0 && measureRunGap(found[first - 1], found[first], alongX) <= 4)
                {
                    first--;
                }

                while (last < found.length - 1 && measureRunGap(found[last], found[last + 1], alongX) <= 4)
                {
                    last++;
                }

                if (isDashedBranch(found[first], found[last], run, alongX))
                {
                    continue;
                }

                let fresh = 0;

                for (const dot of run)
                {
                    fresh += erased.has(dot) ? 0 : 1;
                    erased.add(dot);
                }

                lines += fresh >= fewestDots ? 1 : 0;
                guides.push(run);
            }

            // Where branches cross a guide line every few dots, the stretches between them
            // are too short to be runs: five dots or more in step with a line erased in
            // the same row or column, and in line with it to a pixel, are of that line
            // (Penkalski 2018, seven dots between branches read as a node's line with four
            // children).
            for (const run of guides.length === 0 ? [] : findEvenRuns(dots, alongX, 5))
            {
                let inStep = false;

                for (const guide of guides)
                {
                    inStep = inStep || (Math.abs(measureRunPitch(run, alongX) - measureRunPitch(guide, alongX)) <= 1 && Math.abs(measureRunLevel(run, alongX) - measureRunLevel(guide, alongX)) <= 1 && isDotAlike(run[0].box, guide[0].box));
                }

                for (const dot of inStep && run.length < fewestDots ? run : [])
                {
                    erased.add(dot);
                }
            }
        }
    }

    if (erased.size === 0)
    {
        return { image, lines: 0 };
    }

    const cleaned = new Uint8ClampedArray(data);

    for (const dot of erased)
    {
        // The color just outside the dot's corner is the ground it stands on.
        const fromX = Math.max(0, dot.box.x0 - 2);
        const fromY = Math.max(0, dot.box.y0 - 2);
        const from = 4 * (fromY * width + fromX);

        for (let y = Math.max(0, dot.box.y0 - 1); y < Math.min(height, dot.box.y1 + 1); y++)
        {
            for (let x = Math.max(0, dot.box.x0 - 1); x < Math.min(width, dot.box.x1 + 1); x++)
            {
                const to = 4 * (y * width + x);
                cleaned[to] = data[from];
                cleaned[to + 1] = data[from + 1];
                cleaned[to + 2] = data[from + 2];
            }
        }
    }

    return { image: { width, height, data: cleaned }, lines };
}

/**
 * What drawing the dashed branches solid did.
 */
export type DashedLineResult = {
    /**
     * The image with them solid; the given image when there were none.
     */
    image: RgbaImage;

    /**
     * Number of dashed lines drawn solid.
     */
    lines: number;
};

/**
 * Fewest dashes on one level, evenly sized and spaced, for them to be a dashed line.
 */
const fewestDashes = 4;

/**
 * Whether the ink at a pixel is the end of a solid bar: it runs on for two dashes' length,
 * and stands between two and a half and ten times as tall as a dash, which a line of the tree
 * does not.
 *
 * @param dark - Dark pixels.
 * @param x - Column of the pixel.
 * @param y - Row of the pixel.
 * @param length - A dash's length.
 * @param thickness - A dash's thickness.
 * @returns True for a bar.
 */
function isBarAt(dark: Mask, x: number, y: number, length: number, thickness: number): boolean
{
    let along = 0;

    while (x + along < dark.width && along <= 2 * length && dark.data[y * dark.width + x + along] === 1)
    {
        along++;
    }

    // Measured two dashes' length in: the last dash before a bar may run into it.
    const column = Math.min(dark.width - 1, x + along - 1);
    let top = y;
    let bottom = y;

    while (top > 0 && y - top <= 10 * thickness && dark.data[(top - 1) * dark.width + column] === 1)
    {
        top--;
    }

    while (bottom < dark.height - 1 && bottom - y <= 10 * thickness && dark.data[(bottom + 1) * dark.width + column] === 1)
    {
        bottom++;
    }

    const tall = bottom - top + 1;

    return along > 2 * length && tall >= 2.5 * thickness && tall <= 10 * thickness;
}

/**
 * Whether a pixel is of a saturated color.
 *
 * @param image - The image.
 * @param x - Column.
 * @param y - Row.
 * @returns Whether its channels differ by 40 or more.
 */
function isColored(image: RgbaImage, x: number, y: number): boolean
{
    if (x < 0 || y < 0 || x >= image.width || y >= image.height)
    {
        return false;
    }

    const offset = 4 * (y * image.width + x);
    const { data } = image;

    return Math.max(data[offset], data[offset + 1], data[offset + 2]) - Math.min(data[offset], data[offset + 1], data[offset + 2]) >= 40;
}

/**
 * Whether a shape filled with color begins within ten pixels to the right of a point and
 * is small: its color runs on no further than a given length, across and up and down.
 *
 * @param image - The image.
 * @param x - Column of the point.
 * @param y - Row of the point.
 * @param most - Longest the color may run.
 * @returns Whether such a shape stands there.
 */
function isSmallColoredShape(image: RgbaImage, x: number, y: number, most: number): boolean
{
    let start = -1;

    for (let ahead = x + 1; ahead < x + 10 && start < 0; ahead++)
    {
        start = isColored(image, ahead, y) ? ahead : -1;
    }

    if (start < 0)
    {
        return false;
    }

    let across = 0;

    while (across <= most && isColored(image, start + across, y))
    {
        across++;
    }

    const inside = start + Math.floor(across / 2);
    let up = 0;
    let down = 0;

    while (up <= most && isColored(image, inside, y - up - 1))
    {
        up++;
    }

    while (down <= most && isColored(image, inside, y + down + 1))
    {
        down++;
    }

    return across >= 4 && across <= most && up + down + 1 >= 4 && up + down + 1 <= most;
}

/**
 * Draws level dashed lines solid. A branch drawn in dashes, for a lineage with no fossils
 * over that stretch, is a row of short strokes that pass for lettering, and the tip at the end
 * of it has no branch (Tortosa 2014, where most tips hang on dashes). Dashes are small solid
 * strokes longer than they are thick, alike in size, on one level, no further apart than two
 * and a half of their length. The gaps between them are filled, and so is the gap from the
 * first and the last to the ink the line runs from and to.
 *
 * Only level dashes: the rules of a time scale are dashed too, and stand upright.
 *
 * @param image - Image, turned so that the root is on the left.
 * @param threshold - Luminance below which a pixel is ink.
 * @returns The image and the number of lines drawn solid.
 */
export function joinDashedLines(image: RgbaImage, threshold: number): DashedLineResult
{
    const { width, height, data } = image;
    const dark: Mask = { width, height, data: new Uint8Array(width * height) };

    for (let index = 0; index < width * height; index++)
    {
        const offset = 4 * index;
        dark.data[index] = 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2] < threshold ? 1 : 0;
    }

    const longest = Math.max(12, Math.round(Math.min(width, height) / 40));
    const rows = new Map<number, Array<Component>>();
    const labeling = findConnectedComponents(dark);

    for (const component of labeling.components)
    {
        const { box } = component;
        const wide = box.x1 - box.x0;
        const tall = box.y1 - box.y0;

        if (wide < 3 || wide > longest || tall > 8 || wide < 1.5 * tall || component.area < 0.6 * wide * tall)
        {
            continue;
        }

        // Dashes of one line can sit a pixel apart in height, so each is entered under two rows.
        for (const key of [Math.floor(box.y0 / 2), Math.floor((box.y0 + 1) / 2) + 100000])
        {
            const row = rows.get(key) ?? [];
            row.push(component);
            rows.set(key, row);
        }
    }

    const fills = new Array<Component["box"]>();

    for (const dashes of rows.values())
    {
        dashes.sort(compareDotColumns);
        let start = 0;

        for (let index = 1; index <= dashes.length; index++)
        {
            const previous = dashes[index - 1].box;
            const next = index < dashes.length ? dashes[index].box : null;
            const length = previous.x1 - previous.x0;
            const alike = next !== null
                && Math.abs((next.x1 - next.x0) - length) <= Math.max(2, 0.4 * length)
                && Math.abs((next.y1 - next.y0) - (previous.y1 - previous.y0)) <= 1
                && Math.abs(next.y0 - previous.y0) <= 1
                && next.x0 - previous.x1 <= 2.5 * length
                && next.x0 > previous.x1;

            if (alike)
            {
                continue;
            }

            {
                const first = dashes[start].box;
                const reach = Math.round(2.5 * length);
                let x0 = first.x0;
                let x1 = previous.x1;
                const middle = Math.floor((first.y0 + first.y1) / 2);

                // On to the ink the line starts from and ends at, a gap's width away at most.
                let fromLine = false;
                let fromTree = false;
                let toBar = false;

                for (let x = first.x0 - 1; x >= Math.max(0, first.x0 - reach); x--)
                {
                    if (dark.data[middle * width + x] === 1)
                    {
                        // A branch is joined to the tree: what the dashes start from, or
                        // run to, is a piece of ink several glyphs across, not a letter.
                        // Dashes after a name are a doubtful range drawn beside it
                        // (Brusatte 2010).
                        const source = labeling.components[labeling.labels[middle * width + x] - 1].box;
                        fromLine = source.y1 - source.y0 > 4 * longest || source.x1 - source.x0 > 4 * longest;
                        fromTree = fromLine;
                        x0 = x;
                        break;
                    }
                }

                for (let x = previous.x1; x < Math.min(width, previous.x1 + reach); x++)
                {
                    if (dark.data[middle * width + x] === 1)
                    {
                        const target = labeling.components[labeling.labels[middle * width + x] - 1].box;
                        fromLine = fromLine || target.y1 - target.y0 > 4 * longest || target.x1 - target.x0 > 4 * longest;
                        toBar = isBarAt(dark, x, middle, length, previous.y1 - previous.y0);

                        // Or to a small shape filled with color, past its outline: the
                        // square that marks a tip (Penkalski 2018, three dashes to a
                        // square). A band of color laid over the plot is no marker.
                        toBar = toBar || isSmallColoredShape(image, x, middle, 2 * longest);
                        x1 = x + 1;
                        break;
                    }
                }

                // Under four dashes are a line only from the tree to a solid bar: the dash or
                // two from a node to the bar of a tip's range (Tortosa 2014). A hyphen stands
                // between letters, and a tick between two lines of the tree.
                if (!fromLine || (index - start < fewestDashes && !(fromTree && toBar)))
                {
                    start = index;
                    continue;
                }

                fills.push({ x0, y0: Math.min(first.y0, previous.y0), x1, y1: Math.max(first.y1, previous.y1) });
            }

            start = index;
        }
    }

    if (fills.length === 0)
    {
        return { image, lines: 0 };
    }

    const joined = new Uint8ClampedArray(data);

    for (const fill of fills)
    {
        for (let y = fill.y0; y < fill.y1; y++)
        {
            for (let x = fill.x0; x < fill.x1; x++)
            {
                const offset = 4 * (y * width + x);
                joined[offset] = 0;
                joined[offset + 1] = 0;
                joined[offset + 2] = 0;
            }
        }
    }

    return { image: { width, height, data: joined }, lines: fills.length };
}

/**
 * Fewest strokes side by side for them to be a hatched bar.
 */
const fewestHatches = 4;

/**
 * Fills hatched bars solid. The bar of a tip's range may be drawn as a row of upright strokes
 * standing close together, each a letter's stroke to look at: the row is read as "IIII", and
 * the tip ends where the hatching begins (Carr 2010, every range so drawn). Strokes are small
 * solid uprights at least twice as tall as broad, alike in height and on one level, no
 * further apart than they are broad. The row is filled, and joined to ink that stands as
 * close on its left.
 *
 * @param image - Image, turned so that the root is on the left.
 * @param threshold - Luminance below which a pixel is ink.
 * @returns The image and the number of bars filled.
 */
export function fillHatchedBars(image: RgbaImage, threshold: number): DashedLineResult
{
    const { width, height, data } = image;
    const dark: Mask = { width, height, data: new Uint8Array(width * height) };

    for (let index = 0; index < width * height; index++)
    {
        const offset = 4 * index;
        dark.data[index] = 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2] < threshold ? 1 : 0;
    }

    const tallest = Math.max(16, Math.round(Math.min(width, height) / 30));
    const rows = new Map<number, Array<Component>>();

    for (const component of findConnectedComponents(dark).components)
    {
        const { box } = component;
        const wide = box.x1 - box.x0;
        const tall = box.y1 - box.y0;

        if (wide < 2 || wide > 8 || tall < 6 || tall > tallest || tall < 2 * wide || component.area < 0.8 * wide * tall)
        {
            continue;
        }

        // Strokes of one bar can sit a pixel apart in height, so each is entered under two rows.
        for (const key of [Math.floor(box.y0 / 2), Math.floor((box.y0 + 1) / 2) + 100000])
        {
            const row = rows.get(key) ?? [];
            row.push(component);
            rows.set(key, row);
        }
    }

    const fills = new Array<Component["box"]>();

    for (const strokes of rows.values())
    {
        strokes.sort(compareDotColumns);
        let start = 0;

        for (let index = 1; index <= strokes.length; index++)
        {
            const previous = strokes[index - 1].box;
            const next = index < strokes.length ? strokes[index].box : null;
            const broad = previous.x1 - previous.x0;
            const alike = next !== null
                && Math.abs((next.y1 - next.y0) - (previous.y1 - previous.y0)) <= 1
                && Math.abs(next.y0 - previous.y0) <= 1
                && Math.abs((next.x1 - next.x0) - broad) <= 2
                && next.x0 > previous.x1
                && next.x0 - previous.x1 <= broad + 2;

            if (alike)
            {
                continue;
            }

            if (index - start >= fewestHatches - 2)
            {
                const first = strokes[start].box;
                const middle = Math.floor((first.y0 + first.y1) / 2);
                let x0 = first.x0;
                let joined = false;

                // The first stroke often stands on the branch's end and is one piece with it.
                for (let x = first.x0 - 1; x >= Math.max(0, first.x0 - broad - 3); x--)
                {
                    if (dark.data[middle * width + x] === 1)
                    {
                        x0 = x;
                        joined = true;
                        break;
                    }
                }

                // Two or three strokes are a bar only on the end of a line: a short range.
                // Alone they are a numeral.
                if (index - start >= fewestHatches || joined)
                {
                    fills.push({ x0, y0: Math.min(first.y0, previous.y0), x1: previous.x1, y1: Math.max(first.y1, previous.y1) });
                }
            }

            start = index;
        }
    }

    if (fills.length === 0)
    {
        return { image, lines: 0 };
    }

    const filled = new Uint8ClampedArray(data);

    for (const fill of fills)
    {
        for (let y = fill.y0; y < fill.y1; y++)
        {
            for (let x = fill.x0; x < fill.x1; x++)
            {
                const offset = 4 * (y * width + x);
                filled[offset] = 0;
                filled[offset + 1] = 0;
                filled[offset + 2] = 0;
            }
        }
    }

    return { image: { width, height, data: filled }, lines: fills.length };
}

/**
 * A run of dashes on one line, level or upright.
 */
type DashChain = {
    /**
     * True for a chain that stands upright.
     */
    upright: boolean;

    /**
     * Where it runs from and to along its line, the second exclusive.
     */
    from: number;
    to: number;

    /**
     * Its span across its line, the second exclusive.
     */
    near: number;
    far: number;

    /**
     * Length of one of its dashes.
     */
    dash: number;

    /**
     * False once dropped.
     */
    alive: boolean;

    /**
     * True for a chain of three dashes or more; one of two is kept only at a corner with
     * such a chain.
     */
    full?: boolean;
};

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
 * Orders dash chains' members along their line.
 *
 * @param left - A dash, as its start and its end along the line.
 * @param right - Another.
 * @returns Negative, zero or positive.
 */
function compareDashStarts(left: Array<number>, right: Array<number>): number
{
    return left[0] - right[0];
}

/**
 * Draws a nest of dashed lines solid: dashed lines level and upright that meet one another
 * at corners, as the ghost lineages at the base of a time tree do, each a dashed bar with a
 * dashed stem to the next (Herne 2019, eight dashed nodes within 60 pixels and nine tips
 * that join the tree through them). Level dashes alone are drawn solid elsewhere, where
 * they run from the tree; here a line ends on another dashed line, not on the tree.
 *
 * A dashed line is three or more dashes alike in size on one line. It is kept when each of
 * its ends meets ink within two and a half dashes, another dashed line among them, and
 * nothing crosses it: the dashed rules of a time scale end on nothing or are crossed by
 * every branch. Short pieces between two kept lines, the dash or two of a stem from one
 * bar to the next, are then joined to both. Nothing is done unless lines of both
 * directions are kept.
 *
 * @param image - Image.
 * @param threshold - Luminance below which a pixel is ink.
 * @returns The image and the number of dashed lines drawn solid.
 */
export function joinDashedNests(image: RgbaImage, threshold: number): DashedLineResult
{
    const { width, height, data } = image;
    const dark: Mask = { width, height, data: new Uint8Array(width * height) };

    for (let index = 0; index < width * height; index++)
    {
        const offset = 4 * index;

        dark.data[index] = 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2] < threshold ? 1 : 0;
    }

    const longest = Math.max(12, Math.round(Math.min(width, height) / 40));
    const labeling = findConnectedComponents(dark);
    const lines = new Map<string, Array<Array<number>>>();
    const small = new Array<Component>();

    // The pixels of dashes, 1 for a level dash and 2 for an upright one.
    const dashed = new Uint8Array(width * height);

    for (const component of labeling.components)
    {
        const { box } = component;
        const wide = box.x1 - box.x0;
        const tall = box.y1 - box.y0;

        if (wide > longest || tall > longest || component.area < 4)
        {
            continue;
        }

        small.push(component);

        const upright = tall >= 1.5 * wide;
        const level = wide >= 1.5 * tall;

        if ((!upright && !level) || Math.min(wide, tall) > 8 || Math.max(wide, tall) < 3 || component.area < 0.6 * wide * tall)
        {
            continue;
        }

        for (let y = box.y0; y < box.y1; y++)
        {
            for (let x = box.x0; x < box.x1; x++)
            {
                dashed[y * width + x] = dark.data[y * width + x] === 1 ? (upright ? 2 : 1) : 0;
            }
        }

        // Dashes of one line can sit a pixel apart across it, so each is entered twice.
        const across = upright ? box.x0 : box.y0;
        const member = upright ? [box.y0, box.y1, box.x0, box.x1] : [box.x0, box.x1, box.y0, box.y1];

        for (const key of [`${upright ? "u" : "l"}${Math.floor(across / 2)}`, `${upright ? "U" : "L"}${Math.floor((across + 1) / 2)}`])
        {
            const line = lines.get(key) ?? [];

            line.push(member);
            lines.set(key, line);
        }
    }

    const chains = new Array<DashChain>();
    const seen = new Set<string>();

    for (const [key, dashes] of lines)
    {
        dashes.sort(compareDashStarts);

        let start = 0;

        for (let index = 1; index <= dashes.length; index++)
        {
            const previous = dashes[index - 1];
            const next = index < dashes.length ? dashes[index] : null;
            const length = previous[1] - previous[0];
            const alike = next !== null
                && Math.abs((next[1] - next[0]) - length) <= Math.max(2, 0.4 * length)
                && Math.abs(next[2] - previous[2]) <= 1
                && next[0] - previous[1] <= 2.5 * length
                && next[0] > previous[1];

            if (alike)
            {
                continue;
            }

            if (index - start >= 2)
            {
                const chain: DashChain = { upright: key[0] === "u" || key[0] === "U", from: dashes[start][0], to: previous[1], near: Math.min(dashes[start][2], previous[2]), far: Math.max(dashes[start][3], previous[3]), dash: length, alive: true, full: index - start >= 3 };
                const name = `${chain.upright}:${chain.from}:${chain.to}:${chain.near}`;

                if (!seen.has(name))
                {
                    seen.add(name);
                    chains.push(chain);
                }
            }

            start = index;
        }
    }

    if (chains.length < 2)
    {
        return { image, lines: 0 };
    }

    const work = new Uint8Array(width * height);

    // The lines of the nest as drawn so far: what a short piece must meet on both sides.
    const nest = new Uint8Array(width * height);
    // Which way each of those pixels' line runs: 1 for level, 2 for upright.
    const nestWay = new Uint8Array(width * height);
    let settled = false;

    function fill(chain: DashChain, from: number, to: number): void
    {
        for (let along = Math.max(0, from); along < Math.min(chain.upright ? height : width, to); along++)
        {
            for (let across = chain.near; across < chain.far; across++)
            {
                work[chain.upright ? along * width + across : across * width + along] = 1;

                if (settled)
                {
                    nest[chain.upright ? along * width + across : across * width + along] = 1;
                    nestWay[chain.upright ? along * width + across : across * width + along] = chain.upright ? 2 : 1;
                }
            }
        }
    }

    function isInk(mask: Uint8Array, chain: DashChain, along: number, across: number): boolean
    {
        const x = chain.upright ? across : along;
        const y = chain.upright ? along : across;

        return x >= 0 && y >= 0 && x < width && y < height && mask[y * width + x] === 1;
    }

    // How far past an end of a chain ink is met, looking along its line; -1 for none.
    function probe(chain: DashChain, forward: boolean, turned = false, nested = false): number
    {
        const mask = turned ? dashed : nested ? nest : work;
        const wanted = chain.upright ? 1 : 2;

        const reach = Math.round(2.5 * chain.dash);

        // A dash's length to either side: the stub of a stem a dash or two long stands
        // over the end of its bar with a gap between, and the next line of the nest is
        // two dashes off.
        const aside = Math.max(4, chain.dash);

        // From two pixels inside the end: at a corner the other line stands beside the
        // last dash, a pixel above or below it, and not ahead of it.
        for (let step = -2; step <= reach; step++)
        {
            const along = forward ? chain.to - 1 + step : chain.from - step;

            for (let across = chain.near - aside; across < chain.far + aside; across++)
            {
                const own = step <= 0 && across >= chain.near && across < chain.far;

                const x = chain.upright ? across : along;
                const y = chain.upright ? along : across;
                const met = x >= 0 && y >= 0 && x < width && y < height && (turned ? mask[y * width + x] === wanted : mask[y * width + x] === 1);

                if (!own && met)
                {
                    return Math.max(0, step);
                }
            }
        }

        return -1;
    }

    // What an end of a chain comes to: 1 for a corner with a kept chain that runs the
    // other way, 2 where the chain's own dashes go on past that chain, a crossing, and 0
    // for neither. A chain of two dashes counts only chains of three or more.
    function findCorner(chain: DashChain, forward: boolean): number
    {
        const reach = Math.round(2.5 * chain.dash);
        const end = forward ? chain.to - 1 : chain.from;
        const middle = Math.floor((chain.near + chain.far) / 2);
        const own = chain.upright ? 2 : 1;

        for (const other of chains)
        {
            if (!other.alive || other.upright === chain.upright || (chain.full !== true && other.full !== true))
            {
                continue;
            }

            const apart = forward ? other.near - end : end - (other.far - 1);

            if (apart < -reach / 2 || apart > reach || middle < other.from - reach || middle >= other.to + reach)
            {
                continue;
            }

            // On past it: a dash of this chain's own direction in its column, beyond.
            const beyond = forward ? other.far : other.near - 1;

            for (let step = 1; step <= reach; step++)
            {
                const along = forward ? beyond + step : beyond - step;

                for (let across = middle - 1; across <= middle + 1; across++)
                {
                    const x = chain.upright ? across : along;
                    const y = chain.upright ? along : across;

                    if (x >= 0 && y >= 0 && x < width && y < height && dashed[y * width + x] === own)
                    {
                        return 2;
                    }
                }
            }

            return 1;
        }

        return 0;
    }

    // Whether lines cross a chain in two places or more: ink on both sides of it at once.
    function isCrossed(chain: DashChain): boolean
    {
        let crossings = 0;
        let crossed = false;

        for (let along = chain.from; along < chain.to; along++)
        {
            const both = isInk(dark.data, chain, along, chain.near - 3) && isInk(dark.data, chain, along, chain.far + 2);

            crossings += both && !crossed ? 1 : 0;
            crossed = both;
        }

        return crossings >= 2;
    }

    for (const chain of chains)
    {
        chain.alive = !isCrossed(chain);
    }

    // A chain with an end that meets nothing goes, and what it was met by may go with it.
    let dropped = true;

    while (dropped)
    {
        dropped = false;
        work.set(dark.data);

        for (const chain of chains)
        {
            if (chain.alive)
            {
                fill(chain, chain.from, chain.to);
            }
        }

        for (const chain of chains)
        {
            // Each end meets ink, and one of them a dashed line that runs the other way,
            // which it does not run on past: a corner of the nest. The dashed rules of a
            // time scale end on the frames of the scale, top and bottom, and cross the
            // dashed branch of a ghost lineage where they meet it; without this they were
            // drawn solid across the tree (Bellardini 2025, three rules and all eight
            // splits lost).
            const ahead = chain.alive ? findCorner(chain, true) : 0;
            const behind = chain.alive ? findCorner(chain, false) : 0;
            const cornered = (ahead === 1 || behind === 1) && ahead !== 2 && behind !== 2;

            if (chain.alive && (probe(chain, true) < 0 || probe(chain, false) < 0 || !cornered))
            {
                chain.alive = false;
                dropped = true;
            }
        }
    }

    let level = 0;
    let upright = 0;

    for (const chain of chains)
    {
        level += chain.alive && !chain.upright ? 1 : 0;
        upright += chain.alive && chain.upright ? 1 : 0;
    }

    if (level === 0 || upright === 0)
    {
        return { image, lines: 0 };
    }

    settled = true;

    for (const chain of chains)
    {
        if (chain.alive)
        {
            fill(chain, chain.from, chain.to);
        }
    }

    // Each kept chain runs on to what its ends meet, the nearest first: a stem that ends
    // just short of a bar's last dash meets the bar once the bar has run on to it, and
    // looked for before that it met the next bar down.
    const ends = new Array<Array<number>>();

    for (let index = 0; index < chains.length; index++)
    {
        if (chains[index].alive)
        {
            ends.push([index, 0], [index, 1]);
        }
    }

    while (ends.length > 0)
    {
        let nearest = -1;
        let least = Infinity;

        for (let at = 0; at < ends.length; at++)
        {
            const step = probe(chains[ends[at][0]], ends[at][1] === 1);

            if (step >= 0 && step < least)
            {
                least = step;
                nearest = at;
            }
        }

        if (nearest < 0)
        {
            break;
        }

        const chain = chains[ends[nearest][0]];
        const through = chain.far - chain.near;

        // On through what it meets by a line's breadth, so that two lines that meet at a
        // corner overlap there.
        if (ends[nearest][1] === 1)
        {
            fill(chain, chain.to, chain.to + least + through);
        }
        else
        {
            fill(chain, chain.from - least - through, chain.from);
        }

        ends.splice(nearest, 1);
    }

    // And the short pieces among them: a dash or two of a stem between two bars, or a
    // dash of another length in a bar, joined to the ink it points at on each side. Pass
    // after pass, since one joined gives the next something to meet.
    const pieces = new Array<DashChain>();

    for (const component of small)
    {
        const { box } = component;
        const wide = box.x1 - box.x0;
        const tall = box.y1 - box.y0;

        if ((wide < 1.5 * tall && tall < 1.5 * wide) || Math.min(wide, tall) > 8 || component.area < 0.6 * wide * tall)
        {
            continue;
        }

        // Only beside the nest: within a dash or two of a kept chain.
        let beside = false;

        for (const chain of chains)
        {
            const chainBox = chain.upright ? { x0: chain.near, y0: chain.from, x1: chain.far, y1: chain.to } : { x0: chain.from, y0: chain.near, x1: chain.to, y1: chain.far };

            beside = beside || (chain.alive && box.x1 >= chainBox.x0 - longest && box.x0 <= chainBox.x1 + longest && box.y1 >= chainBox.y0 - longest && box.y0 <= chainBox.y1 + longest);
        }

        if (beside)
        {
            pieces.push(tall > wide
                ? { upright: true, from: box.y0, to: box.y1, near: box.x0, far: box.x1, dash: tall, alive: true }
                : { upright: false, from: box.x0, to: box.x1, near: box.y0, far: box.y1, dash: wide, alive: true });
        }
    }

    for (let pass = 0; pass < 4; pass++)
    {
        for (const piece of pieces)
        {
            // What it meets is the nest's own lines: a dash of a dotted rule beside a
            // dashed branch meets the branch on one side and the rule's next dash on the
            // other (Bellardini 2025, three rules joined to a ghost lineage they cross).
            const ahead = piece.alive ? probe(piece, true, false, true) : -1;
            const behind = piece.alive ? probe(piece, false, false, true) : -1;

            if (ahead >= 0 && behind >= 0 && ahead + behind > 0)
            {
                fill(piece, piece.from - behind - (piece.far - piece.near), piece.to + ahead + (piece.far - piece.near));
                piece.alive = false;
            }
        }
    }

    // Inside a nest of many lines the pieces left are joined by where they are, and not by
    // their look: a stem one dash long stands on the dash it leaves as one piece shaped
    // like an L or a T, no dash by any test, and its bar is then a dash short of its
    // corner (Herne 2019, five lines of the nest left dashed so). Within the box the kept
    // lines span, ink of the nest and of small pieces is joined along rows and columns
    // across a gap of a dash's length and a quarter; two of the nest's lines that run side
    // by side are not joined to one another. Only in a nest worth the name, three kept lines each way: one
    // ghost lineage crossed by the dashed rules of a time scale keeps two or three lines
    // in all, and its rules' dashes would be joined (Bellardini 2025, Tortosa 2014).
    if (level >= 3 && upright >= 3)
    {
        const dashes = new Array<number>();
        const nestBox = { x0: width, y0: height, x1: 0, y1: 0 };

        for (const chain of chains)
        {
            if (!chain.alive)
            {
                continue;
            }

            dashes.push(chain.dash);
            nestBox.x0 = Math.min(nestBox.x0, chain.upright ? chain.near : chain.from);
            nestBox.x1 = Math.max(nestBox.x1, chain.upright ? chain.far : chain.to);
            nestBox.y0 = Math.min(nestBox.y0, chain.upright ? chain.from : chain.near);
            nestBox.y1 = Math.max(nestBox.y1, chain.upright ? chain.to : chain.far);
        }

        dashes.sort(compareNumbers);

        const widest = Math.round(1.25 * dashes[Math.floor(dashes.length / 2)]);

        // And a gap and a few pixels past the box each way: the line of the tree that a
        // line of the nest runs on from begins just outside it.
        nestBox.x0 = Math.max(0, nestBox.x0 - widest - 5);
        nestBox.y0 = Math.max(0, nestBox.y0 - widest - 5);
        nestBox.x1 = Math.min(width, nestBox.x1 + widest + 5);
        nestBox.y1 = Math.min(height, nestBox.y1 + widest + 5);
        // What may be joined: the nest's lines and the small pieces of ink, no larger
        // either way than a dash and a line's breadth: a dash, or a dash with the stem
        // that leaves it. The letters of a clade's name printed inside the nest are taller than
        // that, and were joined into solid bars (Li 2011, "MACRONARIA").
        const largest = dashes[Math.floor(dashes.length / 2)] + 4;
        const joinable = new Uint8Array(width * height);

        for (let y = nestBox.y0; y < nestBox.y1; y++)
        {
            for (let x = nestBox.x0; x < nestBox.x1; x++)
            {
                const label = labeling.labels[y * width + x];

                if (label > 0)
                {
                    const { box, area } = labeling.components[label - 1];

                    joinable[y * width + x] = box.x1 - box.x0 <= largest && box.y1 - box.y0 <= largest && area >= 4 ? 1 : 0;
                }
            }
        }

        // Whether the ink at a place runs on across the line being joined along, for a
        // length or more: the place is on a line that crosses, not at the end of a dash.
        function runsAcross(x: number, y: number, alongX: boolean, length: number): boolean
        {
            let run = 1;

            for (const way of [-1, 1])
            {
                for (let step = 1; step <= length; step++)
                {
                    const atX = alongX ? x : x + way * step;
                    const atY = alongX ? y + way * step : y;

                    if (atX < 0 || atY < 0 || atX >= width || atY >= height || work[atY * width + atX] === 0)
                    {
                        break;
                    }

                    run++;
                }
            }

            return run >= length;
        }

        // Whether the ink at a place runs along the line being joined for five pixels or
        // more, longer than a line is thick: the place is the end of a dash on that line.
        function runsAlong(x: number, y: number, alongX: boolean, length = 5): boolean
        {
            let run = 1;

            for (const way of [-1, 1])
            {
                for (let step = 1; step < length; step++)
                {
                    const atX = alongX ? x + way * step : x;
                    const atY = alongX ? y : y + way * step;

                    if (atX < 0 || atY < 0 || atX >= width || atY >= height || work[atY * width + atX] === 0)
                    {
                        break;
                    }

                    run++;
                }
            }

            return run >= length;
        }

        // The dashes of each line first, end to end, so that every line is whole before
        // the corners are looked at: a line still in dashes does not show as one that
        // crosses, and a row between two such lines joined them through a gap of each.
        for (let pass = 0; pass < 4; pass++)
        {
            const ends = pass < 2;

            for (const alongX of [true, false])
            {
                const lines = alongX ? nestBox.y1 - nestBox.y0 : nestBox.x1 - nestBox.x0;
                const length = alongX ? nestBox.x1 - nestBox.x0 : nestBox.y1 - nestBox.y0;

                for (let line = 0; line < lines; line++)
                {
                    let last = -1;
                    let lastAcross = false;
                    let lastDashEnd = false;
                    let lastMine = false;
                    let lastAlong = false;

                    for (let position = 0; position < length; position++)
                    {
                        const x = alongX ? nestBox.x0 + position : nestBox.x0 + line;
                        const y = alongX ? nestBox.y0 + line : nestBox.y0 + position;
                        const index = y * width + x;

                        if (work[index] === 0)
                        {
                            continue;
                        }

                        const mine = nest[index] === 1 || joinable[index] === 1;
                        // Two lines of the nest that run side by side are not joined to
                        // one another: each crosses the row, and neither runs along it.
                        const across = nestWay[index] === (alongX ? 2 : 1) || runsAcross(x, y, alongX, 2 * widest);

                        const dashEnd = !ends || runsAlong(x, y, alongX);

                        // A line of the tree that is no part of the nest is joined to as
                        // well, where it runs along the row and the nest's ink meets its
                        // end: a solid branch that goes on in dashes.
                        // Such a line runs on for two gaps' length at the least: the stroke
                        // of a letter printed across the nest is shorter, and the letters
                        // of a clade's name were joined one to the next into a solid bar
                        // (Li 2011, "MACRONARIA").
                        const paired = (mine && lastMine) || (mine && lastAlong) || (lastMine && runsAlong(x, y, alongX, 2 * widest));

                        if (paired && last >= 0 && position - last - 1 >= 1 && position - last - 1 <= widest && !(across && lastAcross) && dashEnd && lastDashEnd)
                        {
                            for (let between = last + 1; between < position; between++)
                            {
                                const at = alongX ? y * width + nestBox.x0 + between : (nestBox.y0 + between) * width + x;

                                work[at] = 1;
                                nest[at] = 1;
                                nestWay[at] = alongX ? 1 : 2;
                            }
                        }

                        last = position;
                        lastMine = mine;
                        lastAlong = runsAlong(x, y, alongX, 2 * widest);
                        lastAcross = across;
                        lastDashEnd = dashEnd;
                    }
                }
            }
        }
    }

    const joined = new Uint8ClampedArray(data);

    for (let index = 0; index < width * height; index++)
    {
        if (work[index] === 1 && dark.data[index] === 0)
        {
            joined[4 * index] = 0;
            joined[4 * index + 1] = 0;
            joined[4 * index + 2] = 0;
            joined[4 * index + 3] = 255;
        }
    }

    return { image: { width, height, data: joined }, lines: level + upright };
}
