/**
 * Tones that tell the mark of a tip's range, and a node's disc, from the ground.
 */

/**
 * Least difference in color, summed over the channels, between a bar and the ground above
 * and below it.
 */
export const barContrast = 40;

/**
 * Darkest a stub's ink is not: at or above this luminance a pixel is ground.
 */
export const stubDarkest = 128;

/**
 * Brightest channel a pixel of a node's black disc may have.
 */
export const discDarkest = 100;

/**
 * Least spread between a pixel's channels for it to be a mark by its color alone.
 */
export const stubColored = 100;
