/**
 * Genera un plano desde una planilla o un modelo IFC, sin servidor ni token.
 * Uso: pnpm --filter @trenoma/plano generar <planilla.xlsx|csv|modelo.ifc|ifczip> [salida.json] [--hoja Nombre] [--obra id] [--empresa id]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { generarPlano } from "./generador.ts";
import { ErrorModelo, esModeloIfc, leerIfc } from "./ifc.ts";
import { planoDesdeModelo } from "./modelo.ts";
import { ErrorPlanilla, leerPlanilla } from "./planilla.ts";

// pnpm --filter corre en la carpeta del paquete; INIT_CWD es donde se escribió el comando.
const base = process.env.INIT_CWD ?? process.cwd();
const args = process.argv.slice(2);
const opt = (n: string) => {
  const i = args.indexOf(`--${n}`);
  if (i === -1) return undefined;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const hoja = opt("hoja");
const obra = opt("obra") ?? "obra-demo";
const empresa = opt("empresa") ?? "empresa-demo";
const [entrada, salida] = args;
if (!entrada) {
  console.error("Uso: generar <planilla.xlsx|csv|modelo.ifc> [salida.json] [--hoja Nombre] [--obra id] [--empresa id]");
  process.exit(1);
}
try {
  const bytes = new Uint8Array(readFileSync(resolve(base, entrada)));
  const opciones = { empresa_id: empresa, obra_id: obra };
  let plano;
  let avisos: string[];
  if (esModeloIfc(bytes)) {
    const r = planoDesdeModelo(await leerIfc(bytes), opciones);
    ({ plano, avisos } = r);
    console.error(r.resumen);
  } else {
    const lectura = leerPlanilla(bytes, { hoja });
    const r = generarPlano(lectura.filas, opciones);
    plano = r.plano;
    avisos = [...lectura.avisos, ...r.avisos];
  }
  const json = JSON.stringify(plano, null, 2) + "\n";
  if (salida) writeFileSync(resolve(base, salida), json);
  else process.stdout.write(json);
  for (const a of avisos) console.error(`Aviso: ${a}`);
} catch (e) {
  if (e instanceof ErrorPlanilla || e instanceof ErrorModelo) {
    console.error(e.message);
    for (const d of e.detalles) console.error(`  - ${d}`);
    process.exit(2);
  }
  throw e;
}
