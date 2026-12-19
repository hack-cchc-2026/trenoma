"use client";

import type { Plano } from "@trenoma/contracts";
import { EditorPlano } from "@/components/plano/editor-plano";
import { guardarPlanoEditado } from "./acciones";

export function Editor({ plano, ejemplo, aviso }: { plano: Plano; ejemplo?: string; aviso: string | null }) {
  return <EditorPlano plano={plano} aviso={aviso} onGuardar={(p) => guardarPlanoEditado(p, ejemplo)} className="flex-1" />;
}
