// Kalibrasyon aracı açıkken tuvale çizilen yardımcılar: şablon saha çizgilerinin güncel homografiyle izdüşümü ve işaretlenen noktalar.
import { S } from "../core/state";
import { K } from "../core/canvas";
import { applyH } from "../core/homography";
import { pointErrors, solveKey } from "../core/calib";
import { pitchLines } from "../core/pitch";
import { ensureDraft } from "../core/calib-edit";
import type { Pt } from "../core/types";

/** Çizim sırasında kullanılan görünüm: önce taslağın kendi çözümü (4+ noktada), yoksa etkin kalibrasyon. */
export function draftSolution() {
  const d = S.calibDraft; if (!d) return null;
  return solveKey(d.pts, d.t);
}
export function drawCalibOverlay(g: CanvasRenderingContext2D) {
  const d = ensureDraft();
  const k = K(), key = draftSolution(), L = S.calib ? S.calib.L : S.calibSize[0], W = S.calib ? S.calib.W : S.calibSize[1];
  g.save();
  if (key && S.calibLines) {
    g.strokeStyle = "rgba(46,196,198,.95)"; g.lineWidth = 2 * k; g.lineJoin = "round"; g.setLineDash([]);
    g.shadowColor = "rgba(0,0,0,.6)"; g.shadowBlur = 3 * k;
    pitchLines(L, W).forEach((ln) => {
      let pen = false; g.beginPath();
      for (const P of ln) { const q = applyH(key.H, P); if (!q || Math.abs(q[0]) > 20000 || Math.abs(q[1]) > 20000) { pen = false; continue; } if (pen) g.lineTo(...q); else { g.moveTo(...q); pen = true; } }
      g.stroke();
    });
  }
  const errs = key ? pointErrors(key) : [];
  d.pts.forEach((p, i) => {
    const on = d.sel === p.id;
    g.shadowBlur = 0; g.lineWidth = 2 * k;
    g.beginPath(); g.arc(p.img[0], p.img[1], (on ? 9 : 7) * k, 0, Math.PI * 2); g.fillStyle = "rgba(13,20,17,.55)"; g.fill();
    g.strokeStyle = on ? "#FFD400" : "#FF5A5F"; g.stroke();
    g.beginPath(); g.moveTo(p.img[0] - 12 * k, p.img[1]); g.lineTo(p.img[0] + 12 * k, p.img[1]); g.moveTo(p.img[0], p.img[1] - 12 * k); g.lineTo(p.img[0], p.img[1] + 12 * k); g.stroke();
    g.font = `700 ${13 * k}px "Barlow Condensed", sans-serif`; g.textBaseline = "bottom"; g.fillStyle = "#fff"; g.shadowColor = "#000"; g.shadowBlur = 4 * k;
    const e = errs[i]; g.fillText(`${i + 1}${e != null && d.pts.length > 4 ? ` · ${e.toFixed(1)}px` : ""}`, p.img[0] + 10 * k, p.img[1] - 8 * k);
    // beklenen konum (yeniden projeksiyon) ile işaretlenen konum arasındaki fark çizgisi
    if (key && d.pts.length > 4) { const q = applyH(key.H, p.pit); if (q) { g.shadowBlur = 0; g.strokeStyle = "#FFD400"; g.beginPath(); g.moveTo(...(p.img as Pt)); g.lineTo(...q); g.stroke(); } }
  });
  g.restore();
}
