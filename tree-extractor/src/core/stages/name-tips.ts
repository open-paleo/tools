/**
 * Pairs rows of text with tips and nodes, recovers tips that the names give away, and
 * drops what is no part of the tree.
 */

import { pruneDecorations } from "../decorations.ts";
import { chooseRoot } from "../tree.ts";
import { assignLabels, joinNamesUnderAges, pairShortNames } from "../labels.ts";
import { assignBoxedNames } from "../clade-boxes.ts";
import { carryTipsThroughBars, recoverRoundedEndTips } from "../tips/bar-tips.ts";
import { recoverSisterStubTips, recoverStubTips } from "../tips/stub-tips.ts";
import { cutRowsAtOwnBranches, cutRowsPastBlocks, partTallRowsAtTips } from "../tips/tip-rows.ts";
import { splitLadderNodes } from "../ladders.ts";
import { pairLevelNames, pairStackedNames } from "../level-names.ts";
import { joinInterruptedBranches, joinWrappedBranches, recoverElbowTips } from "../elbows.ts";
import { removeDebrisTips } from "../tips/debris-tips.ts";
import type { TracedFigure } from "./traced-figure.ts";

/**
 * Pairs rows of text with tips and nodes and chooses the main tree.
 *
 * @param figure - The traced figure; its document is changed in place.
 */
export function nameTips(figure: TracedFigure): void
{
    const { document, parameters, image, names, textInk, glyphHeight, slantedTrace, lineArtMask, recordLap } = figure;

    // A row that began with the solid bar of its tip's range begins at its letters.
    document.qc.push(...cutRowsPastBlocks(document, textInk));
    // And one that took in its tip's node and branch begins after the tip.
    document.qc.push(...cutRowsAtOwnBranches(document, textInk));
    // And a tall row that holds a tip's name with a clade's name beside it is parted.
    document.qc.push(...partTallRowsAtTips(document, textInk));
    // And one that begins with a node's age set over the start of the name.
    document.qc.push(...joinNamesUnderAges(document));
    assignLabels(document);
    // A name of two letters, where the paper's list holds one.
    pairShortNames(document, names);

    // A range bar too pale to be ink stands between a branch's end and its name.
    if (slantedTrace === null)
    {
        document.qc.push(...carryTipsThroughBars(document, image));
    }

    // A label left without a tip beside the end of an elbow gives away a second tip there.
    if (slantedTrace === null)
    {
        document.qc.push(...recoverElbowTips(document));
        document.qc.push(...joinWrappedBranches(document));
        document.qc.push(...joinInterruptedBranches(document));
    }

    // A clade's name printed on the box or band that shades it. A slanted figure's rows are
    // measured in turned frames, which the region search does not follow.
    if (slantedTrace === null)
    {
        assignBoxedNames(document, image);
    }

    // A slanted tree's spurs were pruned on the skeleton, and its labels pair less surely
    // (slanted text, tips at every depth), so an unlabelled tip is not debris there.
    if (slantedTrace === null && parameters.dropDebris)
    {
        removeDebrisTips(document, 3 * glyphHeight, glyphHeight);
    }

    // Clade brackets, axes and legends trace into small pieces beside the tree; they go now,
    // before any label of theirs is read.
    document.qc.push(...pruneDecorations(document));

    // A name left without a tip beside a node's line, with only the mark of its range
    // between. After the decorations go: a piece beside the tree may have held the name.
    if (slantedTrace === null)
    {
        document.qc.push(...recoverStubTips(document, image));
        document.qc.push(...recoverSisterStubTips(document, image));
        document.qc.push(...recoverRoundedEndTips(document, image));
        document.qc.push(...splitLadderNodes(document, image));
        const leveled = pairLevelNames(document, textInk, lineArtMask);

        document.qc.push(...leveled);
        document.qc.push(...(leveled.length === 0 ? pairStackedNames(document, textInk, lineArtMask) : []));
    }

    if (chooseRoot(document))
    {
        document.qc.push({ severity: "info", code: "root-changed", message: `the main tree is now ${document.root ?? ""}, the piece with the most tips once debris and decorations were removed`, subject: document.root });
    }

    recordLap("assign");
}
