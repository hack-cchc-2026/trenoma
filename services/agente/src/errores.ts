import type { ErrorApi } from "@trenoma/contracts";

/** Error con respuesta conocida del contrato. */
export class ErrorAgente extends Error {
  readonly codigo: ErrorApi["error"]["codigo"];

  constructor(codigo: ErrorApi["error"]["codigo"], mensaje: string) {
    super(mensaje);
    this.name = "ErrorAgente";
    this.codigo = codigo;
  }
}

/** Algo que el modelo puede corregir, como un código que no existe. Su mensaje le llega al modelo. */
export class ErrorHerramienta extends Error {}
