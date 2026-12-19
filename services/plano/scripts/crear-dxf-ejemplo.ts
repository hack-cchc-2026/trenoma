/**
 * Escribe `ejemplos/departamento-ejemplo.dxf` (departamento ficticio, para probar la subida de planos CAD)
 * y el plano ya leído que usa la web en modo de ejemplo:
 *   node scripts/crear-dxf-ejemplo.ts
 * La web usa una copia en `apps/web/src/ejemplos/dibujo-cad-ejemplo.json`: si cambia, cópialo allá.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { leerArchivoCad } from "../src/cad/leer.ts";
import { departamentoEjemplo } from "../test/dxf-sintetico.ts";

const dxf = new URL("../ejemplos/departamento-ejemplo.dxf", import.meta.url);
writeFileSync(dxf, departamentoEjemplo().toString());
const dibujo = await leerArchivoCad(new Uint8Array(readFileSync(dxf)), {
  empresa_id: "aaaaaaaa-0000-4000-8000-000000000001",
  obra_id: "aaaaaaaa-0000-4000-8000-000000000002",
  nombre: "departamento-ejemplo.dxf",
  subido_por: { id: "ejemplo", nombre: "Oficina técnica (ejemplo)" },
  ahora: new Date("2026-12-19T09:00:00-03:00"),
});
writeFileSync(new URL("../ejemplos/dibujo-cad-ejemplo.json", import.meta.url), JSON.stringify({ ...dibujo, id: "cad-ejemplo" }) + "\n");
console.log(`departamento-ejemplo.dxf: ${dibujo.capas.length} capas, ${dibujo.entidades} entidades, ${dibujo.ancho} × ${dibujo.largo} ${dibujo.unidades}`);
for (const a of dibujo.avisos) console.log(`  aviso: ${a}`);
