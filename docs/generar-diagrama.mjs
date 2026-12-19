// Genera docs/arquitectura.png desde docs/arquitectura.svg. Usa el sharp que ya trae Next.js en apps/web.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ruta = (p) => fileURLToPath(new URL(p, import.meta.url));
const next = createRequire(ruta("../apps/web/package.json")).resolve("next/package.json");
const sharp = createRequire(next)("sharp");
const { width, height } = await sharp(ruta("arquitectura.svg"), { density: 144 }).png({ palette: true }).toFile(ruta("arquitectura.png"));
console.log(`docs/arquitectura.png: ${width} × ${height}`);
