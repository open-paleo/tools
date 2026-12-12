/**
 * The survey of a figure for lettered boxes and pies on its nodes.
 */

import type { RgbaImage } from "../types.ts";
import type { LetteredBox, BoxSurvey } from "./boxes.ts";
import { compareNumbers } from "../raster.ts";
import type { SurveyInk } from "./survey-ink.ts";
import { prepareSurveyInk } from "./survey-ink.ts";
import { findBareInk } from "./bare-ink.ts";
import { findBoxesAndDiscs } from "./discs.ts";
import { findBoxLinks } from "./links.ts";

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
 * Surveys a figure for lettered boxes and for the thin colored pieces behind its drawing.
 *
 * @param image - The figure.
 * @param smallDiscs - Whether small discs are looked for in place of the usual ones.
 * @param ink - The figure's inks, where a survey before this one made them.
 * @returns The survey.
 */
export function surveyBoxes(image: RgbaImage, smallDiscs = false, ink: SurveyInk = prepareSurveyInk(image)): BoxSurvey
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
