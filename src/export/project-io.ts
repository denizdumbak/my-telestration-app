import { S, setObjects } from "../core/state";
import { $ } from "../ui/dom";
import { toast } from "../ui/toast";
import { platform } from "../platform";
import { parseProject, serializeImageProject, serializeVideoProject, type ProjectFile } from "./project-format";
import { renderAll } from "../render/overlay";
import { syncSens, syncTeams } from "../ui/panel";
import { sampleImage, setImage } from "../ui/loader";
import { buildStopBox, commitStop, exitStop, leaveVideoMode, restoreStops } from "../video/stops";
import { stopEngine } from "../video/engine";
import { video } from "../video/element";
import { loadCalib, serializeCalib } from "../core/calib";
import { updateTimeline } from "../video/timeline";
import { C, replaceState, serializeCode } from "../code/store";
import { replaceClips, serializeClips } from "../clips/store";

export function updateProjName() {
  $("projName").textContent = S.projFile ? (S.dirty ? "● " : "") + S.projFile : "";
  const t = $("projTitle"); t.textContent = (S.dirty ? "● " : "") + (S.projFile || "Adsız proje"); t.title = S.projFile || "Henüz kaydedilmedi";
}
export function markDirty() { if (!S.dirty) { S.dirty = true; updateProjName(); } }
export function resetProjectState() { S.projHandle = null; S.projFile = ""; S.dirty = false; updateProjName(); }

export function projectData(): string {
  const W = S.cv.width, H = S.cv.height;
  if (S.videoMode) {
    commitStop();
    return serializeVideoProject({ videoName: S.videoName, W, H, teams: S.teams, seq: S.seq, sens: S.sens, range: S.rangeObjs, calib: serializeCalib(), code: serializeCode(), clips: serializeClips(),
      stops: S.stops.map((s) => ({ t: s.t, hold: s.hold, anim: s.anim, objects: s.objects })) });
  }
  return serializeImageProject({ W, H, image: S.isSample ? null : S.imgData, teams: S.teams, objects: S.objects, seq: S.seq, sens: S.sens, calib: serializeCalib(), code: serializeCode() });
}

export async function saveProject(asNew: boolean) {
  const data = projectData();
  try {
    const r = await platform.saveProject({ data, suggestedName: S.projFile || "telestrasyon_proje.json", asNew, handle: S.projHandle });
    if (!r) return;   // kullanıcı vazgeçti
    if (platform.canSaveInPlace) { S.projHandle = r.handle; S.projFile = r.name; toast("Kaydedildi: " + S.projFile); }
    S.dirty = false; updateProjName();
  } catch (_) { toast("Kaydedilemedi: dosyaya yazma izni verilmedi"); }
}

export async function openProjectDialog() {
  try {
    const r = await platform.openProject();
    if (r) openProject(r.file, r.handle);
  } catch (_) { toast("Dosya açılamadı"); }
}

export function openProject(f: File, handle?: unknown) {
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const d: ProjectFile = parseProject(rd.result as string);
      if (d.sens != null) { S.sens = d.sens; syncSens(); }
      if (d.mode === "video") {
        S.projHandle = handle || null; S.projFile = f.name; S.dirty = false; updateProjName();
        if (S.videoMode && video.duration && S.videoName === d.videoName) {
          (async () => { stopEngine(); exitStop(); await restoreStops(d); loadCalib(d.calib); replaceState(d.code || null); replaceClips(d.clips); renderAll(); updateTimeline(); buildStopBox(); toast("Proje açıldı: " + f.name); })();
        } else { S.pendingVideoProject = d; toast(`Projeyi açmak için "${d.videoName || "videoyu"}" yükle`); }
        return;
      }
      const apply = (source: CanvasImageSource, url: string | null, sample: boolean) => {
        if (S.videoMode) leaveVideoMode();
        setImage(source, url, sample);
        setObjects(d.objects || []); S.teams = d.teams || S.teams; loadCalib(d.calib); replaceState(d.code || null); replaceClips(null);
        S.seq = d.seq || S.objects.reduce((m, o) => Math.max(m, o.id + 1), 1);
        S.undoStack = []; S.redoStack = []; S.selIds = new Set();
        S.projHandle = handle || null; S.projFile = f.name; S.dirty = false; updateProjName(); syncTeams(); renderAll(); toast("Proje açıldı: " + f.name);
      };
      if (d.image) { const im = new Image(); im.onload = () => apply(im, d.image as string, false); im.src = d.image; }
      else apply(sampleImage(), null, true);
    } catch (e) { toast((e as Error).message === "newer-version" ? "Bu proje daha yeni bir sürümle kaydedilmiş, uygulamayı güncelle" : "Bu dosya bir Taktik Alan Çizici projesi değil"); }
  };
  rd.readAsText(f);
}
