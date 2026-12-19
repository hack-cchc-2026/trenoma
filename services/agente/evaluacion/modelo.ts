import type { LanguageModel } from "ai";
import { configDelEnv, crearModelo, OLLAMA_URL_DEFECTO } from "../src/ia.ts";

/**
 * Modelo para las evaluaciones: el del .env (igual que el servidor, ver `configDelEnv`), u Ollama local
 * con `--ollama` (`OLLAMA_URL` y `OLLAMA_MODELO`).
 */
export function elegirModelo(): { modelo: LanguageModel; nombre: string } {
  const env = process.argv.includes("--ollama")
    ? {
        IA_PROVEEDOR: "ollama",
        OLLAMA_URL: (process.env.OLLAMA_URL ?? OLLAMA_URL_DEFECTO).replace("host.docker.internal", "localhost"),
        OLLAMA_MODELO: process.env.OLLAMA_MODELO ?? "qwen2.5:3b",
      }
    : process.env;
  const config = configDelEnv(env);
  if (!config) {
    console.error("Falta el modelo en el .env de la raíz (MODELO_IA, OLLAMA_MODELO o IA_URL + IA_MODELO), o usa --ollama. Ver services/agente/README.md");
    process.exit(1);
  }
  return { modelo: crearModelo(config), nombre: `${config.proveedor}/${config.modelo}` };
}
