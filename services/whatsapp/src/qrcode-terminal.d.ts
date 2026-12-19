declare module "qrcode-terminal" {
  const qrcode: { generate(texto: string, opciones?: { small?: boolean }): void };
  export default qrcode;
}
