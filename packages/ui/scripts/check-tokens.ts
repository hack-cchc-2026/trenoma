// Verifica que src/tokens.ts y src/styles/theme.css tengan los mismos colores.
// Corre con: node scripts/check-tokens.ts  (Node 22.18+ ejecuta TS sin compilar)
import { readFileSync } from "node:fs";
import { capa, destructivo, neutro, plano, semaforo } from "../src/tokens.ts";

const css = readFileSync(new URL("../src/styles/theme.css", import.meta.url), "utf8");
const enCss = new Map<string, string>();
for (const m of css.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) enCss.set(m[1], m[2].toLowerCase());

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const esperado: [string, string][] = [
  ...Object.entries(neutro).map(([k, v]) => [`tr-${kebab(k)}`, v] as [string, string]),
  ["tr-azul", plano.azul],
  ["tr-azul-hover", plano.azulHover],
  ["tr-azul-suave", plano.azulSuave],
  ["tr-azul-tinta", plano.azulTinta],
  ...Object.entries(semaforo).flatMap(([p, c]) => [
    [p, c.fill],
    [`${p}-suave`, c.suave],
    [`${p}-tinta`, c.tinta],
  ] as [string, string][]),
  ["destructive", destructivo],
  ...Object.entries(capa).map(([k, v]) => [`capa-${k}`, v] as [string, string]),
];

const errores = esperado.filter(([nombre, hex]) => enCss.get(nombre) !== hex.toLowerCase());
for (const [nombre, hex] of errores) {
  console.error(`✗ --${nombre}: tokens.ts=${hex} theme.css=${enCss.get(nombre) ?? "(falta)"}`);
}
if (errores.length) process.exit(1);
console.log(`✓ ${esperado.length} tokens sincronizados entre tokens.ts y theme.css`);
