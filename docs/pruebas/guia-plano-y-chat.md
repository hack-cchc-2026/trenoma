# Guía de pruebas: editar el plano, planos CAD y chat (3.23 y 3.24)

Para probar a mano lo nuevo de 3.23 y 3.24: editar el plano, «Añadir plano CAD» desde Proyectos, la burbuja de chat y el historial de reportes. Todos los datos son ficticios.

Conviene hacerlas en orden: si la parte 1 sale mal, la 3 también.

| | Qué prueba | Qué necesita |
|---|---|---|
| **1. Pantallas** | Editor del plano, burbuja e historial | Solo el repo, en modo de ejemplo |
| **2. Pruebas automáticas** | Paso de CAD a plano, permisos y guardado | Solo el repo |
| **3. Todo junto** | Subir un CAD real, pasarlo al plano, que no se pierda y que otra empresa no lo vea | `.env` completo y docker compose, o moduar.sktrive.cl ya redesplegado |

Archivo para las pruebas: [`services/plano/ejemplos/casa-instalaciones.dxf`](../../services/plano/ejemplos/casa-instalaciones.dxf). Es una casa de 10 × 8 m con 4 piezas, agua potable, alcantarillado, iluminación, ductos y pilares. Ábranlo antes en LibreCAD o AutoCAD si quieren ver qué trae.

## Antes de partir

```powershell
git pull
```

```powershell
corepack pnpm install
```

## 1. Pantallas, en modo de ejemplo

El modo de ejemplo se activa solo si no hay `.env` en la raíz. Si ya tienes uno, hazlo en una copia aparte del repo (ver plan B en [`guion-demo.md`](../guion-demo.md)).

```powershell
corepack pnpm --filter "@trenoma/web" dev
```

Abre <http://localhost:3000> y entra como **Jefa de obra**. En modo de ejemplo no se puede pasar un CAD al plano (eso necesita el servicio PLANO, ver la parte 3), pero sí todo lo demás.

### Editor del plano

| # | Haz esto | Tiene que pasar | ¿Bien? |
|---|---|---|---|
| 1.1 | `Plano` → **Editar plano** | Se abre el editor con Los Aromos, el piso 2 y la barra de herramientas | |
| 1.2 | **Cañería**, toca 3 puntos dentro del plano y **Terminar** | Queda una línea con guiones del color de sanitaria | |
| 1.3 | **Canal eléctrico** y **Ducto**, igual que 1.2 | Líneas con el color de eléctrica y de clima | |
| 1.4 | **Muro**, toca 2 puntos y pulsa Enter | Queda un muro gris | |
| 1.5 | **Pilar** y toca una vez | Queda un cuadrado de 30 × 30 cm | |
| 1.6 | **Recinto**, toca 4 esquinas fuera del edificio y vuelve a tocar la primera | Aparece `R-201 Recinto nuevo`, queda elegido y el plano se agranda | |
| 1.7 | En «Lo elegido», nombre «Bodega de obra» → **Cambiar nombre** | El rótulo cambia en el plano | |
| 1.8 | Pon el código de otro recinto del piso (por ejemplo `P-201`) y **Guardar plano** | No guarda: «El código P-201 está repetido en el mismo piso» | |
| 1.9 | **Deshacer** hasta que el código vuelva a `R-201` | Se van deshaciendo los cambios uno por uno | |
| 1.10 | **Elegir**, toca la cañería de 1.2 y cámbiale la capa a Eléctrica | Cambia de color | |
| 1.11 | Con la cañería elegida, **Borrar** | Desaparece | |
| 1.12 | **Piso arriba** | Aparece «Piso 3», vacío | |
| 1.13 | **Guardar plano** | «Plano guardado. Queda como propuesta…» | |
| 1.14 | **Volver al plano** | La Bodega y lo dibujado se ven en 2D y en 3D, cada cosa en su capa | |
| 1.15 | Sal y entra como **Capataz**, abre `Plano` | No aparece «Editar plano». Si escribe `/plano/editar` a mano, lo devuelve a `/plano` | |
| 1.16 | Repite 1.2 a 1.6 en el celular (o a 390 px en el navegador) | Se dibuja con el dedo y los botones se tocan bien | |
| 1.17 | Piso 2: **Elegir**, toca `D-201-E Estar` → **Unir con otro recinto** → toca `D-201-B Baño` | Quedan como un solo `D-201-E` de unos 28 m², con el muro entre los dos incluido; el piso baja de 10 a 9 recintos | |
| 1.18 | **Unir con otro recinto** y toca un recinto lejano (por ejemplo `D-203-B`) | No se une: «Solo se unen recintos que se tocan o que separa un muro» | |
| 1.19 | En el piso 2, **Bajar este piso** | Lo del piso 2 pasa al piso 1 y al revés; queda elegido el piso 1. En el piso de más arriba, «Subir este piso» está apagado | |

### Burbuja de chat e historial

| # | Haz esto | Tiene que pasar | ¿Bien? |
|---|---|---|---|
| 1.17 | Entra como **Jefa de obra** y abre `Plano` | Hay una burbuja negra abajo a la derecha (en el celular, sobre la barra de secciones) | |
| 1.18 | Ábrela, escribe «Se está pasando el agua en el baño del D-204» y envíalo | Responde y muestra la tarjeta de la propuesta (en modo de ejemplo dice «Respuesta de ejemplo») | |
| 1.19 | Ve a `Aprobar` sin cerrar la burbuja | La conversación sigue ahí | |
| 1.20 | Escape | La burbuja se cierra | |
| 1.21 | Abre `Reportar` | No aparece la burbuja. A la izquierda (en el celular, botón **Historial**) está «Historial de reportes» con el chat de 1.18, la marca «burbuja» y su código H-1xx | |
| 1.22 | Toca ese chat | Se abren los mensajes y la tarjeta | |
| 1.23 | Escribe otra frase en ese chat | Se agrega al mismo chat y queda arriba del historial | |
| 1.24 | **Nuevo reporte** y manda «Falta la baranda en el pasillo P-201» | Aparece como un segundo chat | |
| 1.25 | Recarga la página | Los dos chats siguen ahí | |
| 1.26 | Borra uno con el ícono del basurero | Sale de la lista | |
| 1.27 | Entra como **Capataz** | Su historial está vacío: es de cada persona | |
| 1.28 | Entra como **Oficina técnica** o **Bodeguero** | No hay burbuja: esos roles no reportan | |

El historial queda en el navegador, no en la base: en otro celular no se ve. Los hallazgos y el registro sí quedan en la base, como siempre.

## 2. Pruebas automáticas

```powershell
corepack pnpm --filter "@trenoma/plano" check
```

```powershell
corepack pnpm --filter "@trenoma/web" check
```

| # | Qué revisa | Tiene que salir | ¿Bien? |
|---|---|---|---|
| 2.1 | PLANO, todas las pruebas | 75 pasan, 1 saltada | |
| 2.2 | `test/cad-a-plano.test.ts`: nombres de capas, casa de la guía, mm sin unidades, segundo piso, otra empresa, capataz, guardar, planos en carpeta | Todas pasan | |
| 2.3 | Web: `test/edicion-plano.test.ts` y `test/historial-chat.test.ts` | Todas pasan (web 99 en total) | |

## 3. Todo junto

1. `.env` completo y docker compose arriba, según [`infra/README.md`](../../infra/README.md). O moduar.sktrive.cl, **después** de que se redespliegue en Coolify con `main`.
2. Una cuenta de **jefa de obra** o **oficina técnica**, otra de **capataz** de la misma empresa, y una cuenta de **otra empresa**.
3. Una construcción de prueba en `Proyectos` (por ejemplo «Casa CAD prueba»), para no pisar el plano de Los Aromos.

### Añadir plano CAD

| # | Haz esto | Tiene que pasar | ¿Bien? |
|---|---|---|---|
| 3.1 | `Proyectos`, en «Casa CAD prueba»: **Añadir plano CAD** | Se abre «Añadir plano CAD» con el nombre de la construcción | |
| 3.2 | Sube `casa-instalaciones.dxf` | Pasa a la pantalla de capas, con el dibujo a la izquierda | |
| 3.3 | Revisa la capa propuesta para cada una | A-MUROS → Muros, RECINTOS → Recintos, AGUA POTABLE y ALCANTARILLADO → Sanitaria, E-ILUMINACION → Eléctrica, M-DUCTOS → Clima, S-PILARES → Estructura, TEXTOS, COTAS y MOBILIARIO → No usar | |
| 3.4 | Piso 1, altura 2,4 → **Pasar al plano** | «Listo: 4 recintos y 20 muros e instalaciones en el piso 1», con un solo aviso: «Instalaciones reconocidas, cada una en su recinto: Luminaria (3).» | |
| 3.5 | **Ver en plano** | 4 piezas: Estar comedor 30 m², Cocina 20 m², Dormitorio 18 m², `B-01` Baño 12 m². Capas: Arquitectura 7, Estructura 4, Eléctrica 5, Sanitaria 2, Clima 2 | |
| 3.6 | 3D | Muros y pilares levantados; cañerías abajo, canales eléctricos y ductos arriba | |
| 3.7 | Vuelve a «Añadir plano CAD», usa el mismo archivo con **piso 2** y sin marcar «Borrar los otros pisos» | El plano queda con Piso 1 y Piso 2 | |
| 3.8 | Lo mismo, con piso 2 y cambiando AGUA POTABLE a «No usar» | El piso 2 se reemplaza y queda con 1 cañería | |
| 3.9 | Sube `services/plano/ejemplos/departamento-ejemplo.dxf` y pásalo con «Borrar los otros pisos» marcado | Aviso «se dedujeron N recintos desde los muros». Queda un solo piso | |
| 3.10 | `Plano` → **Editar plano**: corrige el nombre de un recinto deducido y **Guardar plano** | Se guarda y se ve en `Plano` | |
| 3.10b | Sube el DWG del duplex (`duplex-house-with-balcony.dwg`, dos plantas lado a lado, sin capa de recintos) y pásalo con «Borrar los otros pisos» y la casilla de plantas marcada | «Listo: … en los pisos 1 y 2». Avisos: unidades corregidas a metros, «2 plantas lado a lado… alineadas por la escalera» y nombres por muebles | |
| 3.10c | **Ver en plano**, piso 1 y piso 2, y en 3D | Una casa de ~17 × 16 m con dos pisos uno sobre otro. Piso 1: Estar comedor, Cocina, Baño, Dormitorios, Escalera y 3 Terrazas. Piso 2: Baños, Dormitorios, Estar y Escalera, en el mismo lugar que la de abajo | |
| 3.10d | Sube `services/plano/ejemplos/depto-instalaciones.dxf` y pásalo con «Borrar los otros pisos» | Aviso «Instalaciones reconocidas, cada una en su recinto: Enchufe (8), Luminaria (6), Interruptor (3)…». IG-GAS va a «Gas». A-ARTEFACTOS va a «No usar», pero el WC, el lavamanos y la ducha igual aparecen | |
| 3.10e | **Ver en plano** y toca el **Baño** (en 2D y en 3D) | Ficha «Instalaciones»: Eléctrica (Luminaria), Sanitaria (Ducha, Lavamanos, WC y metros de agua fría, agua caliente y alcantarillado), Clima (Rejilla, ducto de extracción). Lo de los otros recintos se ve tenue | |
| 3.10f | Toca la **Cocina** y apaga Eléctrica, Sanitaria y Clima | En la capa Gas (ocre) se ven la cocina a gas, la llave y la red de gas natural; la ficha dice Gas: Cocina a gas, Llave de gas, Gas natural con sus metros | |
| 3.11 | Desde el celular, reporta como **capataz** algo en un recinto del plano nuevo | El agente ubica el hallazgo en ese recinto | |

### Que no se pierda y que nadie más lo vea

| # | Haz esto | Tiene que pasar | ¿Bien? |
|---|---|---|---|
| 3.12 | Reinicia PLANO: `docker compose -f infra/docker-compose.yml restart plano` (en el VPS, redesplegar) | El plano editado sigue igual, no vuelve al de la planilla | |
| 3.13 | Entra como **capataz** | Ve el plano, pero no «Editar plano» ni «Añadir plano CAD» | |
| 3.14 | Entra con la cuenta de **otra empresa** | No ve «Casa CAD prueba», ni su plano, ni sus CAD | |
| 3.15 | En el chat del celular real: manda un reporte, cierra la app y vuelve a `Reportar` | El chat está en el historial | |

Para 3.12 en local, la carpeta queda dentro del volumen de PLANO, en `/datos-plano/cad/_planos`.

## Si algo sale mal

Anoten en [`AVANCE.md`](../../AVANCE.md), en Mensajes, el número de la prueba, qué hicieron, qué esperaban y qué salió. Si es un CAD propio, digan de qué programa y versión salió, y no suban el archivo si no es ficticio: el repo es público.
