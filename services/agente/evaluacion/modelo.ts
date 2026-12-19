import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";

/** Modelo para las evaluaciones: `MODELO_IA` por Gateway, o Ollama local con `--ollama` (`OLLAMA_MODELO`). */
export function elegirModelo(): { modelo: LanguageModel; nombre: string } {
  if (process.argv.includes("--ollama")) {
    const url = (process.env.OLLAMA_URL ?? "http://localhost:11434").replace("host.docker.internal", "localhost");
    const nombre = process.env.OLLAMA_MODELO ?? "qwen2.5:3b";
    return { modelo: createOpenAICompatible({ name: "ollama", baseURL: `${url}/v1` })(nombre), nombre: `ollama/${nombre}` };
  }
  const nombre = process.env.MODELO_IA;
  if (!nombre) {
    console.error("Falta MODELO_IA en el .env de la raíz, o usa --ollama. Ver services/agente/README.md");
    process.exit(1);
  }
  return { modelo: nombre, nombre };
}
