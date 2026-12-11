/**
 * Measures the figure's profile and recovers the tips it gives away, before the labels
 * are read.
 */

import { applyProfileOverrides, measureProfile } from "../profile.ts";
import { recoverAlignedTips } from "../alignment.ts";
import { pairCenteredNames } from "../labels.ts";
import { joinLooseSisterTips, recoverDiscTips, recoverMiddleTips } from "../tips/node-tips.ts";
import { dropTipsBehindLine, dropAxisTips } from "../tips/axis-tips.ts";
import type { TracedFigure } from "./traced-figure.ts";

/**
 * Measures the profile and recovers the tips it gives away.
 *
 * @param figure - The traced figure; its document is changed in place.
 */
export function measureFigure(figure: TracedFigure): void
{
    const { document, parameters, image, tintImage, orientation, textInk, lineInk, glyphMask, fragmented, widened, glyphHeight, thickness, minHorizontalRun, bridgedGaps, slantedTrace, recordLap } = figure;

    // The profile is measured before labels are read, since reading them uses it (how far to
    // condense the crops); the parts that the read text can change are measured again after.
    document.profile = measureProfile({ image, tintImage, textInk, lineInk, glyphMask, glyphHeight, thickness, fragmented, widened, bridgedGaps, document });
    document.profile.orientation = orientation;

    if (slantedTrace !== null)
    {
        document.profile.layout = "slanted";
        document.profile.confidence.layout = 1;
    }

    applyProfileOverrides(document.profile, parameters.profileOverrides);
    // When the tips end on one line, a label row at that line with no tip is a missed branch;
    // it is looked for in the line ink and added before labels are read.
    document.qc.push(...recoverAlignedTips(document, lineInk, thickness, minHorizontalRun));
    document.qc.push(...(slantedTrace === null ? recoverDiscTips(document, image) : []));
    document.qc.push(...(slantedTrace === null ? joinLooseSisterTips(document) : []));
    document.qc.push(...(slantedTrace === null ? recoverMiddleTips(document, image) : []));
    document.qc.push(...dropAxisTips(document, glyphHeight));

    // Short names centered in a column of names, far along their tips' levels.
    if (slantedTrace === null)
    {
        const centered = pairCenteredNames(document);

        if (centered > 0)
        {
            document.qc.push({ severity: "info", code: "centered-names-paired", message: `${centered} tip(s) with no name were paired with a name further along their level, in the column of the names`, subject: null });
        }
    }

    if (slantedTrace !== null)
    {
        document.qc.push(...dropTipsBehindLine(document, glyphHeight));
    }

    recordLap("profile");
}
