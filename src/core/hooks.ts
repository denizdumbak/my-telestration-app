// Küçük olay kancası: sahne (çizim listesi, seçim) değişince zaman çizelgesi gibi görünümler kendini yeniler.
const subs = new Set<() => void>();
export const onSceneChange = (f: () => void) => { subs.add(f); };
export const emitScene = () => subs.forEach((f) => f());
