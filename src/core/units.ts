// Tuval genişliğine bağlı birim: tüm çizim kalınlıkları ve boyutları 1000 birimlik genişliğe göre ölçeklenir.
let unit = 1.6;
export const setUnitFromWidth = (w: number) => { unit = w / 1000; };
export const U = () => unit;
