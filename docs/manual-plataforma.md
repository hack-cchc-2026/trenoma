# Manual de MODUAR: manejar la plataforma y el agente

Para que cualquiera del equipo pueda armar una obra, reportar, aprobar y dejar trabajar al agente sin ayuda, y después hacer el despliegue definitivo. El guion de la demo está en [demo-final.md](demo-final.md). Todos los datos son ficticios.

## 1. Las piezas en un minuto

| Quién | Dónde trabaja | Qué hace |
|---|---|---|
| **Capataz** (Pedro Soto) | Celular, pantalla **Reportar** | Manda foto y frase. Ve la tarjeta que arma el agente |
| **Jefa de obra** (Carla Muñoz) | Notebook (**Aprobar**, **Plano**, **Registro**, **Ajustes**, **Equipo**) y su WhatsApp | Aprueba, cambia o rechaza. Decide cuánto hace solo el agente |
| **Trabajador** (P. Salas en la demo) | Solo WhatsApp, sin cuenta | Recibe el encargo y responde *1* Voy, *2* No puedo, *3* Listo |
| **Agente de terreno** | Chat de Reportar | Lee la foto y la frase, ubica el recinto, la partida y la cuadrilla, y propone el hallazgo con prioridad |
| **Agente de fondo** | Servidor, cada 1 minuto y cada vez que entra algo | Elige a la persona, le escribe, insiste, reasigna, pide el visto bueno a la jefa y revisa la foto de cierre |

Lo que el agente propone y nadie aprobó se ve con borde punteado y «Propuesta del agente».

## 2. Pantallas

| Pantalla | Para qué |
|---|---|
| **Reportar** | Chat del capataz con el agente. Abajo, el panel **El agente en la obra**: «Cuánto decide solo», **Quién está** (asistencia de hoy), encargos y **Qué ha hecho** |
| **Aprobar** | Bandeja de la jefa: aprobar, cambiar persona o prioridad, rechazar con motivo. Pestañas para cerrar, reportes y archivos |
| **Plano** | Plano 2D y 3D con el semáforo por recinto. **Editar plano** y **Planos CAD** cuelgan de aquí |
| **Proyectos** | Obras de la empresa. Aquí se sube la planilla de recintos, un IFC o un CAD |
| **Registro** | Todo lo que pasó, a nombre de quién y cuándo. No se puede borrar |
| **Indicadores** | Tiempos de cierre, por color, por zona y nivel de servicio |
| **Equipo** | Invitar personas y decidir su rol |
| **Ajustes** | **Modelo de IA**, el WhatsApp de la empresa y **Tu WhatsApp** |
| **DB** | Trabajadores y documentos de la obra |

## 3. Cuánto decide solo el agente

En **Reportar → El agente en la obra → Cuánto decide solo** (solo la jefa lo cambia):

| Opción | Qué hace |
|---|---|
| **Apagado** | No hace nada solo. Todo queda en Aprobar |
| **Pregunta todo** (la de la demo) | Elige a la persona y deja el encargo listo, pero nada parte sin la jefa |
| **Según el color** | Verde y amarillo: asigna y avisa solo, y la jefa puede deshacer. Rojo: pide al tiro proteger la zona y le pregunta a la jefa por la reparación |

Siempre, en cualquier opción:
- un riesgo de caída o eléctrico es rojo, aunque el modelo diga otra cosa;
- el agente no cierra un hallazgo: lo cierra la jefa;
- lo que escribe un trabajador no le da órdenes al agente.

## 4. Lo que se escribe por WhatsApp

| Quién | Escribe | Qué pasa |
|---|---|---|
| Trabajador | `llegué` | Marca su llegada (cuenta como «en la obra») |
| Trabajador | `1` o `voy` | Acepta el encargo |
| Trabajador | `2` o `no puedo` | Lo suelta: el agente se lo pasa a otra persona |
| Trabajador | `3` o `listo`, y después una foto | Lo da por terminado. El agente revisa la foto y le avisa a la jefa |
| Jefa | `OK H-003` | Aprueba (o cierra, si el trabajador ya terminó) |
| Jefa | `NO H-003` | Lo rechaza. Queda en su bandeja y el agente no insiste |

Si un trabajador no responde (5 minutos en rojo, 10 en lo demás), el agente insiste y después se lo pasa a otra persona. Si nadie le responde a la jefa en 15 minutos, le recuerda.

## 5. Ensayo paso a paso (lo pueden hacer solos)

Duración: unos 30 minutos la primera vez. Hagan esto en el sitio real, con una empresa de ensayo nueva.

**Preparar (una vez por ensayo)**
1. **Empresa limpia.** Pídanle a Eliezer (o a su agente) correr `datos/demo/demo-limpia.sql` con un nombre nuevo, por ejemplo «Constructora Ensayo 2». Devuelve dos enlaces de invitación y la línea de `KAPSO_NUMEROS`.
2. **Cuentas.** Abran cada enlace en un navegador distinto (o ventana privada):
   - jefa: Carla Muñoz, en el notebook;
   - capataz: Pedro Soto, en el celular.

   Usen correos de prueba propios, no de otras personas.
3. **Plano.** Como Carla: **Proyectos** → la obra → subir `datos/planilla-los-aromos.csv`. Revisen en **Plano** que se vean los pisos 1 a 3 y el estar del D-201.
4. **Modelo.** Como Carla: **Ajustes → Modelo de IA** → proveedor compatible con OpenAI, servicio Gemini, modelo `gemini-3.5-flash-lite`, la llave (que no sea del plan gratuito, si se puede) → **Probar conexión**.
5. **WhatsApp de la jefa.** Como Carla: **Ajustes → Tu WhatsApp** → su celular → **Guardar número**.
6. **WhatsApp del trabajador.** Si no lo puso el script: como Carla, **DB → Trabajadores** → P. Salas → el celular de quien hace de trabajador (formato `+56 9 1234 5678`). Solo a él: si V. Tapia también tiene celular, el agente puede elegirlo.
7. **Número del agente.** En Coolify, `KAPSO_NUMEROS` con la línea que devolvió el script, y redesplegar el puente. Después, desde el celular de la jefa y del trabajador, escribirle «hola» al número del agente: abre la ventana de 24 horas de WhatsApp.
8. **Autonomía.** Como Carla: **Reportar → Cuánto decide solo → Pregunta todo**. Con «Según el color», el verde de la esquina se asignaría solo y Carla no tendría nada que aprobar.

**Recorrido (lo mismo que la demo)**
1. Pedro, en **Reportar**: foto de la esquina del tabique + «La esquina del tabique en el estar del D-201 está saltada, se ve el yeso y la pintura quedó rayada.» → aparece la tarjeta: Terminación dañada, verde (o amarillo), estar del D-201, terminaciones, P. Salas.
2. En menos de un minuto, a Carla le llega «Propongo a P. Salas… Responde OK H-003». A P. Salas todavía no le llega nada.
3. Carla responde `OK H-003` → a P. Salas le llega el encargo completo.
4. P. Salas: `1`, después `3`, después una foto → a Carla le llega «dice que terminó… Parece resuelto».
5. Carla responde `OK H-003` → cerrado. Revisen en **Registro**: propuso, aprobó, cerró. Revisen en **Plano** que el estar del D-201 ya no tiene el hallazgo abierto.
6. Para ver el rojo: cambien la autonomía a **Según el color** y reporten «Falta la baranda en el pasillo P-201, al lado de la escalera». Para eso J. Reyes necesita celular (DB → Trabajadores). A él le llega primero «cerrar el paso» y a Carla el pedido de visto bueno.
7. Prueben también, como Carla, **Aprobar** en la web: cambiar la persona de un hallazgo y rechazar otro con motivo.

**Midan con reloj:** de la foto a la tarjeta, y de la tarjeta al WhatsApp de la jefa. Anótenlo en `AVANCE.md`.

**Si algo falla:**

| Síntoma | Causa probable |
|---|---|
| «Falta elegir el modelo de IA» | Paso 4 |
| Respuesta lenta o «límite de llamadas» | Llave del plan gratuito (15 por minuto) |
| No llega nada por WhatsApp | Revisar en Kapso (Mensajes) si Meta rechazó el envío. El error 131037 es el nombre visible sin aprobar. Si es la ventana de 24 h, alguien no escribió «hola» |
| El agente no hace nada solo | Autonomía en Apagado, agente en pausa, o la obra sin plano |
| Eligió a otra persona | Revisen en **Quién está** que P. Salas figure en la obra hoy, y en **DB → Trabajadores** que sea el único de terminaciones con celular |

## 6. Probar sin el sitio real

- **Ensayo automático de la demo** (sin Docker, sin llaves, 10 segundos):

  ```sh
  node docs/pruebas/flujo-demo.ts
  ```

  Recorre todo lo de la sección 5 con la base limpia: el reporte, el agente de fondo, la protección, el visto bueno, la foto, el cierre, el registro y que otra empresa no vea nada. Simula solo el modelo de IA y WhatsApp. Imprime los mensajes que mandaría.
- **Todas las pruebas** (unas 500):

  ```sh
  corepack pnpm -r check
  ```

- **La app completa en el PC** necesita Docker:

  ```sh
  sudo systemctl start docker
  ```

  ```sh
  docker compose --env-file .env -f infra/docker-compose.yml up --build
  ```

  Queda en http://localhost:8080. Con el `.env` completo usa el Supabase real, así que se entra con las mismas cuentas. Sin llaves, en modo de ejemplo, se entra eligiendo un rol (ver `infra/README.md`).

## 7. Despliegue definitivo (sábado en la noche o domingo temprano)

1. `main` con todo lo último: `git pull`, `corepack pnpm -r check` sin fallas.
2. Coolify redespliega desde `main`: web, agente, plano, puente de WhatsApp y nginx.
3. Variables en Coolify:
   - `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `DATABASE_URL`;
   - `AGENTE_INTERNO_SECRETO`;
   - `KAPSO_API_KEY`, `KAPSO_WEBHOOK_SECRET` y `KAPSO_NUMEROS` con el número chileno y la empresa de la demo.
4. Comprobar:
   - https://moduar.sktrive.cl/salud responde;
   - el login funciona;
   - **Probar conexión** en Ajustes;
   - un «hola» al número del agente tiene respuesta.
5. Crear la empresa de la demo con `demo-limpia.sql` y repetir la preparación de la sección 5.
6. Diez minutos antes de la demo:
   - celulares cargados y sin notificaciones;
   - Pedro en Reportar, Carla en Plano;
   - el estar del D-201 sin hallazgos abiertos;
   - agente activo.

## 8. Lo que no hace (para no prometerlo)

- No escucha audios ni lee videos: pide la frase escrita.
- No reorganiza la planificación, las dependencias entre actividades ni los materiales. Asigna a la persona indicada para cada hallazgo.
- No cierra hallazgos ni aprueba rojos por su cuenta.
