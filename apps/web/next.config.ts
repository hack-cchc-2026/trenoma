import { existsSync } from "node:fs";
import type { NextConfig } from "next";

// Las llaves viven en el .env de la raíz, compartido por todos los servicios.
const env = "../../.env";
if (existsSync(env)) process.loadEnvFile(env);

const config: NextConfig = {
  transpilePackages: ["@trenoma/ui", "@trenoma/contracts", "@trenoma/login"],
  experimental: {
    // proxy.ts corre en todas las rutas y por defecto corta el cuerpo en 10 MB: los planos CAD llegan a 15 MB (3.22).
    proxyClientMaxBodySize: "16mb",
  },
};

export default config;
