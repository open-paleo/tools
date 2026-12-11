/**
 * Draws the lines of nodes over an image, and keeps the length of the shortest upright
 * drawn for a pie.
 */

import type { RgbaImage } from "../types.ts";

/**
 * A pen that draws level lines and uprights of one thickness on a copy of an image.
 */
export class LinePen
{
    /**
     * Width of the image.
     */
    readonly width: number;

    /**
     * Height of the image.
     */
    readonly height: number;

    /**
     * The pixels drawn on: a copy of the image's.
     */
    readonly data: Uint8ClampedArray;

    /**
     * Thickness of the lines drawn.
     */
    readonly thickness: number;

    /**
     * Half the thickness, rounded down.
     */
    readonly half: number;

    /**
     * Whether the uprights of the node being drawn are counted: a pie's are, a box's are not.
     */
    counted = false;

    /**
     * How far apart two uprights of one pie may stand and be one: a quarter of the pie,
     * and any distance on a small pie, whose lines are met a few pixels off wherever they
     * leave it (Zhang 2024).
     */
    aside: number;

    /**
     * The shortest upright drawn for a pie, in pixels, or infinity.
     */
    shortestUpright = Infinity;

    /**
     * The uprights drawn for one pie, those in one column taken together from the highest
     * to the lowest: its node's uprights. Column by column: a branch that leaves from the
     * pie's shoulder has an upright of its own, a third of the node's in length (Sallam
     * 2018, Saltasaurus).
     */
    private readonly spans = new Array<Array<number>>();

    /**
     * Makes a pen.
     *
     * @param image - The image; its pixels are copied.
     * @param thickness - Thickness of the lines to draw.
     */
    constructor(image: RgbaImage, thickness: number)
    {
        this.width = image.width;
        this.height = image.height;
        this.data = new Uint8ClampedArray(image.data);
        this.thickness = thickness;
        this.half = Math.floor(thickness / 2);
        this.aside = thickness;
    }

    /**
     * Paints a rectangle in one gray.
     *
     * @param x0 - One side.
     * @param y0 - One end.
     * @param x1 - The other side, inclusive.
     * @param y1 - The other end, inclusive.
     * @param value - The gray.
     */
    paint(x0: number, y0: number, x1: number, y1: number, value: number): void
    {
        const { width, height, data } = this;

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

    /**
     * Draws a level line.
     *
     * @param x0 - Where it begins.
     * @param x1 - Where it ends.
     * @param y - Its row.
     */
    drawAcross(x0: number, x1: number, y: number): void
    {
        this.paint(x0 - this.half, y - this.half, x1 + this.half, y - this.half + this.thickness - 1, 0);
    }

    /**
     * Closes the uprights of the node that was drawn: where they are counted, the shortest
     * that is longer than two lines are thick is kept.
     */
    closeSpan(): void
    {
        for (const [, top, bottom] of this.counted ? this.spans : [])
        {
            if (bottom - top > 2 * this.thickness)
            {
                this.shortestUpright = Math.min(this.shortestUpright, bottom - top);
            }
        }

        this.spans.length = 0;
    }

    /**
     * Draws an upright, and takes it together with the node's others in its column.
     *
     * @param x - Its column.
     * @param y0 - Where it begins.
     * @param y1 - Where it ends.
     */
    drawUpright(x: number, y0: number, y1: number): void
    {
        this.paint(x - this.half, y0 - this.half, x - this.half + this.thickness - 1, y1 + this.half, 0);

        for (const span of this.spans)
        {
            if (Math.abs(span[0] - x) <= this.aside)
            {
                span[1] = Math.min(span[1], y0);
                span[2] = Math.max(span[2], y1);

                return;
            }
        }

        this.spans.push([x, Math.min(y0, y1), Math.max(y0, y1)]);
    }
}
