import { S, setObjects } from "./state";
import { $ } from "../ui/dom";
import { markDirty } from "../export/project-io";
import { byId } from "./model";
import { syncTeams } from "../ui/panel";
import { renderAll } from "../render/overlay";

export const snapshot = () => JSON.stringify({ objects: S.objects, teams: S.teams });
export function snap() { markDirty(); S.undoStack.push(snapshot()); if (S.undoStack.length > 120) S.undoStack.shift(); S.redoStack = []; updateButtons(); }
function restore(s: string) {
  const o = JSON.parse(s);
  setObjects(o.objects); S.teams = o.teams;
  S.selIds = new Set([...S.selIds].filter((id) => byId(id))); S.selV = -1; S.draftArea = null; S.linkStart = null;
  syncTeams(); renderAll();
}
export function undo() { const s = S.undoStack.pop(); if (!s) return; S.redoStack.push(snapshot()); restore(s); }
export function redo() { const s = S.redoStack.pop(); if (!s) return; S.undoStack.push(snapshot()); restore(s); }
export function updateButtons() { ($("undo") as HTMLButtonElement).disabled = !S.undoStack.length; ($("redo") as HTMLButtonElement).disabled = !S.redoStack.length; }
