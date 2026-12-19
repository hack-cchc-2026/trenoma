import { exigirSeccion } from "@/lib/sesion";
import { obraActual } from "@/lib/obra";
import { Chat } from "./chat";

export default async function Reportar({ searchParams }: PageProps<"/reportar">) {
  const { nombre } = await exigirSeccion("/reportar");
  // La obra de la persona (la primera de su empresa, o la de ?obra= si es suya).
  const obra = await obraActual((await searchParams).obra);
  return <Chat nombre={nombre.split(" ")[0]!} obraId={obra?.id ?? null} />;
}
