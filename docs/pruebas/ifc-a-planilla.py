"""
Saca los recintos (IfcSpace) de un modelo IFC y los escribe como planilla de recintos de MODUAR
(la que lee services/plano). Así se hizo datos/planilla-casa-fzk.csv (tarea 3.14).

  uvx --with ifcopenshell python -I docs/pruebas/ifc-a-planilla.py casa.ifc planilla.csv

Toma la caja de cada recinto en coordenadas del mundo (X, Y, ancho, largo, alto) y la superficie
neta de sus cantidades. Los pisos se numeran desde 1 por cota. Los códigos y nombres en español de
la planilla del repo se pusieron a mano después; aquí salen los nombres del IFC.

Modelo usado: "AC20-FZK-Haus" del KIT (Instituto de Tecnología de Karlsruhe), casa de referencia
abierta de 2 pisos. El IFC no se sube al repo: se descarga de la página de modelos IFC del KIT.
"""
import csv
import sys

import ifcopenshell
import ifcopenshell.geom
import ifcopenshell.util.element as ue

if len(sys.argv) != 3:
    sys.exit("Uso: ifc-a-planilla.py <modelo.ifc> <planilla.csv>")

modelo = ifcopenshell.open(sys.argv[1])
ajustes = ifcopenshell.geom.settings()
ajustes.set("use-world-coords", True)

recintos = []
for espacio in modelo.by_type("IfcSpace"):
    piso = ue.get_container(espacio) or ue.get_aggregate(espacio)
    area = None
    for cantidades in ue.get_psets(espacio, qtos_only=True).values():
        area = area or cantidades.get("NetFloorArea") or cantidades.get("GrossFloorArea")
    v = ifcopenshell.geom.create_shape(ajustes, espacio).geometry.verts
    xs, ys, zs = v[0::3], v[1::3], v[2::3]
    ancho, largo = max(xs) - min(xs), max(ys) - min(ys)
    recintos.append({
        "nombre": espacio.LongName or espacio.Name,
        "codigo": espacio.Name,
        "piso": piso.Name if piso else "",
        "cota": round(min(zs), 2),
        "x": round(min(xs), 2), "y": round(min(ys), 2),
        "ancho": round(ancho, 2), "largo": round(largo, 2), "alto": round(max(zs) - min(zs), 2),
        "m2": round(area or ancho * largo, 1),
    })

cotas = sorted({r["cota"] for r in recintos})
with open(sys.argv[2], "w", newline="", encoding="utf-8") as f:
    w = csv.writer(f)
    w.writerow(["Código", "Recinto", "Piso", "Superficie (m²)", "Ancho", "Largo", "X", "Y", "Altura"])
    for r in sorted(recintos, key=lambda r: (r["cota"], r["codigo"])):
        w.writerow([r["codigo"], r["nombre"], cotas.index(r["cota"]) + 1, r["m2"], r["ancho"], r["largo"], r["x"], r["y"], r["alto"]])
print(f"{len(recintos)} recintos en {len(cotas)} pisos → {sys.argv[2]}")
