"use client";

import { Button } from "@trenoma/ui";
import { Upload } from "lucide-react";
import { useState } from "react";
import { ExploradorArchivos } from "@/components/archivos/explorador";
import { SubirArchivo } from "@/components/archivos/subir";
import { carpetasDe, claveDeRuta } from "@/lib/archivos/reglas";
import type { PantallaArchivos as Datos } from "@/lib/archivos/servidor";

export function PantallaArchivos({ veTodo, storage, aviso, error, ...datos }: Datos) {
  const [subiendo, setSubiendo] = useState(false);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <p>
          {veTodo
            ? "Ves todos los archivos de la empresa."
            : "Ves los archivos que subiste, los que te compartieron, los planos y lo que escribe el agente. La jefa de obra y administración ven todos."}
        </p>
        {aviso && <p className="text-sm text-muted-foreground">{aviso}</p>}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </div>
      {!error && (
        <ExploradorArchivos
          {...datos}
          elegirObra
          acciones={(ruta) =>
            subiendo ? (
              <div className="w-full">
                {/* Con otra carpeta abierta, el formulario vuelve a partir con ella. */}
                <SubirArchivo
                  key={claveDeRuta(ruta)}
                  obras={datos.obras}
                  trabajadores={datos.trabajadores}
                  carpetas={carpetasDe(datos.archivos)}
                  storage={storage}
                  ruta={ruta}
                  alCerrar={() => setSubiendo(false)}
                />
              </div>
            ) : (
              <Button onClick={() => setSubiendo(true)}>
                <Upload aria-hidden />
                Subir archivo
              </Button>
            )
          }
        />
      )}
    </div>
  );
}
