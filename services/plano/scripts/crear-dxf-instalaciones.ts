/**
 * Crea `ejemplos/casa-instalaciones.dxf` (3.23): casa ficticia con muros, recintos e instalaciones,
 * para probar «Añadir plano CAD» (ver docs/pruebas/guia-plano-y-chat.md).
 *   node scripts/crear-dxf-instalaciones.ts
 */
import { writeFileSync } from "node:fs";
import { casaInstalaciones } from "../test/dxf-sintetico.ts";

writeFileSync(new URL("../ejemplos/casa-instalaciones.dxf", import.meta.url), casaInstalaciones().toString());
console.log("ejemplos/casa-instalaciones.dxf listo.");
