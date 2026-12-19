import { redirect } from "next/navigation";
import { INICIO } from "@/lib/secciones";
import { obtenerSesion } from "@/lib/sesion";

export default async function Inicio() {
  const token = await obtenerSesion();
  redirect(token ? INICIO[token.rol] : "/login");
}
