import { API } from "@trenoma/contracts";
import { ajustesDePantalla } from "@/lib/ia/servidor";
import { exigirSeccion } from "@/lib/sesion";
import { whatsappDePantalla } from "@/lib/whatsapp/servidor";
import { PantallaAjustes } from "./pantalla";
import { SeccionWhatsApp } from "./whatsapp";

/** Ajustes: el WhatsApp de cada persona (3.4) y, para la jefa de obra, el modelo de IA de la empresa (3.10). */
export default async function Ajustes() {
  const token = await exigirSeccion("/ajustes");
  const jefa = API.guardarConfigIA.roles.includes(token.rol);
  const [whatsapp, ia] = await Promise.all([whatsappDePantalla(token), jefa ? ajustesDePantalla(token) : null]);
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-4 md:py-6">
      <h1 className="text-3xl">Ajustes</h1>
      {/* Un solo botón principal por vista: si está el modelo de IA, el de WhatsApp va como secundario. */}
      <SeccionWhatsApp {...whatsapp} principal={!ia} />
      {ia && <PantallaAjustes {...ia} />}
    </div>
  );
}
