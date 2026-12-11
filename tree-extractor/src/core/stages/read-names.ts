/**
 * Reads the labels, calibrates the axis, and checks and judges the finished reading.
 */

import { measureTextMarks } from "../profile.ts";
import { checkTipAlignment } from "../alignment.ts";
import { dropLooseTips } from "../decorations.ts";
import { assignPixelLengths, chooseRoot, refreshDisconnectedIssues } from "../tree.ts";
import { assignAges, calibrateAxis } from "../timescale.ts";
import { paintMask, subtractMask } from "../raster.ts";
import { readLabels, restoreCladeNames } from "../labels.ts";
import { assessReading } from "../assess.ts";
import { joinFrameEdgeTips } from "../tips/node-tips.ts";
import { translateDocument } from "../geometry.ts";
import { removeNumericDebrisTips } from "../tips/debris-tips.ts";
import { assignLeftoverNames } from "../tips/leftover-names.ts";
import { runQualityChecks } from "../quality.ts";
import type { TracedFigure } from "./traced-figure.ts";

/**
 * Reads the labels and checks the finished reading.
 *
 * @param figure - The traced figure; its document is changed in place.
 */
export async function readNames(figure: TracedFigure): Promise<void>
{
    const { document, parameters, options, image, region, names, knownNames, knownClades, progress, gray, textInk, glyphHeight, thickness, slantedTrace, lineArtMask, slanted, recordLap } = figure;

    if (options.ocr)
    {
        // Slanted names that had passed for line art stay in the image that is read.
        const erased = paintMask(gray, slanted === null ? lineArtMask : subtractMask(lineArtMask, slanted.lettering), 255);
        // Large letters need no upscaling for Tesseract and cost it time in proportion to their
        // area, so the scale brings letters to about the target height and no further.
        const ocrScale = Math.min(parameters.ocrScale, Math.max(1, parameters.ocrGlyphTarget / glyphHeight));
        await readLabels(document, erased, options.ocr, ocrScale, names, knownNames, progress, knownClades);

        const cladeNames = restoreCladeNames(document, names.length > 0);

        if (cladeNames > 0)
        {
            document.qc.push({ severity: "info", code: "clade-names-restored", message: `${cladeNames} clade name(s) printed against a node, taken for tips, were given to their nodes`, subject: null });
        }

        // A slanted figure's leader lines to bracketed numbers run the tips' way and read as
        // numbers; they are debris whatever their length.
        removeNumericDebrisTips(document, slantedTrace === null ? 3 * glyphHeight : Infinity, slantedTrace === null && parameters.dropDebris ? 3 * glyphHeight : 0);

        // Reading the labels can turn a piece's tips into debris, and says which piece is the
        // tree; the main tree is chosen again, by named tips first.
        if (chooseRoot(document, true))
        {
            document.qc.push({ severity: "info", code: "root-changed", message: `the main tree is now ${document.root ?? ""}, the piece with the most tips once labels were read`, subject: document.root });
        }

        assignLeftoverNames(document, names);

        // The two lines of a framed range box, each traced to a tip of its own.
        document.qc.push(...(slantedTrace === null ? joinFrameEdgeTips(document, image) : []));
        measureTextMarks(document.profile, document, textInk, glyphHeight);

        if (document.profile.timeScaled.axis !== null)
        {
            document.profile.timeScaled.calibration = await calibrateAxis(document, textInk, gray, options.ocr, glyphHeight, thickness);

            if (document.profile.timeScaled.calibration !== null)
            {
                document.qc.push(...assignAges(document, document.profile.timeScaled.calibration));
            }
        }

        recordLap("ocr");
    }

    document.qc.push(...checkTipAlignment(document));

    // A phylogram with no readable axis still says something by its branch lengths; they are
    // written in pixels.
    if (document.profile.timeScaled.calibration === null && !document.profile.tipAlignment.aligned && slantedTrace === null && document.root !== null)
    {
        const assigned = assignPixelLengths(document);

        if (assigned > 0)
        {
            document.qc.push({ severity: "info", code: "branch-lengths-pixels", message: `tips are not aligned and no time axis was read, so the ${assigned} branch length(s) are written in pixels`, subject: null });
        }
    }

    document.qc.push(...dropLooseTips(document));
    runQualityChecks(document);

    // The checks about loose pieces are made again now that every step has had its say.
    refreshDisconnectedIssues(document);

    // And the reading as a whole is judged, first in the list.
    const doubt = assessReading(document, names.length > 0, options.ocr !== undefined && options.ocr !== null);

    if (doubt !== null)
    {
        document.qc.unshift(doubt);
    }

    if (region !== null)
    {
        translateDocument(document, region.x0, region.y0);
    }
}
