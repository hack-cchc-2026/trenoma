import { describe, expect, it } from "vitest";
import { almacenEnMemoria } from "../src/app.ts";
import { cargarSemilla, OBRAS_SEMILLA } from "../src/semilla.ts";

const raiz = new URL("../../../", import.meta.url);

describe("semilla", () => {
  it("guarda el plano de cada obra de datos/ con su empresa y obra", async () => {
    const almacen = almacenEnMemoria();
    expect(await cargarSemilla(almacen, raiz)).toBe(OBRAS_SEMILLA.length);
    const aromos = await almacen.buscar(OBRAS_SEMILLA[0]!.empresa_id, OBRAS_SEMILLA[0]!.obra_id);
    expect(aromos?.recintos.map((r) => r.codigo)).toContain("D-304-B");
    // Otra empresa no ve la obra de Andes Sur.
    expect(await almacen.buscar(OBRAS_SEMILLA[1]!.empresa_id, OBRAS_SEMILLA[0]!.obra_id)).toBeFalsy();
  });

  it("se salta una planilla que no está", async () => {
    const almacen = almacenEnMemoria();
    expect(await cargarSemilla(almacen, raiz, [{ empresa_id: "e", obra_id: "o", planilla: "datos/no-existe.csv" }])).toBe(0);
  });
});
