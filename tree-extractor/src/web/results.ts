/**
 * The results panel: editable lists of tips and nodes, quality checks and the Newick text.
 */

import type { ExtractionDocument } from "../core/types.ts";
import { formatProfile } from "../core/profile.ts";
import { renderTreeSvg } from "../core/render.ts";
import type { RenderOptions } from "../core/render.ts";
import { formatDocumentAsNewick, formatDocumentTreesAsNewick, getNodeDisplayLabel, getTipDisplayName } from "../core/newick.ts";
import type { Selection } from "./state.ts";
import { collectConnected } from "./lookup.ts";

/**
 * The elements the results panel writes to.
 */
export type ResultElements = {
    /**
     * List of tips.
     */
    tipsList: HTMLOListElement;

    /**
     * List of nodes.
     */
    nodesList: HTMLOListElement;

    /**
     * Shows how many tips there are.
     */
    tipsCount: HTMLSpanElement;

    /**
     * Shows how many nodes there are.
     */
    nodesCount: HTMLSpanElement;

    /**
     * Quality-check findings.
     */
    qcList: HTMLUListElement;

    /**
     * Figure profile lines.
     */
    profileList: HTMLUListElement;

    /**
     * Newick output.
     */
    newickOutput: HTMLTextAreaElement;

    /**
     * Container for the redrawn tree.
     */
    redraw: HTMLElement;

    /**
     * Checkbox that chooses whether the redrawn tree keeps its branch lengths.
     */
    redrawLengths: HTMLInputElement;

    /**
     * Notice shown above the results when the reading is not to be relied on.
     */
    doubt: HTMLElement;

    /**
     * Download buttons, enabled when there is a tree.
     */
    downloadButtons: Array<HTMLButtonElement>;
};

/**
 * Builds one list entry with an identifier and an editable label.
 *
 * @param kind - Tip or node.
 * @param id - Identifier.
 * @param value - Current label text.
 * @param classes - Extra classes describing its state.
 * @returns The list item.
 */
function createListItem(kind: "tip" | "node", id: string, value: string, classes: Array<string>): HTMLLIElement
{
    const item = document.createElement("li");
    item.dataset.kind = kind;
    item.dataset.id = id;

    for (const name of classes)
    {
        item.classList.add(name);
    }

    const label = document.createElement("span");
    label.className = "id";
    label.textContent = id;
    const input = document.createElement("input");
    input.value = value;
    input.placeholder = kind === "tip" ? "(no label)" : "(no support value)";
    input.setAttribute("aria-label", kind === "tip" ? `Name of tip ${id}` : `Label of node ${id}`);
    item.append(label, input);

    return item;
}

/**
 * Gives the drawing options for the redrawn tree. Without branch lengths every level gets room
 * of its own, so that each split can be checked against the figure.
 *
 * @param byLength - Whether branch lengths are drawn.
 * @returns The options that differ from the renderer's own.
 */
export function getRedrawOptions(byLength: boolean): Partial<RenderOptions>
{
    return { branchLengths: byLength, stepWidth: byLength ? 0 : 24 };
}

/**
 * Refreshes the Newick text and download buttons from a document.
 *
 * @param elements - Panel elements.
 * @param extraction - Current document, or null.
 */
export function updateNewick(elements: ResultElements, extraction: ExtractionDocument | null): void
{
    const newick = extraction === null ? null : formatDocumentAsNewick(extraction);
    // Every tree of the reading, one to a line, as the Newick file has them: with the main
    // tree alone in the box, a second tree could be seen on the figure and nowhere else.
    const trees = extraction === null ? [] : formatDocumentTreesAsNewick(extraction);
    elements.newickOutput.value = extraction === null ? "" : (newick === null ? "(no tree found)" : trees.length > 1 ? trees.join("\n") : newick);
    // The markup is the renderer's own, with every label escaped.
    const svg = extraction === null ? null : renderTreeSvg(extraction, { fontSize: 14, rowHeight: 20, ...getRedrawOptions(elements.redrawLengths.checked) });
    elements.redraw.innerHTML = svg ?? "";
    elements.redraw.hidden = svg === null;

    for (const button of elements.downloadButtons)
    {
        button.disabled = newick === null;
    }
}

/**
 * Shows or hides the notice that a reading is not to be relied on.
 *
 * @param elements - Panel elements.
 * @param extraction - Current document, or null.
 */
function showDoubt(elements: ResultElements, extraction: ExtractionDocument | null): void
{
    let doubt: string | null = null;

    for (const issue of extraction === null ? [] : extraction.qc)
    {
        if (issue.code === "reading-doubtful")
        {
            doubt = issue.message;
        }
    }

    elements.doubt.hidden = doubt === null;

    // The judgment is of the figure as extracted; what the user mends since does not change it.
    elements.doubt.textContent = doubt === null ? "" : `As extracted, ${doubt}. Check it against the figure; marking where the tree is with Select region, or what to leave out with Exclude area, often helps.`;
}

/**
 * Rebuilds the tips list, nodes list, quality-check list and tree text.
 *
 * @param elements - Panel elements.
 * @param extraction - Current document, or null.
 */
export function renderResults(elements: ResultElements, extraction: ExtractionDocument | null): void
{
    elements.tipsList.replaceChildren();
    elements.nodesList.replaceChildren();
    elements.qcList.replaceChildren();
    elements.profileList.replaceChildren();
    showDoubt(elements, extraction);
    updateNewick(elements, extraction);
    elements.tipsCount.textContent = extraction === null ? "" : `(${extraction.tips.length})`;
    elements.nodesCount.textContent = extraction === null ? "" : `(${extraction.nodes.length})`;

    if (extraction === null)
    {
        return;
    }

    const connected = collectConnected(extraction);

    for (const tip of extraction.tips)
    {
        const classes = new Array<string>();

        if (tip.textLine === null)
        {
            classes.push("unlabelled");
        }
        else if (tip.match !== null && !tip.match.accepted)
        {
            classes.push("unsure");
        }

        if (!connected.has(tip.id))
        {
            classes.push("detached");
        }

        elements.tipsList.append(createListItem("tip", tip.id, getTipDisplayName(extraction, tip.id), classes));
    }

    for (const node of extraction.nodes)
    {
        const classes = new Array<string>();

        if (!connected.has(node.id))
        {
            classes.push("detached");
        }

        const item = createListItem("node", node.id, getNodeDisplayLabel(node) ?? "", classes);

        // A node named from a shaded box keeps its support value in a field of its own.
        if (node.name !== undefined && node.name !== null)
        {
            const support = document.createElement("input");
            support.className = "support";
            support.dataset.field = "support";
            support.value = node.label ?? "";
            support.placeholder = "(support)";
            support.setAttribute("aria-label", `Support value of node ${node.id}`);
            item.append(support);
        }

        elements.nodesList.append(item);
    }

    for (const issue of extraction.qc)
    {
        const item = document.createElement("li");
        item.className = issue.severity;

        // An issue about one tip or node selects it when clicked, so a loose piece the trace
        // could not connect can be found on the figure and moved where it belongs. The
        // entry holds a button: a list may hold only list items, and an item given the role
        // of a button is one no longer.
        if (issue.subject !== null && (issue.subject.startsWith("t") || issue.subject.startsWith("n")))
        {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = `${issue.code}: ${issue.message}`;
            item.dataset.kind = issue.subject.startsWith("t") ? "tip" : "node";
            item.dataset.id = issue.subject;
            item.classList.add("subject");
            item.append(button);
        }
        else
        {
            item.textContent = `${issue.code}: ${issue.message}`;
        }

        elements.qcList.append(item);
    }

    for (const line of formatProfile(extraction.profile))
    {
        const item = document.createElement("li");
        item.textContent = line;
        elements.profileList.append(item);
    }
}

/**
 * Highlights the selected entry in the lists and scrolls it into view.
 *
 * @param elements - Panel elements.
 * @param selection - Current selection, or null.
 */
export function highlightSelection(elements: ResultElements, selection: Selection | null): void
{
    const lists = [elements.tipsList, elements.nodesList];

    for (const list of lists)
    {
        for (const item of list.children)
        {
            if (!(item instanceof HTMLLIElement))
            {
                continue;
            }

            const selected = selection !== null && item.dataset.kind === selection.kind && item.dataset.id === selection.id;
            item.classList.toggle("selected", selected);

            if (selected)
            {
                item.scrollIntoView({ block: "nearest" });
            }
        }
    }
}

/**
 * Reads which list entry an event happened in.
 *
 * @param event - Event from a list.
 * @returns The entry's selection, or null when the event was outside an entry.
 */
export function getSelectionFromEvent(event: Event): Selection | null
{
    const target = event.target;

    if (!(target instanceof HTMLElement))
    {
        return null;
    }

    const item = target.closest("li");

    if (item === null || item.dataset.id === undefined || (item.dataset.kind !== "tip" && item.dataset.kind !== "node"))
    {
        return null;
    }

    return { kind: item.dataset.kind, id: item.dataset.id };
}
