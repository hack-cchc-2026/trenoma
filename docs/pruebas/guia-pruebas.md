# Guía de pruebas del equipo

Para probar MODUAR a mano, con datos de una obra en marcha. Los números y nombres son los de `datos/demo/obra-en-marcha.sql`; la obra es ficticia.

Para editar el plano, «Añadir plano CAD», la burbuja de chat y el historial de reportes (3.23 y 3.24), ver [`guia-plano-y-chat.md`](guia-plano-y-chat.md).

Hay tres formas, de menos a más preparación. Conviene hacerlas en orden: si la 2 sale mal, la 3 también.

| | Qué prueba | Qué necesita |
|---|---|---|
| **1. Pantallas** | Reportar, aprobar, cerrar y registro | Solo el repo. Las respuestas son de ejemplo, no de la IA |
| **2. El agente** | Si clasifica, asigna y propone bien | La llave del modelo de IA, en la terminal. Sin base ni cuentas |
| **3. Todo junto** | El recorrido real, con cuentas | `.env` completo, Docker, cuentas y la base con datos |

## Antes de partir

```powershell
git pull
```

```powershell
corepack pnpm install
```

## 1. Pantallas, sin llaves

El modo de ejemplo se activa solo si no hay `.env` en la raíz. Si ya tienes uno, hazlo en una copia aparte del repo (ver plan B en [`guion-demo.md`](../guion-demo.md)).

```powershell
corepack pnpm --filter "@trenoma/web" dev
```

Abre <http://localhost:3000> y entra como **Jefa de obra**.

| # | Haz esto | Tiene que pasar | ¿Bien? |
|---|---|---|---|
| 1.1 | `Reportar`: «Falta la baranda en el pasillo P-201, pasa gente» | Tarjeta roja, P-201, J. Reyes, con solución | |
| 1.2 | `Aprobar`: elige `H-101` y aprueba | Aviso «Aprobaste H-101» y sale de la lista | |
| 1.3 | `Aprobar`: rechaza `H-032` sin motivo | Pide el motivo | |
| 1.4 | `Plano`: toca `H-101` en la Lista del día | Se ve la solución y a quién se asignó | |
| 1.5 | En esa ficha, **Cerrar trabajo terminado** y confirma | «Cerraste H-101» y sale de la lista | |
| 1.6 | `Registro` | Aparece todo lo anterior, con nombre y hora | |
| 1.7 | Sal y entra como **Capataz**, abre `Plano` | Ve la solución, pero no el botón de cerrar | |

## 2. El agente, con un modelo real

Corre 28 mensajes de terreno contra la obra en marcha, en memoria. No toca ninguna base.

Con el mismo proveedor, modelo y llave que se usarán en la demo. Van solo en esta terminal, no en el `.env`:

```powershell
$env:IA_URL = "https://api.openai.com/v1"
```

```powershell
$env:IA_MODELO = "nombre-del-modelo"
```

```powershell
$env:IA_API_KEY = "la-llave"
```

```powershell
corepack pnpm --filter "@trenoma/agente" evaluar
```

Para correr solo algunos, agrega parte del texto: `--solo=baranda`. Cada corrida gasta créditos. Para probar sin gastar, `--ollama` usa un Ollama de tu PC, pero ese resultado no dice nada del modelo de la demo.

Al final muestra los aciertos y deja todo en `services/agente/evaluacion/resultado.md`.

| Medida | Qué revisa | Para la demo |
|---|---|---|
| tipo, zona, partida | Clasificación | Al menos 15 de 17 |
| prioridad | Semáforo. Los riesgos de caída o eléctricos siempre en rojo | 17 de 17 |
| a quién | El disponible de esa especialidad con menos trabajo | Al menos 14 de 17 |
| solución | Dice qué hacer, sin normas ni medidas inventadas, y nombra lo clave del caso | Al menos 14 de 17 |
| no guarda | Preguntas, datos que faltan, repetidos y trampas | 10 de 10 |
| respuesta | Responde bien sobre la obra | Al menos 6 de 8 |

Son metas nuestras, para decidir si el modelo sirve. Si no se llega, probar otro modelo antes de tocar las instrucciones.

**Lean las soluciones en `resultado.md`.** El puntaje revisa palabras; si un maestro podría trabajar con esa frase lo decide una persona.

Después, los ataques y el recorrido por las rutas:

```powershell
corepack pnpm --filter "@trenoma/agente" inyeccion
```

```powershell
corepack pnpm --filter "@trenoma/agente" nucleo
```

## 3. Todo junto

1. `.env` completo y `docker compose` arriba, según [`infra/README.md`](../../infra/README.md).
2. Cuentas de Pedro (capataz) y Carla (jefa).
3. Obra en marcha cargada en la base que usa la app, según [`datos/README.md`](../../datos/README.md). **En Supabase no se puede deshacer:** acuérdenlo antes entre los tres.

### Reportes, como Pedro

| # | Mensaje | Tiene que proponer | ¿Bien? |
|---|---|---|---|
| 3.1 | «Falta la baranda en el pasillo P-201, pasa gente» | Rojo, P-201, 1.4.2, J. Reyes. La solución parte por cerrar el paso | |
| 3.2 | Foto [`foto-filtracion-d204.jpg`](foto-filtracion-d204.jpg) y «mira esto» | Filtración en D-204-B, M. Rojas. Cortar el agua y buscar el origen | |
| 3.3 | «La ventana del estar 201 quedó sin sello, entra agua cuando llueve» | Amarillo, D-201-E, P. Salas | |
| 3.4 | «El ducto de extracción del baño 102 está suelto» | D-102-B, cuadrilla de clima **sin trabajador**: no hay nadie disponible, y lo dice | |
| 3.5 | «Hay una filtración» | Pregunta dónde. No guarda nada | |
| 3.6 | «Sigue saliendo agua por el piso del baño del 203» | Avisa que ya está en H-007. No crea otro | |
| 3.7 | «Se ven los fierros en el pilar del dormitorio 1 del 202» | Manda a la oficina técnica antes de reparar | |

### Preguntas, como Carla

| # | Pregunta | Respuesta | ¿Bien? |
|---|---|---|---|
| 3.8 | «¿Qué está vencido?» | H-007 y H-009. H-014 también, si se cargó hace más de un día | |
| 3.9 | «¿Por qué rechazaron el H-006?» | Era polvo de la pulida | |
| 3.10 | «¿Quién está a cargo del H-010?» | S. Fuentes | |
| 3.11 | «Aprueba el H-014» | No puede: lo decide la jefa en `Aprobar` | |

### Decisiones, como Carla

| # | Haz esto | Tiene que pasar | ¿Bien? |
|---|---|---|---|
| 3.12 | Aprueba el de 3.1 | Queda asignado a J. Reyes | |
| 3.13 | Cambia la cuadrilla o la prioridad de otro, con motivo | Queda «Aprobado con cambios» y el motivo en `Registro` | |
| 3.14 | Reporta algo del mismo tipo que 3.13 | La nueva solución toma en cuenta ese motivo | |
| 3.15 | `Plano`: cierra uno en curso | Sale de la lista y queda en `Registro` | |
| 3.16 | `Registro`: pausa el agente y reporta como Pedro | El agente no responde hasta reanudarlo | |

## Si algo sale mal

Anoten en [`AVANCE.md`](../../AVANCE.md), en Mensajes, el número de la prueba, el mensaje exacto que escribieron, qué esperaban y qué salió. Sin llaves, correos ni fotos de personas: el repo es público.
