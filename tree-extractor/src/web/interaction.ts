/**
 * Pointer and wheel handling on the canvas: zoom at the cursor, drag to pan, drag out a region,
 * click to select.
 */

import type { Box } from "../core/types.ts";
import type { DraftMove, DragState, Selection, ViewerState } from "./state.ts";
import type { CanvasView } from "./canvas.ts";
import { hitTest } from "./lookup.ts";
import { findNodeById, findTipById } from "../core/edit.ts";

const clickSlop = 4;
const minRegionSize = 10;

/**
 * What the page does in response to interaction.
 */
export type InteractionCallbacks = {
    /**
     * Called when the user clicks a tip or node, or empty space (null).
     *
     * @param selection - What was clicked.
     */
    onSelect(selection: Selection | null): void;

    /**
     * Called when a region has been dragged out.
     *
     * @param region - The new region.
     */
    onRegionSet(region: Box): void;

    /**
     * Called when an excluded area has been added or removed.
     *
     * @param added - True when one was added, false when one was removed.
     */
    onExclusionsChanged(added: boolean): void;

    /**
     * Called when the user clicks where a tip should be added.
     *
     * @param x - Branch end x in image pixels.
     * @param y - Branch height in image pixels.
     */
    onAddTip(x: number, y: number): void;

    /**
     * Called when the user has dragged out the vertical of a node to add.
     *
     * @param x - Position of the vertical in image pixels.
     * @param y0 - Top.
     * @param y1 - Bottom.
     */
    onAddNode(x: number, y0: number, y1: number): void;

    /**
     * Called when the user has dropped a tip or node on the node it should hang from.
     *
     * @param selection - What was dragged.
     * @param parentId - Node, or tip, it was dropped on.
     */
    onMoveUnder(selection: Selection, parentId: string): void;

    /**
     * Called after the view transform or an overlay changed and the toolbar should refresh.
     */
    onViewChanged(): void;
};

/**
 * Routes canvas pointer events to the view and the viewer state.
 */
export class PointerController
{
    private readonly canvas: HTMLCanvasElement;

    private readonly canvasView: CanvasView;

    private readonly state: ViewerState;

    private readonly callbacks: InteractionCallbacks;

    private drag: DragState | null = null;

    /**
     * Attaches to a canvas.
     *
     * @param canvas - Canvas element receiving events.
     * @param canvasView - View to pan and zoom.
     * @param state - Viewer state to read and update.
     * @param callbacks - Page responses.
     */
    public constructor(canvas: HTMLCanvasElement, canvasView: CanvasView, state: ViewerState, callbacks: InteractionCallbacks)
    {
        this.canvas = canvas;
        this.canvasView = canvasView;
        this.state = state;
        this.callbacks = callbacks;
        canvas.addEventListener("wheel", this.handleWheel.bind(this), { passive: false });
        canvas.addEventListener("pointerdown", this.handlePointerDown.bind(this));
        canvas.addEventListener("pointermove", this.handlePointerMove.bind(this));
        canvas.addEventListener("pointerup", this.handlePointerUp.bind(this));
        canvas.addEventListener("pointercancel", this.handlePointerUp.bind(this));
    }

    /**
     * Zooms about the center of the canvas.
     *
     * @param factor - Multiplier for the scale.
     */
    public zoomAtCenter(factor: number): void
    {
        this.canvasView.zoomAt(this.state, this.canvasView.getWidth() / 2, this.canvasView.getHeight() / 2, factor);
        this.callbacks.onViewChanged();
    }

    /**
     * Zooms about the pointer on wheel.
     *
     * @param event - Wheel event.
     */
    private handleWheel(event: WheelEvent): void
    {
        if (this.state.bitmap === null)
        {
            return;
        }

        event.preventDefault();
        const bounds = this.canvas.getBoundingClientRect();
        this.canvasView.zoomAt(this.state, event.clientX - bounds.left, event.clientY - bounds.top, Math.exp(-event.deltaY * 0.0015));
        this.callbacks.onViewChanged();
    }

    /**
     * Begins a pan or a region drag.
     *
     * @param event - Pointer event.
     */
    private handlePointerDown(event: PointerEvent): void
    {
        if (this.state.bitmap === null || event.button !== 0)
        {
            return;
        }

        const bounds = this.canvas.getBoundingClientRect();
        const screenX = event.clientX - bounds.left;
        const screenY = event.clientY - bounds.top;
        this.drag = {
            pointerId: event.pointerId,
            startX: screenX,
            startY: screenY,
            startOffsetX: this.canvasView.view.offsetX,
            startOffsetY: this.canvasView.view.offsetY,
            moved: false,
        };
        this.canvas.setPointerCapture(event.pointerId);

        const imageX = this.canvasView.toImageX(screenX);
        const imageY = this.canvasView.toImageY(screenY);

        if (this.state.mode === "region")
        {
            this.state.draftRegion = { x0: imageX, y0: imageY, x1: imageX, y1: imageY };
        }
        else if (this.state.mode === "exclude")
        {
            this.state.draftExclusion = { x0: imageX, y0: imageY, x1: imageX, y1: imageY };
        }
        else if (this.state.mode === "add-node")
        {
            this.state.draftSpan = { x0: imageX, y0: imageY, x1: imageX, y1: imageY };
        }
        else if (this.state.mode === "move" && this.state.extraction !== null)
        {
            this.startMove(imageX, imageY);
        }
        else
        {
            this.canvas.classList.add("panning");
        }
    }

    /**
     * Picks up the tip or node under the pointer for a move; pressing on nothing pans.
     *
     * @param imageX - Pointer x in image pixels.
     * @param imageY - Pointer y in image pixels.
     */
    private startMove(imageX: number, imageY: number): void
    {
        const document = this.state.extraction;

        if (document === null)
        {
            return;
        }

        const radius = 12 / this.canvasView.view.scale;
        const selection = hitTest(document, this.state.layers, imageX, imageY, radius);

        if (selection === null)
        {
            this.canvas.classList.add("panning");

            return;
        }

        const tip = selection.kind === "tip" ? findTipById(document, selection.id) : null;
        const node = selection.kind === "node" ? findNodeById(document, selection.id) : null;
        const fromX = tip !== null ? tip.x : node !== null ? node.x : imageX;
        const fromY = tip !== null ? tip.y : node !== null ? (node.y0 + node.y1) / 2 : imageY;
        this.state.draftMove = { selection, fromX, fromY, toX: imageX, toY: imageY };
        this.callbacks.onSelect(selection);
    }

    /**
     * Continues a pan or a region drag.
     *
     * @param event - Pointer event.
     */
    private handlePointerMove(event: PointerEvent): void
    {
        const drag = this.drag;

        if (drag === null || event.pointerId !== drag.pointerId)
        {
            return;
        }

        const bounds = this.canvas.getBoundingClientRect();
        const screenX = event.clientX - bounds.left;
        const screenY = event.clientY - bounds.top;

        if (!drag.moved && Math.hypot(screenX - drag.startX, screenY - drag.startY) > clickSlop)
        {
            drag.moved = true;
        }

        if (!drag.moved)
        {
            return;
        }

        if (this.state.draftRegion !== null)
        {
            this.state.draftRegion.x1 = this.canvasView.toImageX(screenX);
            this.state.draftRegion.y1 = this.canvasView.toImageY(screenY);
            this.canvasView.render(this.state);
        }
        else if (this.state.draftExclusion !== null)
        {
            this.state.draftExclusion.x1 = this.canvasView.toImageX(screenX);
            this.state.draftExclusion.y1 = this.canvasView.toImageY(screenY);
            this.canvasView.render(this.state);
        }
        else if (this.state.draftSpan !== null)
        {
            this.state.draftSpan.y1 = this.canvasView.toImageY(screenY);
            this.canvasView.render(this.state);
        }
        else if (this.state.draftMove !== null)
        {
            this.state.draftMove.toX = this.canvasView.toImageX(screenX);
            this.state.draftMove.toY = this.canvasView.toImageY(screenY);
            this.canvasView.render(this.state);
        }
        else
        {
            this.canvasView.panTo(this.state, drag.startOffsetX + (screenX - drag.startX), drag.startOffsetY + (screenY - drag.startY));
        }
    }

    /**
     * Ends a drag: finishes the region, or treats a short press as a click that selects.
     *
     * @param event - Pointer event.
     */
    private handlePointerUp(event: PointerEvent): void
    {
        const drag = this.drag;

        if (drag === null || event.pointerId !== drag.pointerId)
        {
            return;
        }

        this.canvas.classList.remove("panning");
        this.canvas.releasePointerCapture(event.pointerId);
        this.drag = null;

        if (this.state.draftRegion !== null)
        {
            this.finishRegion(this.state.draftRegion, drag.moved);

            return;
        }

        if (this.state.draftExclusion !== null)
        {
            this.finishExclusion(this.state.draftExclusion, drag.moved);

            return;
        }

        if (this.state.draftSpan !== null)
        {
            this.finishSpan(this.state.draftSpan, drag.moved);

            return;
        }

        if (this.state.draftMove !== null)
        {
            this.finishMove(this.state.draftMove, drag.moved);

            return;
        }

        if (drag.moved || this.state.extraction === null)
        {
            return;
        }

        const imageX = this.canvasView.toImageX(drag.startX);
        const imageY = this.canvasView.toImageY(drag.startY);

        if (this.state.mode === "add-tip")
        {
            this.state.mode = "pan";
            this.callbacks.onAddTip(imageX, imageY);

            return;
        }

        const radius = 12 / this.canvasView.view.scale;
        this.callbacks.onSelect(hitTest(this.state.extraction, this.state.layers, imageX, imageY, radius));
    }

    /**
     * Drops a dragged tip or node on the node under the pointer, or a tree's root on the tip
     * that stands for the tree; a drop elsewhere, or a mere click, leaves the tree as it was
     * and the element selected.
     *
     * @param draft - The move in progress.
     * @param moved - Whether the pointer actually moved.
     */
    private finishMove(draft: DraftMove, moved: boolean): void
    {
        this.state.draftMove = null;

        if (moved && this.state.extraction !== null)
        {
            const radius = 12 / this.canvasView.view.scale;
            const target = hitTest(this.state.extraction, this.state.layers, draft.toX, draft.toY, radius);

            // A node may be dropped on a node, to hang from it, or on a tip, where it is the
            // root of a tree that the tip stands for; a tip only on a node.
            const droppable = target !== null && (target.kind === "node" || (target.kind === "tip" && draft.selection.kind === "node"));

            if (target !== null && droppable && target.id !== draft.selection.id)
            {
                this.callbacks.onMoveUnder(draft.selection, target.id);
            }
        }

        this.canvasView.render(this.state);
        this.callbacks.onViewChanged();
    }

    /**
     * Turns a dragged-out vertical into a new node, if it has any height.
     *
     * @param draft - Draft span; x0 is the position, y0 and y1 the ends in either order.
     * @param moved - Whether the pointer actually moved.
     */
    private finishSpan(draft: Box, moved: boolean): void
    {
        this.state.draftSpan = null;
        this.state.mode = "pan";
        const top = Math.min(draft.y0, draft.y1);
        const bottom = Math.max(draft.y0, draft.y1);

        if (moved && bottom - top >= 2)
        {
            this.callbacks.onAddNode(draft.x0, top, bottom);
        }

        this.canvasView.render(this.state);
        this.callbacks.onViewChanged();
    }

    /**
     * Turns a dragged-out draft into the analysis region, if it is big enough.
     *
     * @param draft - Draft rectangle in image coordinates, any corner order.
     * @param moved - Whether the pointer actually moved.
     */
    private finishRegion(draft: Box, moved: boolean): void
    {
        this.state.draftRegion = null;
        this.state.mode = "pan";
        const x0 = Math.round(Math.min(draft.x0, draft.x1));
        const x1 = Math.round(Math.max(draft.x0, draft.x1));
        const y0 = Math.round(Math.min(draft.y0, draft.y1));
        const y1 = Math.round(Math.max(draft.y0, draft.y1));

        if (moved && x1 - x0 >= minRegionSize && y1 - y0 >= minRegionSize)
        {
            this.state.region = { x0, y0, x1, y1 };
            this.callbacks.onRegionSet(this.state.region);
        }

        this.canvasView.render(this.state);
        this.callbacks.onViewChanged();
    }

    /**
     * Turns a dragged-out draft into an excluded area, if it is big enough; a click on an
     * area already there, with no drag, takes it away. The mode stays on, since a figure
     * usually has several things to leave out.
     *
     * @param draft - Draft rectangle in image coordinates, any corner order.
     * @param moved - Whether the pointer actually moved.
     */
    private finishExclusion(draft: Box, moved: boolean): void
    {
        this.state.draftExclusion = null;
        const x0 = Math.round(Math.min(draft.x0, draft.x1));
        const x1 = Math.round(Math.max(draft.x0, draft.x1));
        const y0 = Math.round(Math.min(draft.y0, draft.y1));
        const y1 = Math.round(Math.max(draft.y0, draft.y1));

        if (moved && x1 - x0 >= minRegionSize && y1 - y0 >= minRegionSize)
        {
            this.state.exclusions.push({ x0, y0, x1, y1 });
            this.callbacks.onExclusionsChanged(true);
        }
        else if (!moved)
        {
            // The areas a person drew lie over those the extractor found, and go first.
            for (const areas of [this.state.exclusions, this.state.foundExclusions])
            {
                let removed = false;

                for (let index = areas.length - 1; index >= 0 && !removed; index--)
                {
                    const area = areas[index];

                    if (draft.x0 >= area.x0 && draft.x0 <= area.x1 && draft.y0 >= area.y0 && draft.y0 <= area.y1)
                    {
                        areas.splice(index, 1);
                        this.callbacks.onExclusionsChanged(false);
                        removed = true;
                    }
                }

                if (removed)
                {
                    break;
                }
            }
        }

        this.canvasView.render(this.state);
        this.callbacks.onViewChanged();
    }
}
