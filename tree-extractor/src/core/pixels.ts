/**
 * Readers of single pixels that take a place off the image for blank, and a painter of
 * blocks: what the steps that walk an image pixel by pixel share.
 */

import type { RgbaImage } from "./types.ts";

/**
 * Reads the pixels of a mask.
 */
export class MaskReader
{
    /**
     * The mask's pixels: 1 where it is set.
     */
    private readonly data: Uint8Array;

    /**
     * Width of the mask.
     */
    private readonly width: number;

    /**
     * Height of the mask.
     */
    private readonly height: number;

    /**
     * Makes a reader.
     *
     * @param data - The mask's pixels.
     * @param width - Its width.
     * @param height - Its height.
     */
    constructor(data: Uint8Array, width: number, height: number)
    {
        this.data = data;
        this.width = width;
        this.height = height;
    }

    /**
     * Whether a pixel is set. A place off the mask is not.
     *
     * @param x - Column.
     * @param y - Row.
     * @returns True when it is.
     */
    isSet(x: number, y: number): boolean
    {
        return x >= 0 && y >= 0 && x < this.width && y < this.height && this.data[y * this.width + x] === 1;
    }
}

/**
 * Reads the pixels of an image as dark or not.
 */
export class ToneReader
{
    /**
     * The image's pixels.
     */
    private readonly data: Uint8ClampedArray;

    /**
     * Width of the image.
     */
    private readonly width: number;

    /**
     * Height of the image.
     */
    private readonly height: number;

    /**
     * The luminance a dark pixel is under.
     */
    private readonly darkest: number;

    /**
     * Makes a reader.
     *
     * @param image - The image.
     * @param darkest - The luminance a dark pixel is under.
     */
    constructor(image: RgbaImage, darkest: number)
    {
        this.data = image.data;
        this.width = image.width;
        this.height = image.height;
        this.darkest = darkest;
    }

    /**
     * Whether a pixel is dark. A place off the image is not.
     *
     * @param x - Column.
     * @param y - Row.
     * @returns True when it is.
     */
    isDark(x: number, y: number): boolean
    {
        const offset = 4 * (y * this.width + x);
        const { data } = this;

        return x >= 0 && y >= 0 && x < this.width && y < this.height && 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2] < this.darkest;
    }
}

/**
 * Paints a block of an image in one gray, opaque.
 *
 * @param data - The image's pixels; changed in place.
 * @param width - Its width.
 * @param height - Its height.
 * @param x0 - Left.
 * @param y0 - Top.
 * @param x1 - Right, exclusive.
 * @param y1 - Bottom, exclusive.
 * @param value - The gray.
 */
export function paintBlock(data: Uint8ClampedArray, width: number, height: number, x0: number, y0: number, x1: number, y1: number, value: number): void
{
    for (let y = Math.max(0, y0); y < Math.min(height, y1); y++)
    {
        for (let x = Math.max(0, x0); x < Math.min(width, x1); x++)
        {
            const offset = 4 * (y * width + x);

            data[offset] = value;
            data[offset + 1] = value;
            data[offset + 2] = value;
            data[offset + 3] = 255;
        }
    }
}
