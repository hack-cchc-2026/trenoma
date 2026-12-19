declare module "qrcode-terminal/vendor/QRCode/index.js" {
  export default class QRCode {
    constructor(tipo: number, nivel: number);
    addData(texto: string): void;
    make(): void;
    getModuleCount(): number;
    isDark(fila: number, columna: number): boolean;
  }
}

declare module "qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel.js" {
  const niveles: { L: number; M: number; Q: number; H: number };
  export default niveles;
}
