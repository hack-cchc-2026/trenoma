import { API } from "@trenoma/contracts";
import { buttonVariants } from "@trenoma/ui";
import Link from "next/link";
import { administraCuentas } from "@/lib/cuentas/servidor";
import { ajustesDePantalla } from "@/lib/ia/servidor";
import { exigirSeccion } from "@/lib/sesion";
import { whatsappDePantalla } from "@/lib/whatsapp/servidor";
import { PantallaAjustes } from "./pantalla";
import { SeccionWhatsApp } from "./whatsapp";

/** Ajustes: el WhatsApp de cada persona (3.4) y, para la jefa de obra, el modelo de IA de la empresa (3.10). */
export default async function Ajustes() {
  const token = await exigirSeccion("/ajustes");
  const jefa = API.guardarConfigIA.roles.includes(token.rol);
  const [whatsapp, ia, administra] = await Promise.all([whatsappDePantalla(token), jefa ? ajustesDePantalla(token) : null, administraCuentas(token)]);
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-4 md:py-6">
      <h1 className="text-3xl">Ajustes</h1>
      {administra && (
        <section aria-labelledby="equipo" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4">
          <div>
            <h2 id="equipo" className="text-xl">
              Equipo
            </h2>
            <p className="mt-1">Invita a tu gente y decide su rol y su acceso.</p>
          </div>
          <Link href="/equipo" className={buttonVariants({ variant: "secondary" })}>
            Ver equipo
          </Link>
        </section>
      )}
      {/* Un solo botón principal por vista: si está el modelo de IA, el de WhatsApp va como secundario. */}
      <SeccionWhatsApp {...whatsapp} principal={!ia} />
      {ia && <PantallaAjustes {...ia} />}
    </div>
  );
}
