import { existsSync } from "node:fs";
import type { NextConfig } from "next";

// Las llaves viven en el .env de la raíz, compartido por todos los servicios.
const env = "../../.env";
if (existsSync(env)) process.loadEnvFile(env);

const config: NextConfig = {
  transpilePackages: ["@trenoma/ui", "@trenoma/contracts", "@trenoma/login"],
};

export default config;
