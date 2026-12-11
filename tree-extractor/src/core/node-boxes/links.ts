/**
 * The lines and the other boxes that meet each box.
 */

import type { RgbaImage } from "../types.ts";
import type { BoxLink, LetteredBox } from "./boxes.ts";
import { compareNumbers, measureRadius } from "./boxes.ts";
import type { SurveyInk } from "./survey-ink.ts";

/**
 * What the search for links reads, and the breadths of the lines it meets.
 */
type LinkSearch = {
    /**
     * Width of the figure.
     */
    width: number;

    /**
     * Height of the figure.
     */
    height: number;

    /**
     * The pixels of the figure.
     */
    data: Uint8ClampedArray;

    /**
     * Dark pixels: lines and lettering.
     */
    dark: Uint8Array;

    /**
     * Colored pixels.
     */
    colored: Uint8Array;

    /**
     * Solid ink of any color.
     */
    solid: Uint8Array;

    /**
     * Side of the square that boxes are opened with.
     */
    size: number;

    /**
     * Whether small discs are looked for in place of the usual ones.
     */
    smallDiscs: boolean;

    /**
     * Side of the square that discs were opened with.
     */
    discSize: number;

    /**
     * The breadth of each line that was met; added to as lines are met.
     */
    breadths: Array<number>;
};

/**
 * Whether a pixel is dark ink.
 *
 * @param search - What the search for links reads.
 * @param x - Column.
 * @param y - Row.
 * @returns True when it is.
 */
function isDark(search: LinkSearch, x: number, y: number): boolean
{
    return x >= 0 && y >= 0 && x < search.width && y < search.height && search.dark[y * search.width + x] === 1;
}

/**
 * The lines that meet each box: dark ink just outside an edge that goes on away from it.
 *
 * @param search - What the search for links reads.
 * @param lettered - The box; its links are added to.
 */
function addLineLinks(search: LinkSearch, lettered: LetteredBox): void
{
    const { size, breadths } = search;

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

                near = isDark(search, nearX, nearY);
                beyond = isDark(search, farX, farY);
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

/**
 * A line may also come down beside a box and end against its side, where the box was
 * set a little off the line (Vila 2022, the stem into the box at Maxakalisaurus). It
 * shows as dark ink along a side that begins beyond one corner and ends short of the
 * other.
 *
 * @param search - What the search for links reads.
 * @param lettered - The box; its links are added to.
 */
function addEndingLinks(search: LinkSearch, lettered: LetteredBox): void
{
    const { size } = search;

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

                near = isDark(search, x, y);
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

/**
 * The lines that meet a disc are looked for around its rim, not its square: the
 * corners of the square hold the lines of whatever stands beside it. A line shows as a
 * short run of dark ink just off the rim that is still there a little further out. It
 * may leave along a chord, level or upright, so further out it is looked for a little
 * to either side as well as straight on.
 *
 * @param search - What the search for links reads.
 * @param lettered - The box; its links are added to.
 */
function addRimLinks(search: LinkSearch, lettered: LetteredBox): void
{
    const { size, smallDiscs, discSize, breadths } = search;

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

        between[step] = isDark(search, Math.round(centerX + (radius + 7) * Math.cos(angle)), Math.round(centerY + (radius + 7) * Math.sin(angle))) ? 1 : 0;

        near[step] = isDark(search, Math.round(centerX + (radius + 3) * Math.cos(angle)), Math.round(centerY + (radius + 3) * Math.sin(angle))) ? 1 : 0;
        far[step] = isDark(search, Math.round(centerX + (radius + 10) * Math.cos(angle)), Math.round(centerY + (radius + 10) * Math.sin(angle))) ? 1 : 0;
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
 *
 * @param search - What the search for links reads.
 * @param x - Column.
 * @param y - Row.
 * @returns True when there is.
 */
function isInkNear(search: LinkSearch, x: number, y: number): boolean
{
    let inked = false;

    for (let offsetY = -2; offsetY <= 2 && !inked; offsetY++)
    {
        for (let offsetX = -2; offsetX <= 2 && !inked; offsetX++)
        {
            inked = isDark(search, x + offsetX, y + offsetY);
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
 *
 * @param search - What the search for links reads.
 * @param upright - The link at the top or foot of the one disc.
 * @param level - The link at the side of the other.
 * @returns True when one line runs round the corner.
 */
function isCornerBetween(search: LinkSearch, upright: BoxLink, level: BoxLink): boolean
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
        if (!isInkNear(search, x, at))
        {
            return false;
        }
    }

    for (let at = x; at !== level.rim.x; at += along)
    {
        if (!isInkNear(search, at, y))
        {
            return false;
        }
    }

    return !isInkNear(search, x, y + 8 * down) && !isInkNear(search, x - 8 * along, y);
}

/**
 * Finds the side of a dot its tip's name is on: the side with ink within three dots'
 * breadth of it, at its height.
 *
 * @param search - What the search for links reads.
 * @param dotX - Column of the dot.
 * @param dotY - Row of the dot.
 * @param across - Breadth of the dot.
 * @returns The side, or null when neither has ink.
 */
function findNameSide(search: LinkSearch, dotX: number, dotY: number, across: number): "left" | "right" | null
{
    const { width, height, dark } = search;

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
 *
 * @param search - What the search for links reads.
 * @param lettered - The disc; its links are changed.
 */
function addDotLinks(search: LinkSearch, lettered: LetteredBox): void
{
    const { width, height, solid, discSize } = search;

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

            lettered.links.push({ side: level ? (dotX > centerX ? "right" : "left") : (dotY > centerY ? "bottom" : "top"), at: level ? dotY : along, neighbor: null, rim: { x: along, y: dotY }, dot: { x: dotX, y: dotY, breadth: across, toward: level ? null : fromLeft !== fromRight ? (fromLeft ? "right" : "left") : findNameSide(search, dotX, dotY, across), ink: { x0: left, y0: top, x1: right + 1, y1: bottom + 1 } } });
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
 *
 * @param search - What the search for links reads.
 * @param lettered - The disc; its links are added to.
 */
function addMarkerLinks(search: LinkSearch, lettered: LetteredBox): void
{
    const { width, height, data, dark, colored, discSize } = search;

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

        lettered.links.push({ side: level ? (dotX > centerX ? "right" : "left") : (dotY > centerY ? "bottom" : "top"), at: level ? dotY : dotX, neighbor: null, rim: { x: dotX, y: dotY }, dot: { x: dotX, y: dotY, breadth: across, toward: level ? null : fromLeft !== fromRight ? (fromLeft ? "right" : "left") : findNameSide(search, dotX, dotY, across) } });
    }
}

/**
 * Meets each box and disc with the lines that end on it.
 *
 * @param search - What the search for links reads.
 * @param found - The boxes and the discs; their links are changed in place.
 */
function linkBoxesToLines(search: LinkSearch, found: Array<LetteredBox>): void
{
    const { smallDiscs, discSize } = search;

    for (const lettered of found)
    {
        if (lettered.round === true)
        {
            addRimLinks(search, lettered);

            if (!smallDiscs)
            {
                addDotLinks(search, lettered);
                addMarkerLinks(search, lettered);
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

                    if (isDark(search, link.at, y) || isDark(search, link.at - 1, y) || isDark(search, link.at + 1, y))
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
            addLineLinks(search, lettered);
            addEndingLinks(search, lettered);
        }
    }
}

/**
 * Two pies that touch are joined where they touch: a line runs from one node to the
 * other under them, and shows on neither rim.
 *
 * @param found - The boxes and the discs; their links are changed in place.
 */
function joinTouchingPies(found: Array<LetteredBox>): void
{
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
}

/**
 * The lines met at a pie's rim are sifted once all are known. Two things pass for
 * lines there and are none of the node's (Poole 2022 fig. 9, at Shuangmiaosaurus and
 * the two pies beside it):
 * - the rim of a neighboring pie that overlaps this one, and whatever is met within it;
 * - the two edges of a tip's square set hard against the pie, which are one branch.
 * A hairline is not put aside for being thin: tried, it took real lines with the
 * rules of the time scale (Poole 2022 fig. 9, 47 correct splits to 41).
 *
 * @param search - What the search for links reads.
 * @param found - The boxes and the discs; their links are changed in place.
 */
function siftRimLinks(search: LinkSearch, found: Array<LetteredBox>): void
{
    const { breadths } = search;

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
                if (isDark(search, fromX + step * stepX, fromY + step * stepY))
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

                        if (!isDark(search, x, y))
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
}

/**
 * Two pies that touch may have a branch drawn between them all the same: out of the
 * foot or the top of one, round a corner, and into the side of the other. The corner
 * is the join, and the touching is where the drawing ran short of room; joined both
 * ways, the two nodes made a ring (Sallam 2018, the pies of 0.05 and 0.12, and
 * Diamantinasaurus lost from the second).
 *
 * @param search - What the search for links reads.
 * @param found - The boxes and the discs; their links are changed in place.
 */
function joinPiesRoundCorners(search: LinkSearch, found: Array<LetteredBox>): void
{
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

                    cornered = cornered || isCornerBetween(search, upright, level);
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

                    cornered = cornered || isCornerBetween(search, upright, level);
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
}

/**
 * The boxes that stand against each other, with no line between.
 *
 * @param found - The boxes and the discs; their links are changed in place.
 */
function linkTouchingBoxes(found: Array<LetteredBox>): void
{
    const near = 4;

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
export function findBoxLinks(image: RgbaImage, ink: SurveyInk, smallDiscs: boolean, discSize: number, found: Array<LetteredBox>): Array<number>
{
    const { width, height, data } = image;
    const { dark, colored, solid, size } = ink;
    const breadths = new Array<number>();
    const search: LinkSearch = { width, height, data, dark, colored, solid, size, smallDiscs, discSize, breadths };

    linkBoxesToLines(search, found);
    joinTouchingPies(found);
    siftRimLinks(search, found);
    joinPiesRoundCorners(search, found);
    linkTouchingBoxes(found);

    return breadths;
}
