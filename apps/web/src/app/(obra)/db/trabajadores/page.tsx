import { SinObra } from "@/components/sin-obra";
import { faltaObra, obraActual } from "@/lib/obra";
import { modoEjemplo } from "@/lib/entorno";
import { EDITAN_PLANTILLA } from "@/lib/plantilla/reglas";
import { plantillaDeObra } from "@/lib/plantilla/servidor";
import { exigirSeccion } from "@/lib/sesion";
import { PantallaPlantilla } from "./pantalla";

/** Plantilla de trabajadores de la construcción elegida: cuadrillas y quién está en cada una. */
export default async function TrabajadoresDb({ searchParams }: { searchParams: Promise<{ obra?: string | string[] }> }) {
  const token = await exigirSeccion("/db");
  const falta = await faltaObra(token);
  if (falta) return <SinObra seccion="Trabajadores" falta={falta} />;
  // Con al menos una construcción (lo revisa faltaObra), siempre hay una elegida.
  const obra = (await obraActual((await searchParams).obra))!;
  return (
    <PantallaPlantilla
      plantilla={await plantillaDeObra(token, obra.id)}
      obra={obra}
      puedeEditar={EDITAN_PLANTILLA.includes(token.rol)}
      ejemplo={modoEjemplo()}
    />
  );
}
