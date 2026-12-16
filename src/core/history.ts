import { S, setObjects } from "./state";
import { markDirty } from "../export/project-io";
import { byId } from "./model";
import { syncTeams } from "../ui/panel";
import { renderAll } from "../render/overlay";
import { bumpCalib } from "./calib";

export const snapshot = () => JSON.stringify({ objects: S.objects, teams: S.teams, calib: S.calib });
export function snap() { markDirty(); S.undoStack.push(snapshot()); if (S.undoStack.length > 120) S.undoStack.shift(); S.redoStack = []; updateButtons(); }
function restore(s: string) {
  const o = JSON.parse(s);
  setObjects(o.objects); S.teams = o.teams;
  S.calib = o.calib || null; S.calibDraft = null; bumpCalib();
  S.selIds = new Set([...S.selIds].filter((id) => byId(id))); S.selV = -1; S.draftArea = null; S.linkStart = null;
  syncTeams(); renderAll();
}
export function undo() { const s = S.undoStack.pop(); if (!s) return; S.redoStack.push(snapshot()); restore(s); }
export function redo() { const s = S.redoStack.pop(); if (!s) return; S.undoStack.push(snapshot()); restore(s); }
export function updateButtons() {
  document.querySelectorAll<HTMLButtonElement>("[data-act=undo]").forEach((b) => (b.disabled = !S.undoStack.length));
  document.querySelectorAll<HTMLButtonElement>("[data-act=redo]").forEach((b) => (b.disabled = !S.redoStack.length));
}
