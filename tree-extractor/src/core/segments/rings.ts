/**
 * Nodes drawn as open rings: the ring made a node's line, and its rim no branch.
 */

import type { Mask, Segment } from "../types.ts";
import { MaskReader } from "../pixels.ts";

/**
 * Drops the short horizontals that are stretches of a large open circle's rim. A node may
 * be marked with a circle taller than the type, and the flat stretches at its top and its
 * bottom are long enough to be traced as branches: each ends as a tip beside the circle,
 * and a name on that level is given to it (Hendrickx 2024, the circle of a family beside
 * the bar of its first genus).
 *
 * A horizontal no longer than the hollow is across is dropped where the hollow under it,
 * or over it, is 0.8 to 3 glyphs deep and round: as far left and right from its middle as
 * up and down, and nearer on each slant, as a circle is and a box is not.
 *
 * @param horizontals - Horizontal segments; changed in place.
 * @param ink - All dark ink.
 * @param glyph - Glyph height in pixels.
 * @param thickness - Line thickness in pixels.
 * @returns How many were dropped.
 */
export function dropRimSegments(horizontals: Array<Segment>, ink: Mask, glyph: number, thickness: number): number
{
    const { width, height, data } = ink;
    let dropped = 0;

    const pixels = new MaskReader(data, width, height);

    // How far the hollow runs from a point one way, to the ink that ends it; -1 with none
    // within three glyphs.
    function measureHollow(x: number, y: number, stepX: number, stepY: number): number
    {
        for (let step = 0; step <= 3 * glyph; step++)
        {
            if (pixels.isSet(x + step * stepX, y + step * stepY))
            {
                return step;
            }
        }

        return -1;
    }

    // Whether the hollow on one side of a segment is a circle's.
    function isRim(segment: Segment, way: number): boolean
    {
        const x = Math.round((segment.box.x0 + segment.box.x1) / 2);
        let y = way > 0 ? segment.box.y0 : segment.box.y1 - 1;
        let through = 0;

        // To the rim's ink within the box, which holds the arc's rise too, and through it.
        while (y >= segment.box.y0 && y < segment.box.y1 && !pixels.isSet(x, y))
        {
            y += way;
        }

        while (through <= thickness + 4 && pixels.isSet(x, y))
        {
            y += way;
            through++;
        }

        const deep = measureHollow(x, y, 0, way);

        if (through === 0 || through > thickness + 4 || deep < 0.8 * glyph || deep > 3 * glyph || segment.box.x1 - segment.box.x0 > deep)
        {
            return false;
        }

        const radius = deep / 2;
        const middle = y + way * Math.floor(radius);
        const slack = Math.max(2, radius / 5);

        if (Math.abs(measureHollow(x, middle, -1, 0) - radius) > slack || Math.abs(measureHollow(x, middle, 1, 0) - radius) > slack)
        {
            return false;
        }

        for (const [stepX, stepY] of [[1, 1], [1, -1], [-1, 1], [-1, -1]])
        {
            const slant = measureHollow(x, middle, stepX, stepY);

            if (slant < 0.55 * radius || slant > 0.85 * radius + 1)
            {
                return false;
            }
        }

        return true;
    }

    for (let index = horizontals.length - 1; index >= 0; index--)
    {
        const segment = horizontals[index];

        if (segment.box.x1 - segment.box.x0 <= 3 * glyph && (isRim(segment, 1) || isRim(segment, -1)))
        {
            horizontals.splice(index, 1);
            dropped++;
        }
    }

    return dropped;
}

/**
 * Draws the line of a node that is an open ring. A clade's node may be marked with a small
 * ring that the stem ends on, and each child leaves the ring's top or bottom through a few
 * pixels of upright before it turns toward its tip. No upright there is long enough to be
 * found, the stem ends as a tip, and the children hang from nothing (Diez Diaz 2025, the
 * ring of a subfamily with a tip above it and one below).
 *
 * Where a branch ends on the left of a ring, a hollow about a letter across with ink round
 * it, and one branch begins over the ring and one under it, each joined to the ring by ink
 * down its middle, a vertical is set through the ring from one to the other and the three
 * are carried to it. Nothing is done where an upright stands there already: a ring drawn on
 * a node's line needs none.
 *
 * @param verticals - Vertical segments; added to.
 * @param horizontals - Horizontal segments; changed in place.
 * @param ink - All dark ink.
 * @param glyph - Glyph height in pixels.
 * @param thickness - Line thickness in pixels.
 * @returns How many rings were given a line.
 */
export function drawRingNodes(verticals: Array<Segment>, horizontals: Array<Segment>, ink: Mask, glyph: number, thickness: number): number
{
    const { width, height, data } = ink;
    let highest = 0;
    let drawn = 0;

    const pixels = new MaskReader(data, width, height);

    // How far the hollow runs from a point one way, to the ink that ends it; -1 with none
    // within two glyphs.
    function measureHollow(x: number, y: number, stepX: number, stepY: number): number
    {
        for (let step = 0; step <= 2 * glyph; step++)
        {
            if (pixels.isSet(x + step * stepX, y + step * stepY))
            {
                return step;
            }
        }

        return -1;
    }

    for (const vertical of verticals)
    {
        highest = Math.max(highest, Number(vertical.id.slice(1)) || 0);
    }

    const added = new Array<Segment>();

    // Reads the ring whose hollow begins at a point, with the branch or the upright that
    // comes to it, and sets its line.
    function drawRing(start: number, level: number, stem: Segment | null, upright: Segment | null): boolean
    {
        const across = measureHollow(start, level, 1, 0);

        if (pixels.isSet(start, level) || across < 0.4 * glyph || across > 2 * glyph)
        {
            return false;
        }

        const center = start + Math.floor(across / 2);
        const up = measureHollow(center, level, 0, -1);
        const down = measureHollow(center, level, 0, 1);

        // Round: as far up and down from its middle as half across, to a third.
        if (up < 0 || down < 0 || Math.abs(up - across / 2) > Math.max(2, across / 3) || Math.abs(down - across / 2) > Math.max(2, across / 3))
        {
            return false;
        }

        // At an upright's end the hollow must be round on the slant as well: the space
        // between an upright and a short bracket beside it is a hollow too, with corners
        // (Wu 2015, on lines half as thick as the type is tall).
        if (upright !== null)
        {
            const reach = 0.85 * across / 2 + 1;

            for (const [stepX, stepY] of [[1, 1], [1, -1], [-1, 1], [-1, -1]])
            {
                const slant = measureHollow(center, level, stepX, stepY);

                if (slant < 0 || slant > reach)
                {
                    return false;
                }
            }
        }

        let standing = false;

        for (const vertical of verticals)
        {
            standing = standing || (vertical !== upright && Math.abs((vertical.box.x0 + vertical.box.x1) / 2 - center) <= across && vertical.box.y0 <= level + across && vertical.box.y1 >= level - across && vertical.box.y1 - vertical.box.y0 >= across);
        }

        if (standing)
        {
            return false;
        }

        let upper: Segment | null = null;
        let lower: Segment | null = null;

        for (const child of horizontals)
        {
            const middle = Math.round((child.box.y0 + child.box.y1) / 2);
            const away = Math.abs(middle - level);

            if (child === stem || added.includes(child) || child.box.x0 < center - thickness - 2 || child.box.x0 > center + across + glyph || away < across / 2 || away > across / 2 + 2.5 * glyph)
            {
                continue;
            }

            // Ink down the ring's middle from its rim to the branch's level.
            const way = middle < level ? -1 : 1;
            let joined = true;

            for (let y = level + way * ((way < 0 ? up : down) + 1); joined && (way < 0 ? y >= middle : y <= middle); y += way)
            {
                joined = pixels.isSet(center, y) || pixels.isSet(center - 1, y) || pixels.isSet(center + 1, y) || pixels.isSet(center - 2, y) || pixels.isSet(center + 2, y);
            }

            if (!joined)
            {
                continue;
            }

            if (way < 0)
            {
                upper = upper === null || child.box.y0 > upper.box.y0 ? child : upper;
            }
            else
            {
                lower = lower === null || child.box.y0 < lower.box.y0 ? child : lower;
            }
        }

        if (upper === null || lower === null)
        {
            return false;
        }

        highest++;
        verticals.push({ id: `v${highest}`, orientation: "vertical", box: { x0: center - 1, y0: upper.box.y0, x1: center + 1, y1: lower.box.y1 } });
        upper.box.x0 = center - 1;
        lower.box.x0 = center - 1;

        if (stem !== null)
        {
            stem.box.x1 = center + 1;
        }
        else if (upright !== null)
        {
            // The step from the upright's end to the ring's line, through the ring's middle.
            added.push({ id: "", orientation: "horizontal", box: { x0: upright.box.x1, y0: level - Math.floor(thickness / 2), x1: center + 1, y1: level - Math.floor(thickness / 2) + thickness } });
        }

        return true;
    }

    for (const stem of horizontals)
    {
        const level = Math.round((stem.box.y0 + stem.box.y1) / 2);
        let start = stem.box.x1 - 2;

        // Past the ring's near side, into the hollow.
        while (start <= stem.box.x1 + thickness + 4 && pixels.isSet(start, level))
        {
            start++;
        }

        drawn += drawRing(start, level, stem, null) ? 1 : 0;
    }

    // The same where the stem is an upright that ends against the ring's side: the line of
    // the node before, run down to the ring of a clade inside it (Diez Diaz 2025, the ring
    // of a subfamily at the foot of its family's line). The ring's middle lies up to a
    // glyph short of the upright's end.
    for (const upright of [...verticals])
    {
        let found = false;

        for (const end of [upright.box.y1, upright.box.y0])
        {
            for (let back = 0; back <= glyph && !found && upright.box.y1 - upright.box.y0 >= 2 * glyph; back++)
            {
                const level = end === upright.box.y1 ? end - back : end + back;
                let start = upright.box.x1 - 1;

                // From the upright's own ink through the ring's near side, into the hollow.
                while (start <= upright.box.x1 + thickness + 4 && pixels.isSet(start, level))
                {
                    start++;
                }

                found = start > upright.box.x1 && drawRing(start, level, null, upright);
            }
        }

        drawn += found ? 1 : 0;
    }

    let last = 0;

    for (const horizontal of horizontals)
    {
        last = Math.max(last, Number(horizontal.id.slice(1)) || 0);
    }

    for (const step of added)
    {
        last++;
        step.id = `h${last}`;
        horizontals.push(step);
    }

    return drawn;
}
