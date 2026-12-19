/**
 * 3.25 · Crea `ejemplos/depto-instalaciones.dxf` (departamento ficticio con instalaciones dibujadas como
 * bloques, capas y textos) y lo pasa al plano con el lector CAD: `ejemplos/plano-depto-instalaciones.json`.
 * Ese JSON es el plano de ejemplo «Depto instalaciones» de la web (se copia a apps/web/src/ejemplos).
 *   node scripts/crear-depto-instalaciones.ts
 */
import { writeFileSync } from "node:fs";
import { leerArchivoCad } from "../src/cad/leer.ts";
import { planoDesdeCad } from "../src/cad/a-plano.ts";
import { departamentoInstalaciones } from "../test/dxf-sintetico.ts";

const texto = departamentoInstalaciones().toString();
writeFileSync(new URL("../ejemplos/depto-instalaciones.dxf", import.meta.url), texto);
const dibujo = await leerArchivoCad(new TextEncoder().encode(texto), {
  empresa_id: "emp-andes",
  obra_id: "obr-aromos",
  nombre: "depto-instalaciones.dxf",
  subido_por: { id: "usr-oficina", nombre: "Oficina técnica" },
  ahora: new Date("2026-12-19T12:00:00Z"),
});
const { plano, avisos } = planoDesdeCad(dibujo, { obra_id: "obr-aromos" }, { ahora: new Date("2026-12-19T12:00:00Z") });
// Ids fijos, para que el JSON no cambie cada vez que se corre.
let n = 0;
const fijo = { ...plano, id: "pla-depto-instalaciones" };
const ids = new Map<string, string>();
for (const r of fijo.recintos) ids.set(r.id, `rec-${r.codigo.toLowerCase()}`);
fijo.recintos = fijo.recintos.map((r) => ({ ...r, id: ids.get(r.id)! }));
fijo.capas = fijo.capas.map((c) => ({ ...c, elementos: c.elementos.map((e) => ({ ...e, id: `${c.id}-${++n}`, ...(e.recintos ? { recintos: e.recintos.map((x) => ids.get(x) ?? x) } : {}) })) }));
writeFileSync(new URL("../ejemplos/plano-depto-instalaciones.json", import.meta.url), JSON.stringify(fijo, null, 1) + "\n");
console.log(avisos.join("\n"));
console.log("ejemplos/depto-instalaciones.dxf y ejemplos/plano-depto-instalaciones.json listos.");
