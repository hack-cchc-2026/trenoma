/**
 * Genera un plano desde una planilla, sin servidor ni token.
 * Uso: pnpm --filter @trenoma/plano generar <planilla.xlsx|csv> [salida.json] [--hoja Nombre] [--obra id] [--empresa id]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { generarPlano } from "./generador.ts";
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
  console.error("Uso: generar <planilla.xlsx|csv> [salida.json] [--hoja Nombre] [--obra id] [--empresa id]");
  process.exit(1);
}
try {
  const lectura = leerPlanilla(new Uint8Array(readFileSync(resolve(base, entrada))), { hoja });
  const { plano, avisos } = generarPlano(lectura.filas, { empresa_id: empresa, obra_id: obra });
  const json = JSON.stringify(plano, null, 2) + "\n";
  if (salida) writeFileSync(resolve(base, salida), json);
  else process.stdout.write(json);
  for (const a of [...lectura.avisos, ...avisos]) console.error(`Aviso: ${a}`);
} catch (e) {
  if (e instanceof ErrorPlanilla) {
    console.error(e.message);
    for (const d of e.detalles) console.error(`  - ${d}`);
    process.exit(2);
  }
  throw e;
}
