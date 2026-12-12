/**
 * Names of the paper's list given to the tips that are left without one.
 */

import type { ExtractionDocument, Tip } from "../types.ts";
import { isCladeName, isHigherTaxonName } from "../labels.ts";
import { normalizeName, scoreName } from "../matching.ts";

/**
 * Pairs tips whose label matched nothing confidently with the names no other tip took. Every
 * name is used once, so once the confident matches are made the leftovers can be paired by
 * best similarity, weakest last, as long as the pairing is not a toss-up.
 *
 * @param document - Document updated in place.
 * @param names - The closed list of names.
 */
export function assignLeftoverNames(document: ExtractionDocument, names: Array<string>): void
{
    if (names.length === 0)
    {
        return;
    }

    const taken = new Set<string>();
    const open = new Array<Tip>();

    for (const tip of document.tips)
    {
        if (tip.match !== null && tip.match.accepted)
        {
            taken.add(tip.match.name);
        }
        else if (tip.label !== null && !isCladeName(tip.label) && !isHigherTaxonName(tip.label))
        {
            open.push(tip);
        }
    }

    const free = new Array<string>();

    for (const name of names)
    {
        if (!taken.has(name))
        {
            free.push(name);
        }
    }

    let paired = 0;
    let changed = true;

    // Each round pairs every tip whose best free name is clear of its second-best, then the
    // taken names drop out and the remaining tips are tried again with fewer choices.
    while (changed)
    {
        changed = false;

        for (const tip of [...open])
        {
            const label = normalizeName(tip.label ?? "");
            let bestName: string | null = null;
            let bestScore = 0.4;
            let runnerUp = 0;

            for (const name of free)
            {
                const score = scoreName(label, normalizeName(name));

                if (score > bestScore)
                {
                    runnerUp = bestScore;
                    bestScore = score;
                    bestName = name;
                }
                else if (score > runnerUp)
                {
                    runnerUp = score;
                }
            }

            if (bestName === null || bestScore - runnerUp < 0.05)
            {
                continue;
            }

            tip.match = { name: bestName, similarity: bestScore, margin: bestScore - runnerUp, accepted: true, source: "list" };
            open.splice(open.indexOf(tip), 1);
            free.splice(free.indexOf(bestName), 1);
            paired++;
            changed = true;
        }
    }

    if (paired > 0)
    {
        document.qc.push({ severity: "info", code: "leftover-names", message: `${paired} tip(s) paired with the remaining names by elimination; check them`, subject: null });
    }

    // One tip and one name left, on a tree with as many tips as the list has names: the
    // name is the tip's whatever was read there, or nothing was (Arcucci 2003 fig. 4,
    // a name whose letters touch the names on both sides and make no row).
    let last: Tip | null = null;
    let unnamed = 0;

    for (const tip of document.tips)
    {
        if (tip.match === null || !tip.match.accepted)
        {
            last = tip;
            unnamed++;
        }
    }

    // Not a tip with a line of the tree beyond its end at its height: that is a stub inside
    // the tree, and the tip the name belongs to was not traced (Dyer 2023 fig. 21, a stub
    // near the root given the last name, and eight splits wrong with it).
    let outermost = true;

    for (const vertical of last === null ? [] : document.verticals)
    {
        outermost = outermost && !(vertical.box.x0 > (last as Tip).x + 2 && vertical.box.y0 <= (last as Tip).y && vertical.box.y1 >= (last as Tip).y);
    }

    if (last !== null && outermost && unnamed === 1 && free.length === 1 && names.length === document.tips.length)
    {
        last.match = { name: free[0], similarity: 0, margin: 0, accepted: true, source: "list" };
        document.qc.push({ severity: "warning", code: "last-name-given", message: `tip ${last.id} was given "${free[0]}", the one name of the list that no other tip holds; nothing read at the tip says so`, subject: last.id });
    }
}
