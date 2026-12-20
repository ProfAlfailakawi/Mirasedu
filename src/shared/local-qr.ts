import QRCode from "qrcode";

export type LocalQrOptions = { ecc?: "L" | "M" | "Q" | "H"; margin?: number };

/**
 * يولّد رمز QR محلياً على الجهاز (بلا أي طلب خارجي) ويعيده كصورة SVG مضمّنة
 * بمنطقة هادئة قياسية، حادّة عند الطباعة بأي مقاس. إن تعذّر التوليد لأي سبب
 * يعيد null ليعود المستدعي إلى المسار السابق تلقائياً.
 */
export function localQrDataUri(value: string, opts: LocalQrOptions = {}): string | null {
  try {
    const margin = Math.max(0, Math.floor(opts.margin ?? 4));
    const qr = QRCode.create(String(value), { errorCorrectionLevel: opts.ecc || "M" });
    const size = qr.modules.size;
    const data = qr.modules.data as ArrayLike<number>;
    if (!size || !data || data.length < size * size) return null;
    const total = size + margin * 2;
    let path = "";
    for (let y = 0; y < size; y += 1) {
      let x = 0;
      while (x < size) {
        if (!data[y * size + x]) {
          x += 1;
          continue;
        }
        const start = x;
        while (x < size && data[y * size + x]) x += 1;
        path += `M${start + margin} ${y + margin}h${x - start}v1h-${x - start}z`;
      }
    }
    if (!path) return null;
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges">` +
      `<rect width="${total}" height="${total}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  } catch {
    return null;
  }
}
