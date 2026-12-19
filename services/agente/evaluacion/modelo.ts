import type { LanguageModel } from "ai";
import { configDelEnv, crearModelo } from "../src/ia.ts";

/**
 * Modelo para las evaluaciones: el de las variables de la terminal (ver `configDelEnv`). Con `--ollama` usa un
 * Ollama de este PC (`OLLAMA_URL` y `OLLAMA_MODELO`), solo para probar sin gastar créditos: la app no lo ofrece.
 */
export function elegirModelo(): { modelo: LanguageModel; nombre: string } {
  if (process.argv.includes("--ollama")) {
    const url = (process.env.OLLAMA_URL ?? "http://localhost:11434").replace("host.docker.internal", "localhost").replace(/(\/v1)?\/*$/, "");
    const modelo = process.env.OLLAMA_MODELO ?? "qwen2.5:3b";
    return { modelo: crearModelo({ proveedor: "openai", url: `${url}/v1`, modelo, llave: null }), nombre: `ollama/${modelo}` };
  }
  const config = configDelEnv();
  if (!config) {
    console.error("Falta el modelo: define IA_URL, IA_MODELO e IA_API_KEY en esta terminal, o usa --ollama. Ver services/agente/README.md");
    process.exit(1);
  }
  return { modelo: crearModelo(config), nombre: `${config.proveedor}/${config.modelo}` };
}
