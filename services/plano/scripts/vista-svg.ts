/**
 * Vista previa rápida: dibuja un plano JSON como SVG, un archivo por nivel.
 * Uso: pnpm --filter @trenoma/plano vista ejemplos/plano-ejemplo.json
 * Es solo para revisar el resultado; el visor real es del bloque WEB.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Plano } from "@trenoma/contracts";
import { centro } from "../src/generador.ts";

const entrada = process.argv[2];
if (!entrada) {
  console.error("Uso: vista <plano.json>");
  process.exit(1);
}
const ruta = resolve(process.env.INIT_CWD ?? process.cwd(), entrada);
const plano = Plano.parse(JSON.parse(readFileSync(ruta, "utf8")));
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const pts = (p: { x: number; y: number }[]) => p.map((q) => `${q.x},${q.y}`).join(" ");
const COLOR: Record<string, string> = { arquitectura: "#5b6472", estructura: "#2b2f36" };

for (const nivel of plano.niveles) {
  const partes: string[] = [];
  for (const r of plano.recintos.filter((x) => x.nivel === nivel.numero)) {
    const c = centro(r.poligono);
    partes.push(`<polygon points="${pts(r.poligono)}" fill="#eef2f6" stroke="#9aa6b4" stroke-width="0.02"/>`);
    partes.push(`<text x="${c.x}" y="${c.y}" font-size="0.3" text-anchor="middle" font-family="sans-serif">${esc(r.nombre)}</text>`);
    partes.push(`<text x="${c.x}" y="${c.y + 0.4}" font-size="0.26" text-anchor="middle" font-family="sans-serif" fill="#555">${esc(r.m2)} m²</text>`);
  }
  for (const capa of plano.capas) {
    for (const e of capa.elementos.filter((x) => x.nivel === nivel.numero && x.forma === "poligono")) {
      partes.push(`<polygon points="${pts(e.puntos)}" fill="${COLOR[capa.id] ?? "#888"}"/>`);
    }
  }
  const m = 1;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round((plano.ancho + 2 * m) * 40)}" height="${Math.round((plano.largo + 2 * m) * 40)}" viewBox="${-m} ${-m} ${plano.ancho + 2 * m} ${plano.largo + 2 * m}"><rect x="${-m}" y="${-m}" width="100%" height="100%" fill="#fff"/>${partes.join("")}<text x="-0.7" y="-0.35" font-size="0.4" font-family="sans-serif">${esc(nivel.nombre)} · Propuesta, validar con profesional</text></svg>`;
  const salida = ruta.replace(/\.json$/, `.nivel${nivel.numero}.svg`);
  writeFileSync(salida, svg);
  console.log(salida);
}
