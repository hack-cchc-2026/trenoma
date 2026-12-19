"use client";

import { Button } from "@trenoma/ui";
import { Printer } from "lucide-react";

export function Imprimir() {
  return (
    <Button onClick={() => window.print()}>
      <Printer aria-hidden />
      Imprimir o guardar PDF
    </Button>
  );
}
