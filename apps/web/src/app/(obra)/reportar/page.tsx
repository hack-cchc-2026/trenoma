import { obra } from "@trenoma/contracts/ejemplos";
import { modoEjemplo } from "@/lib/entorno";
import { exigirSeccion } from "@/lib/sesion";
import { Chat } from "./chat";

export default async function Reportar({ searchParams }: PageProps<"/reportar">) {
  const { nombre } = await exigirSeccion("/reportar");
  // Con Supabase, la obra llega por ?obra= hasta que DATOS conecte la obra del usuario (igual que /plano).
  const { obra: obraParam } = await searchParams;
  const obraId = modoEjemplo() ? obra.id : typeof obraParam === "string" && obraParam ? obraParam : null;
  return <Chat nombre={nombre.split(" ")[0]!} obraId={obraId} />;
}
