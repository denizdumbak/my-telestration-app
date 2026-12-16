// Kodla modunda klavye: kod kısayolları, oynatma ve kare adımı. keyboard.ts, yazı alanında değilken çağırır.
import { S } from "../core/state";
import { startEngine, stopEngine } from "../video/engine";
import { stepFrame } from "../video/stops";
import { C, deleteEvent, emitCode } from "./store";
import { pressBtn } from "./panel";

/** Tuş işlendiyse true. */
export function handleCodeKey(e: KeyboardEvent): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  if (e.key === " ") { e.preventDefault(); if (S.videoMode) { if (S.engine) stopEngine(); else startEngine(); } return true; }
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") { if (!S.videoMode) return false; e.preventDefault(); void stepFrame((e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 10 : 1)); return true; }
  if (e.key === "Delete" || e.key === "Backspace") { if (C.sel != null) { e.preventDefault(); deleteEvent(C.sel); return true; } return false; }
  if (e.key === "Escape") { C.sel = null; if (!C.sticky) C.armed = { tags: [], players: [] }; emitCode(false); return true; }
  if (e.key.length !== 1) return false;
  const k = e.key.toLowerCase(), b = C.st.buttons.find((x) => x.key === k);
  if (!b) return false;
  e.preventDefault(); if (!e.repeat) pressBtn(b);
  return true;
}
