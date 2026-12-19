import QRCode from "qrcode-terminal/vendor/QRCode/index.js";
import niveles from "qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel.js";

/** El QR como filas de "0" y "1" ("1" = cuadro oscuro), para que la app lo dibuje. */
export function matrizQR(texto: string): string[] {
  const qr = new QRCode(-1, niveles.L);
  qr.addData(texto);
  qr.make();
  const lado = qr.getModuleCount();
  return Array.from({ length: lado }, (_, f) => Array.from({ length: lado }, (_, c) => (qr.isDark(f, c) ? "1" : "0")).join(""));
}
