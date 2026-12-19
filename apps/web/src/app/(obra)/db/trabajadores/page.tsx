import { SinObra } from "@/components/sin-obra";
import { administraCuentas, equipoActivo } from "@/lib/cuentas/servidor";
import { faltaObra, obraActual } from "@/lib/obra";
import { modoEjemplo } from "@/lib/entorno";
import { EDITAN_PLANTILLA } from "@/lib/plantilla/reglas";
import { plantillaDeObra } from "@/lib/plantilla/servidor";
import { exigirSeccion } from "@/lib/sesion";
import { PantallaPlantilla } from "./pantalla";

/** Trabajadores de la construcción elegida por cuadrilla, y el equipo de la empresa (quienes tienen cuenta). */
export default async function TrabajadoresDb({ searchParams }: { searchParams: Promise<{ obra?: string | string[] }> }) {
  const token = await exigirSeccion("/db");
  const falta = await faltaObra(token);
  if (falta) return <SinObra seccion="Trabajadores" falta={falta} />;
  // Con al menos una construcción (lo revisa faltaObra), siempre hay una elegida.
  const obra = (await obraActual((await searchParams).obra))!;
  const [plantilla, equipo, administra] = await Promise.all([plantillaDeObra(token, obra.id), equipoActivo(), administraCuentas(token)]);
  return (
    <PantallaPlantilla
      plantilla={plantilla}
      equipo={equipo}
      administra={administra}
      obra={obra}
      puedeEditar={EDITAN_PLANTILLA.includes(token.rol)}
      ejemplo={modoEjemplo()}
    />
  );
}
