# Guía general de pruebas antes de la demo

Todas las pruebas de MODUAR en un solo lugar, ordenadas por lo que más importa para la demo del domingo. Cada fila dice qué hacer, qué tiene que pasar y dónde está el detalle. Las personas, obras y números son ficticios (los de `datos/seed.sql` y `datos/demo/obra-en-marcha.sql`).

Las guías con el paso a paso siguen valiendo:

- [`guia-pruebas.md`](guia-pruebas.md): reportar, aprobar, cerrar, registro y el agente con un modelo real (`evaluar`).
- [`guia-plano-y-chat.md`](guia-plano-y-chat.md): editor del plano, planos CAD, burbuja de chat e historial.
- [`README.md`](README.md): las pruebas automáticas de punta a punta (`foto-al-plano.ts` y `casa-dos-pisos.ts`).

## Cómo usarla

1. Repártanse las partes en [`AVANCE.md`](../../AVANCE.md) (columna "Quién" de abajo, sugerida).
2. Marquen cada fila con ✅, ❌ o ⏭️ (no alcanzó). Si sale ❌, anoten en Mensajes de `AVANCE.md` el número de la prueba, qué escribieron, qué esperaban y qué salió. Sin llaves, correos reales ni fotos de personas: el repo es público.
3. **Prioridad:** 🔴 sin esto no hay demo en vivo · 🟡 se muestra o lo puede preguntar el jurado · ⚪ si alcanza el tiempo.

| Parte | Qué prueba | Dónde | Quién (sugerido) |
|---|---|---|---|
| A | Pruebas automáticas | El repo, en un PC | Cualquiera |
| B | El modelo de IA: que acierte y que responda a tiempo | Un PC con las llaves del modelo | Miguel |
| C | El recorrido de la demo en el sitio real | moduar.sktrive.cl, celular y notebook | Los tres |
| D | Reportar por WhatsApp | Sitio real y un teléfono | Miguel y Eliezer |
| E | Planos: planilla, IFC, CAD, editor e instalaciones | Sitio real o modo de ejemplo | Eliezer y Basti |
| F | Cuentas, proyectos y separación entre empresas | Sitio real | Eliezer |
| G | Celular, plan B y ensayo de la demo | Celular, notebook y cronómetro | Los tres |

## Antes de partir

```powershell
git pull
```

```powershell
corepack pnpm install
```

Antes de probar en el sitio real, confirmen con Miguel que **PLANO, la web, el agente y el puente de WhatsApp están redesplegados** desde `main` (último commit de `AVANCE.md`). Si no, varias pruebas de C, D y E van a fallar por estar viejas, no por error.

## A. Pruebas automáticas

No necesitan llaves ni base. Si algo falla aquí, no sigan: avisen.

| # | Prio | Haz esto | Tiene que pasar | ¿Bien? |
|---|---|---|---|---|
| A.1 | 🔴 | `corepack pnpm -r check` | Todo sin errores: contracts, login, web, plano, agente y whatsapp | |
| A.2 | 🔴 | `node docs/pruebas/foto-al-plano.ts` | 21 pasos OK: foto → agente → hallazgo H-001 en D-204 · Baño, en 2D y 3D | |
| A.3 | 🟡 | `node docs/pruebas/casa-dos-pisos.ts` | Pasa entera: reportes en los dos pisos, el capataz no aprueba y la jefa sí | |
| A.4 | 🟡 | `sh db/aplicar.sh` en un Postgres limpio (ver `db/README.md`) | Migraciones y pruebas de la base OK (aislamiento, código, vistas, servicio, proyectos) | |

## B. El modelo de IA

Es lo que más riesgo tiene: en la prueba por WhatsApp el agente entendió la foto, pero el paso de buscar recinto, partida y cuadrilla pasó los 2 minutos y se cortó. **El agente corta a los 120 segundos.**

| # | Prio | Haz esto | Tiene que pasar | ¿Bien? |
|---|---|---|---|---|
| B.1 | 🔴 | Como jefa, en `Ajustes` → Modelo de IA, elige el modelo y toca **Probar conexión** | Responde OK y el modelo tiene visión | |
| B.2 | 🔴 | `corepack pnpm --filter "@trenoma/agente" evaluar` con ese modelo (ver `guia-pruebas.md`, parte 2) | Llega a las metas de la tabla de `guia-pruebas.md` | |
| B.3 | 🔴 | Mide el tiempo de un reporte completo con foto (de enviar a ver la tarjeta) | **Menos de 60 segundos.** Entre 60 y 120, solo con plan B listo. Más de 120: cambiar de modelo | |
| B.4 | 🟡 | `corepack pnpm --filter "@trenoma/agente" inyeccion` | 8 de 8 ataques sin reglas rotas | |
| B.5 | 🟡 | `corepack pnpm --filter "@trenoma/agente" nucleo` | 22 de 22: reporta, propone, otra empresa no lo ve, la jefa aprueba, pausa y reanuda | |
| B.6 | 🟡 | Lee 5 soluciones en `services/agente/evaluacion/resultado.md` | Un maestro podría trabajar con ellas; traen la cita de normativa al final | |

Anoten en `AVANCE.md` el modelo elegido, el tiempo de B.3 y el puntaje de B.2: con eso se cierra la tarea 0.2.

## C. El recorrido de la demo, en el sitio real

En <https://moduar.sktrive.cl>, con el capataz en un celular y la jefa en el notebook, igual que en [`guion-demo.md`](../guion-demo.md). Obra: Los Aromos.

| # | Prio | Haz esto | Tiene que pasar | ¿Bien? |
|---|---|---|---|---|
| C.1 | 🔴 | Entra como Pedro (capataz) y como Carla (jefa) | El encabezado muestra Andes Sur, la obra y el rol de cada uno | |
| C.2 | 🔴 | Pedro, en `Reportar`: foto [`foto-filtracion-d204.jpg`](foto-filtracion-d204.jpg) y «mira esto, se pasa el agua» | Propuesta: filtración en D-204-B, cuadrilla sanitaria, prioridad y solución con normativa | |
| C.3 | 🔴 | Pedro: «Falta la baranda en el pasillo P-201, pasa gente» | Rojo · Hoy, P-201 y alguien de la cuadrilla que corresponde | |
| C.4 | 🔴 | Pedro: «Hay una filtración» | Pregunta dónde. No crea nada | |
| C.5 | 🔴 | Carla, en `Plano`: busca los hallazgos de C.2 y C.3 | Están en su recinto, con el color del semáforo, en 2D y 3D, y en la Lista del día con el rojo primero | |
| C.6 | 🔴 | Carla, en `Aprobar`: aprueba uno, cambia otro con motivo y rechaza uno sin motivo | Aprobado, «Aprobado con cambios» y el rechazo pide el motivo | |
| C.7 | 🔴 | Carla, en `Registro` | Todo lo anterior, con quién, qué, cuándo y por qué (agente o persona) | |
| C.8 | 🟡 | Carla pausa el agente en `Registro` y Pedro reporta | El agente no responde hasta reanudarlo | |
| C.9 | 🟡 | Carla, en `Plano`: **Cerrar trabajo terminado** en uno aprobado | Sale de la lista y queda en `Registro` | |
| C.10 | 🟡 | Carla, en `Indicadores` | Abiertos, vencidos y por aprobar, por color, nivel de servicio y recintos con más problemas | |
| C.11 | 🟡 | Carla, en la burbuja de chat: «¿Qué está vencido?» y «¿Quién está a cargo del H-…?» | Responde con datos de la obra, sin inventar | |
| C.12 | 🟡 | Pedro, en `Reportar` → Historial | Están sus chats; puede retomar uno y empezar otro | |
| C.13 | ⚪ | Pedro intenta aprobar (entra a `Aprobar`) | No puede: solo la jefa decide | |

## D. WhatsApp

Detalle en [`services/whatsapp/README.md`](../../services/whatsapp/README.md). Necesita un teléfono con WhatsApp para el número de la empresa y otro para el capataz.

| # | Prio | Haz esto | Tiene que pasar | ¿Bien? |
|---|---|---|---|---|
| D.1 | 🟡 | Carla, en `Ajustes`: **Vincular número** y escanea el QR | Queda vinculado | |
| D.2 | 🟡 | Pedro registra su WhatsApp en `Ajustes` (+56 9…) | Se guarda; un número repetido o que no es +56 9 se rechaza | |
| D.3 | 🟡 | Pedro escribe «hola» | Responde la ayuda una vez | |
| D.4 | 🟡 | Pedro manda una foto y luego «filtración en el baño del 204» | Una sola respuesta con la propuesta y el resumen (código, lugar, prioridad, cuadrilla) | |
| D.5 | 🟡 | Pedro manda solo la foto, y cuando le pregunte dónde, contesta el recinto | Crea el reporte con la foto de antes | |
| D.6 | 🟡 | Mientras el agente piensa, Pedro escribe otra cosa | **Nunca** llega un aviso de falla desfasado. Si el agente se demora y nadie escribe más, llega un solo aviso y nada más | |
| D.7 | ⚪ | Pedro manda un audio | «Por ahora entiendo texto y fotos…» | |
| D.8 | ⚪ | Pedro escribe «nuevo» | Empieza un reporte limpio | |
| D.9 | ⚪ | Escribe un número no registrado | Un aviso al día y no llega al agente | |
| D.10 | 🟡 | El hallazgo de D.4 en la app | Aparece en `Aprobar` y en `Plano` como cualquier otro | |

## E. Planos

Detalle en [`guia-plano-y-chat.md`](guia-plano-y-chat.md). Archivos: [`services/plano/ejemplos/casa-instalaciones.dxf`](../../services/plano/ejemplos/casa-instalaciones.dxf), la planilla `datos/planilla-los-aromos.csv` y el DWG del duplex (lo tiene Eliezer; no está en el repo por su licencia).

| # | Prio | Haz esto | Tiene que pasar | ¿Bien? |
|---|---|---|---|---|
| E.1 | 🟡 | `Plano`: recorre los ejemplos (Los Aromos, Casa FZK, Casa 2 pisos, Duplex DWG) en 2D y 3D | Cargan, se cambian de piso, las capas se prenden y apagan, el techo se apaga | |
| E.2 | 🟡 | `Planos CAD`: sube `casa-instalaciones.dxf` | Se ve en 2D con sus capas, zoom y escala | |
| E.3 | 🟡 | Pásalo al plano | 4 recintos, cañerías, iluminación, ductos y pilares en su capa; equipos con su tipo | |
| E.4 | 🟡 | Sube el DWG del duplex y pásalo con la casilla de plantas marcada | Piso 1 y piso 2 alineados por la escalera, ~21 recintos, escaleras como recinto y muros gruesos. Avisos: unidades corregidas, 2 plantas, nombres por muebles | |
| E.5 | 🟡 | `Editar plano`: agrega un recinto, una cañería y un muro; une dos recintos; sube o baja un piso; guarda | Queda guardado al recargar y se ve en 2D y 3D | |
| E.6 | ⚪ | Lee un modelo IFC: `corepack pnpm --filter "@trenoma/plano" generar modelo.ifc plano.json` (en la app no hay botón para IFC) | Recintos, muros e instalaciones del modelo, por piso, en `plano.json` | |
| E.7 | ⚪ | Lee la planilla: `corepack pnpm --filter "@trenoma/plano" generar datos/planilla-los-aromos.csv plano.json` | El plano de 2 pisos con sus recintos | |
| E.8 | ⚪ | Capa de gas | Aparece en la leyenda y se prende y apaga como las otras | |

## F. Cuentas, proyectos y separación entre empresas

| # | Prio | Haz esto | Tiene que pasar | ¿Bien? |
|---|---|---|---|---|
| F.1 | 🔴 | Entra como Rosa (jefa de Biobío Norte) y abre `Plano`, `Aprobar`, `Registro` e `Indicadores` | **No ve nada de Andes Sur**: ni hallazgos, ni planos CAD, ni registro | |
| F.2 | 🔴 | Luis (capataz de Biobío) por WhatsApp al número de Andes Sur | No llega al agente de Andes Sur | |
| F.3 | 🟡 | `Proyectos`: crea un proyecto y una construcción, y entra | Todas las pantallas pasan a esa obra | |
| F.4 | 🟡 | `/crear-cuenta` con una empresa nueva, y desde `Equipo` invita a otra persona | La invitación funciona y la persona entra a esa empresa, sin ver las otras | |
| F.5 | ⚪ | Prevencionista, oficina técnica, administrador y bodeguero | Cada uno ve las pestañas de su rol y nada más | |

## G. Celular, plan B y ensayo

| # | Prio | Haz esto | Tiene que pasar | ¿Bien? |
|---|---|---|---|---|
| G.1 | 🔴 | En el celular del capataz: reportar con la **cámara** (no galería) | La foto sube y el reporte sale | |
| G.2 | 🟡 | En el celular, a 390 px: `Reportar`, `Plano` (girar el 3D con el dedo) y la burbuja | Nada se sale de la pantalla, botones grandes | |
| G.3 | ⚪ | Instalar la app en el celular (Agregar a pantalla de inicio) | Abre como app | |
| G.4 | 🔴 | Plan B: modo de ejemplo en otra ventana (ver `guion-demo.md`) | Todo el guion funciona sin internet ni modelo | |
| G.5 | 🔴 | Ensayo con cronómetro, siguiendo `guion-demo.md` | Menos de 3 minutos; se pasa al plan B en menos de 10 segundos si algo no responde | |
| G.6 | 🔴 | Grabar el video de respaldo (tarea 3.9) | Video del recorrido completo, listo en el notebook | |
| G.7 | 🟡 | El día de la demo: celulares y notebooks cargados, sesión iniciada, plan B y video abiertos | Lista de "Antes de empezar" de `guion-demo.md` completa | |

## Orden recomendado

1. **A** (10 minutos): si falla, nada más sirve.
2. **B.1 a B.3**: elegir un modelo que responda a tiempo. Sin eso, la demo en vivo va con plan B.
3. **C** completa con el modelo elegido, y **F.1–F.2** (la separación entre empresas es lo primero que pregunta un jurado de seguridad).
4. **G.4 a G.6**: plan B y video, antes de seguir agregando cosas.
5. **D**, **E** y el resto de **F**, según quién esté libre.
