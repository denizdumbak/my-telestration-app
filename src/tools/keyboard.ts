import { S } from "../core/state";
import { TOOLS } from "../core/constants";
import { U } from "../core/units";
import { deleteSelection, duplicate, finishArea, sel } from "../core/model";
import { redo, snap, undo } from "../core/history";
import { renderAll, render } from "../render/overlay";
import { toggleDock } from "../ui/docks";
import { isFocus, togglePanel, toggleFocus } from "../ui/layout";
import { nudgeSpeed } from "../video/timeline";
import { setTool } from "./toolbar";
import { addGrid, cancelAngle } from "./measure-tools";
import { deleteSelectedKey, insertKeyNow, trackBegin, trackCommit } from "./track-edit";
import { setDrawKind } from "../video/draw-kind";
import { saveProject, openProjectDialog } from "../export/project-io";
import { startEngine, stopEngine } from "../video/engine";
import { stepFrame } from "../video/stops";
import { translateSelection } from "../core/model";
import type { ToolId } from "../core/types";
import { handleCodeKey } from "../code/keys";
import { handlePresentKey } from "../present/present";

export function initKeyboard() {
  window.addEventListener("keydown", (e) => {
    const target = e.target as HTMLElement | null;
    const typing = !!(target && target.closest && target.closest("input, textarea, select"));
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (mod && key === "z" && !typing) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (mod && key === "y" && !typing) { e.preventDefault(); redo(); return; }
    if (mod && key === "d" && !typing) { e.preventDefault(); duplicate(); return; }
    if (mod && key === "s") { e.preventDefault(); void saveProject(e.shiftKey); return; }
    if (mod && key === "o") { e.preventDefault(); void openProjectDialog(); return; }
    if (mod && key === "a" && !typing) { e.preventDefault(); if (S.tool !== "select") setTool("select"); S.selIds = new Set(S.objects.map((o) => o.id)); renderAll(); return; }
    // Yazı alanındayken Esc odağı bırakır: böylece G, H gibi araç kısayolları yeniden çalışır
    if (typing && e.key === "Escape") { target!.blur(); return; }
    if (typing) return;
    if (S.mode === "present") { handlePresentKey(e); return; }
    if (S.mode === "code" && handleCodeKey(e)) return;
    if (S.mode !== "draw" && S.mode !== "montage") return;      // Kodla / İstatistik / Sun ekranlarında çizim kısayolları kapalı
    if (e.key === "Delete" || e.key === "Backspace") {
      if (deleteSelectedKey()) { e.preventDefault(); return; }
      const o = sel(); e.preventDefault();
      if (o && o.type === "area" && S.selV >= 0 && o.pts.length > 3) { snap(); o.pts.splice(S.selV, 1); S.selV = -1; renderAll(); }
      else deleteSelection();
      return;
    }
    if (e.key === "Enter" && S.draftArea != null) { finishArea(); return; }
    if (e.key === "Escape") { cancelAngle(); if (S.calibDraft) S.calibDraft.sel = null; if (S.draftArea != null) finishArea(); S.linkStart = null; S.selIds = new Set(); S.selV = -1; renderAll(); return; }
    if (mod || e.altKey) return;
    if (S.videoMode && e.key === " ") { e.preventDefault(); if (S.engine) stopEngine(); else startEngine(); return; }
    if (S.videoMode && !S.selIds.size && (e.key === "ArrowLeft" || e.key === "ArrowRight")) { e.preventDefault(); void stepFrame((e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 10 : 1)); return; }
    if (S.selIds.size && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
      e.preventDefault(); snap(); const st = (e.shiftKey ? 10 : 1) * U(); trackBegin();
      translateSelection(e.key === "ArrowLeft" ? -st : e.key === "ArrowRight" ? st : 0, e.key === "ArrowUp" ? -st : e.key === "ArrowDown" ? st : 0); trackCommit(); render(); return;
    }
    const kk = e.key.toLocaleLowerCase("tr");
    if (kk === "f") { toggleFocus(); return; }
    if (kk === "q") { addGrid(); return; }
    if (S.videoMode && kk === "r") { setDrawKind(S.drawKind === "range" ? "stop" : "range"); return; }
    if (S.videoMode && kk === "i") { insertKeyNow(); return; }
    if (S.videoMode && (e.key === "[" || e.key === "]")) { nudgeSpeed(e.key === "]" ? 1 : -1); return; }
    // menüler: odak modunda açılır-kapanır menüler, normal arayüzde paneller
    if (kk === "m" && isFocus()) { toggleDock("dockTop"); return; }
    if (kk === "n") { if (isFocus()) toggleDock("dockLeft"); else togglePanel("toolbar"); return; }
    if (kk === "p") { if (isFocus()) toggleDock("dockRight"); else togglePanel("right"); return; }
    if (kk === "j") { if (isFocus()) { if (S.videoMode) toggleDock("dockBottom"); } else togglePanel("tl"); return; }
    const t = TOOLS.find(([, , k]) => k.toLowerCase() === kk);
    if (t) setTool(t[0] as ToolId);
  });
}
