import { S } from "../core/state";
import { drawScene } from "../render/motion";
import { render } from "../render/overlay";
import { toast } from "../ui/toast";
import { platform } from "../platform";

/** Görüntüyle birleşik ya da şeffaf PNG, orijinal çözünürlükte. */
export async function exportPng(withImage: boolean) {
  if (!S.objects.length && !withImage) { toast("Önce bir şey çiz"); return; }
  const out = document.createElement("canvas"); out.width = S.cv.width; out.height = S.cv.height;
  drawScene(out.getContext("2d")!, withImage); render();
  const blob = await new Promise<Blob>((r) => out.toBlob((b) => r(b!), "image/png"));
  await platform.deliverFile(withImage ? "telestrasyon.png" : "telestrasyon_seffaf.png", blob, blob);
}
