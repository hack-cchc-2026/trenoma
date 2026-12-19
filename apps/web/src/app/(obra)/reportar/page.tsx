import { exigirSeccion } from "@/lib/sesion";
import { Chat } from "./chat";

export default async function Reportar() {
  const { nombre } = await exigirSeccion("/reportar");
  return <Chat nombre={nombre.split(" ")[0]!} />;
}
