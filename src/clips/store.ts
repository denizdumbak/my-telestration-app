// Klip durumu (Faz 3b): tek paylaşılan nesne + değişiklik kancası.
import { markDirty } from "../export/project-io";
import { type ClipState, activeList, newClipState, sanitizeClips } from "./model";

export const K = { st: newClipState() as ClipState };
const subs = new Set<() => void>();
export const onClipsChange = (f: () => void) => { subs.add(f); };
export function emitClips(dirty = true) { if (dirty) markDirty(); subs.forEach((f) => f()); }
export const curList = () => activeList(K.st);
export function replaceClips(raw: unknown) { K.st = sanitizeClips(raw); emitClips(false); }
export const serializeClips = (): ClipState => JSON.parse(JSON.stringify(K.st));
