import { S, setObjects } from "../core/state";
import { SAMPLE_PLAYERS } from "../core/constants";
import { setUnitFromWidth } from "../core/units";
import { fitCanvas } from "../core/canvas";
import { computeMask } from "../render/mask";
import { renderAll } from "../render/overlay";
import { $ } from "./dom";
import { toast } from "./toast";
import { leaveVideoMode, loadVideo } from "../video/stops";
import { openProject, resetProjectState } from "../export/project-io";
import { platform, type ExternalItem } from "../platform";
import { clearCalib } from "../core/calib";

/** Başlangıçta gösterilen örnek saha çizimi. */
export function sampleImage(): HTMLCanvasElement {
  const c = document.createElement("canvas"); c.width = 1600; c.height = 900; const g = c.getContext("2d")!;
  for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? "#3f8a3f" : "#468f45"; g.beginPath(); const x0 = -300 + i * 190, x1 = x0 + 190; g.moveTo(x0 + 300, 0); g.lineTo(x1 + 300, 0); g.lineTo(x1 - 120, 900); g.lineTo(x0 - 120, 900); g.closePath(); g.fill(); }
  g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 4;
  g.beginPath(); g.moveTo(560, 0); g.lineTo(380, 900); g.stroke();
  g.beginPath(); g.ellipse(470, 450, 250, 120, 0, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.moveTo(0, 120); g.lineTo(1600, 60); g.stroke();
  SAMPLE_PLAYERS.forEach(([x, y], k) => {
    g.fillStyle = "rgba(0,0,0,.25)"; g.beginPath(); g.ellipse(x, y + 4, 18, 6, 0, 0, 7); g.fill();
    g.fillStyle = k < 5 ? "#6d1f35" : "#f2f2f2"; g.fillRect(x - 8, y - 48, 16, 30);
    g.fillStyle = "#e0b48a"; g.beginPath(); g.arc(x, y - 55, 7, 0, 7); g.fill();
    g.fillStyle = "#222"; g.fillRect(x - 7, y - 18, 5, 18); g.fillRect(x + 2, y - 18, 5, 18);
  });
  return c;
}
export function setImage(source: CanvasImageSource, dataUrl: string | null, sample: boolean) {
  S.img = source; S.imgData = dataUrl; S.isSample = sample; clearCalib();   // yeni görüntüde eski kalibrasyon geçersiz
  const s = source as HTMLImageElement & HTMLCanvasElement;
  S.cv.width = s.naturalWidth || s.width; S.cv.height = s.naturalHeight || s.height;
  setUnitFromWidth(S.cv.width);
  fitCanvas();
  $("badge").hidden = !sample;
  computeMask();
}
export function loadFile(f: File | null | undefined) {
  if (f && f.type.startsWith("video/")) { loadVideo(f); return; }
  if (!f || !f.type.startsWith("image/")) { toast("Bir görsel ya da video dosyası seç (PNG, JPG, MP4, WebM)"); return; }
  const rd = new FileReader();
  rd.onload = () => {
    const im = new Image();
    im.onload = () => {
      const wasVideo = S.videoMode; if (wasVideo) leaveVideoMode();
      const keep = !wasVideo && !S.isSample && S.objects.length;
      if (!keep) { setObjects([]); S.undoStack = []; S.redoStack = []; resetProjectState(); }
      setImage(im, rd.result as string, false); S.selIds = new Set(); S.draftArea = null; S.linkStart = null;
      renderAll(); toast(keep ? "Görüntü değişti, çizimler korundu" : "Görüntü yüklendi. Soldan bir araç seç");
    };
    im.onerror = () => toast("Görsel açılamadı, başka bir dosya dene");
    im.src = rd.result as string;
  };
  rd.readAsDataURL(f);
}

/** Platformdan gelen öğeyi (video / görüntü / proje) uygun yükleyiciye verir. */
export function openExternal(it: ExternalItem) {
  if (it.kind === "video") loadVideo(it);
  else if (it.kind === "image") loadFile(it.file);
  else openProject(it.file, it.handle);
}
/** Masaüstünde yerel seçici; tarayıcıda gizli dosya girdisi. */
export async function openMediaDialog() {
  if (!platform.openMedia) { ($("file") as HTMLInputElement).click(); return; }
  try { const it = await platform.openMedia(); if (it) openExternal(it); } catch (_) { toast("Dosya açılamadı"); }
}

/** Dosya seçici, sürükle-bırak ve yapıştırma ile görüntü/video/proje yükleme. */
export function initLoader() {
  const fileInput = $("file") as HTMLInputElement;
  fileInput.addEventListener("change", () => { loadFile(fileInput.files && fileInput.files[0]); fileInput.value = ""; });
  const stage = $("stage");   // yeni düzende görüntü alanı pencerenin bir parçası: bırakma tüm pencerede kabul edilir
  window.addEventListener("dragover", (e) => { e.preventDefault(); stage.classList.add("drag"); });
  window.addEventListener("dragleave", (e) => { if (!e.relatedTarget) stage.classList.remove("drag"); });
  window.addEventListener("drop", (e) => {
    e.preventDefault(); stage.classList.remove("drag");
    const f = e.dataTransfer && e.dataTransfer.files[0];
    if (f && platform.itemFromDrop) { void platform.itemFromDrop(f).then((it) => { if (it) openExternal(it); else toast("Bu dosya türü desteklenmiyor"); }); return; }
    if (f && /\.(json|tac)$/i.test(f.name)) openProject(f); else loadFile(f);
  });
  window.addEventListener("paste", (e) => {
    const t = e.target as HTMLElement | null;
    if (t && t.closest && t.closest("textarea, input")) return;
    const it = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/"));
    if (it) loadFile(it.getAsFile());
  });
}
