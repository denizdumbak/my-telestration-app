// Başlık kartı: klip adı ve notu koyu zeminde. Sunum ve MP4 dışa aktarma aynı çizimi kullanır.
function wrap(g: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean), lines: string[] = []; let cur = "";
  for (const w of words) {
    const t = cur ? cur + " " + w : w;
    if (g.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, "") + "…"; }
  return lines;
}
export function drawTitleCard(g: CanvasRenderingContext2D, W: number, H: number, name: string, note: string, idx: number, total: number) {
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
  g.fillStyle = "#0e0f11"; g.fillRect(0, 0, W, H);
  const u = W / 1280, left = W * 0.1, maxW = W * 0.8;
  g.fillStyle = "#3cc9cb"; g.fillRect(left, H * 0.36 - 18 * u, 72 * u, 4 * u);
  g.textBaseline = "alphabetic"; g.textAlign = "left";
  g.fillStyle = "#8d949e"; g.font = `600 ${20 * u}px "JetBrains Mono", monospace`; g.fillText(`KLİP ${idx + 1} / ${total}`, left, H * 0.36 - 34 * u);
  g.fillStyle = "#f2f3f5"; g.font = `700 ${68 * u}px "Barlow Condensed", "Oswald", sans-serif`;
  const nl = wrap(g, name || "Klip", maxW, 2); let y = H * 0.36 + 56 * u;
  nl.forEach((l) => { g.fillText(l, left, y); y += 76 * u; });
  if (note) {
    g.fillStyle = "#b8bec7"; g.font = `500 ${30 * u}px "Barlow", sans-serif`; y += 8 * u;
    wrap(g, note, maxW, 4).forEach((l) => { g.fillText(l, left, y); y += 42 * u; });
  }
  g.restore();
}
