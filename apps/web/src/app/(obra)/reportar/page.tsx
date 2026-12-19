import { SinObra } from "@/components/sin-obra";
import { faltaObra, obraActual } from "@/lib/obra";
import { exigirSeccion } from "@/lib/sesion";
import { Chat } from "./chat";

export default async function Reportar({ searchParams }: PageProps<"/reportar">) {
  const token = await exigirSeccion("/reportar");
  const falta = await faltaObra(token);
  if (falta) return <SinObra seccion="Reportar" falta={falta} />;
  // La obra de la persona (la primera de su empresa, o la de ?obra= si es suya).
  const obra = await obraActual((await searchParams).obra);
  return <Chat nombre={token.nombre.split(" ")[0]!} obraId={obra?.id ?? null} />;
}
