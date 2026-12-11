/**
 * Boxes and discs on the nodes of a figure, and the lines that meet them.
 */

import type { Box } from "../types.ts";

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
 * What was found of boxes on a figure.
 */
export type BoxSurvey = {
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
 * Orders numbers ascending.
 *
 * @param first - A number.
 * @param second - Another.
 * @returns Negative, zero or positive.
 */
export function compareNumbers(first: number, second: number): number
{
    return first - second;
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
export function measureRadius(box: Box, discSize: number): number
{
    const found = Math.max(box.x1 - box.x0, box.y1 - box.y0) / 2;

    return found + Math.max(0, found - Math.sqrt(Math.max(0, found * found - (discSize * discSize) / 4))) + 1;
}
