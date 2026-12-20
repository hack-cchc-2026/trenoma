# Demo final · 5 minutos

Unos 5 minutos de presentación y 3 de preguntas. Pocas láminas y el resto, demo en vivo. Este documento reemplaza el orden de [guion-demo.md](guion-demo.md), que sigue sirviendo para el detalle de cada pantalla, el plan B y las preguntas.

Todo lo que se muestra es ficticio: empresa, obra, personas, RUT y celulares.

## La idea en una frase

> **Lo que el capataz ve, la jefa de obra lo resuelve hoy.**

Para cerrar: **Menos tiempo coordinando, más tiempo construyendo.** Subtítulo de la portada, si hay: *La obra cambia. La coordinación también.*

Lo que tiene que quedar: el agente **trabaja solo y en ciclos** (mira la obra, decide, avisa, insiste y reasigna), pero **la jefa de obra tiene el control**: fija cuánto decide solo, aprueba lo rojo y todo queda registrado.

## Palabras clave

Para las láminas y para decirlas en voz alta. Cada una se puede ver en pantalla o encontrar en el repo.

| Palabra | Dónde se ve |
|---|---|
| **De una foto a un trabajo asignado** | Reportar → tarjeta → WhatsApp del trabajador |
| **Agente autónomo e iterativo** | Despierta solo cada minuto y con cada novedad: `services/agente/src/vivo/motor.ts` |
| **Elige a la persona del día** | Solo entre quienes marcaron llegada, de la especialidad, con menos carga. Explica por qué |
| **La jefa decide cuánto decide el agente** | «Solo propone», «Pregunta todo» o «Según el color» en Reportar |
| **Nunca aprueba un rojo** | Lo impide el código y lo impide la base de datos |
| **Registro que no se borra** | Pantalla Registro |
| **Cada empresa ve solo lo suyo** | RLS por empresa, probado en la base real |
| **Parte con una planilla, sin BIM** | Proyectos: planilla de recintos, IFC o CAD |
| **Sin otra aplicación para el trabajador** | El encargo le llega por WhatsApp y responde 1, 2 o 3. Decirlo solo si WhatsApp se probó ese día |

## Láminas

Solo dos: la **portada** y **el problema**. Después se entra a la demo y se transmite en vivo hasta el cierre. Las láminas están en el artefacto «MODUAR · láminas de la demo». Las otras tres (qué hace, por dentro, siguiente paso) quedan de respaldo por si el jurado pide algo, sin mostrarlas.

### 1 · Portada (10 s)

- MODUAR y la frase: **Lo que el capataz ve, la jefa de obra lo resuelve hoy.**

### 2 · El problema (30 s)

- Cifra grande: **15,9 %** de desviación de plazo promedio en edificios chilenos.
- Debajo: *Y solo 1 de cada 3 empresas tiene datos de obra de calidad.*
- Las barras: **0,26 m²** construidos por persona al día en Chile (2025), contra **0,36 m²** de la referencia internacional (estudio Matrix). Para llegar, cada persona tendría que avanzar cerca de un 40 % más al día.
- Fuente al pie: *Índice de Productividad Laboral de la Construcción 2025 (CChC, CDT y Construye2025), 74 edificios de 25 empresas; referencia: muestra internacional del estudio Matrix (CChC, 2020).*
- Se dice, no se lee: *El capataz ve el problema y avisa como puede: WhatsApp, de palabra, papel. A la jefa le llega tarde, sin ubicación y sin prioridad. El problema no es solo el imprevisto: es el tiempo que pasa entre que alguien lo ve y alguien lo está arreglando.*

No decir que MODUAR baja el 15,9 % ni que sube los 0,26 m²: no lo medimos. Sí se puede decir que ataca una de sus causas, los avisos que llegan tarde y desordenados. Los 0,26 m² son m² de edificio terminado por cada persona-día de toda la obra, no lo que hace un maestro en su tarea. Confirmar el 0,36 en el estudio Matrix antes de la demo: se vio en un resumen, no en el documento completo.

→ **Demo en vivo** (unos 4 min).

### Lo que se dice sin lámina (durante la demo)

- **El agente por dentro**, mientras se espera el WhatsApp: despierta solo, mira la obra, decide, avisa, espera, insiste o reasigna. Tres límites que fija el código y no el modelo: los riesgos de caída y eléctricos son siempre rojos; nunca aprueba un rojo ni cierra un trabajo; la empresa sale de la sesión, no del mensaje.
- **Siguiente paso**, sobre Indicadores: un piloto de 4 semanas en una obra real, midiendo el tiempo del aviso a la propuesta, de la propuesta a la aprobación, cuántas propuestas acepta la jefa sin cambios y cuántos encargos confirma el trabajador.

## Guion

| Tiempo | Pantalla | Quién | Qué pasa |
|---|---|---|---|
| 0:00 a 0:40 | Láminas 1 y 2 | Narra | La frase y el problema |
| 0:40 a 1:00 | Celular, Reportar (transmitido) | Capataz | Saca en vivo la foto de la esquina del tabique (la de la sala, con el canto saltado y las rayas) y escribe «La esquina del tabique en el estar del D-201 está saltada, se ve el yeso y la pintura quedó rayada.» |
| 1:00 a 1:35 | Celular | Narra | Se ven las herramientas del agente y la tarjeta: **Terminación dañada**, verde (leve) o amarillo, estar del D-201, Pintura interior, **P. Salas**. «Eligió a P. Salas porque está en la obra, es de terminaciones y no tiene nada pendiente.» |
| 1:35 a 2:00 | Notebook, Plano | Jefa | El hallazgo en su recinto, 2D y 3D, y la lista del día |
| 2:00 a 2:40 | Celular de la jefa (WhatsApp) | Jefa | Llega el mensaje del agente: «Propongo a P. Salas. Está en la obra y no tiene nada pendiente. Responde OK H-003». La jefa responde **OK H-003**. Mientras llega, Narra cuenta el agente por dentro |
| 2:40 a 3:10 | Celular de P. Salas (WhatsApp) | Trabajador | Le llega el encargo con qué hacer: sacar lo suelto, poner esquinero y pasta, lijar y pintar. Responde **1** (voy). En el notebook, el panel junto al chat se actualiza solo |
| 3:10 a 3:40 | Notebook | Narra | «No le avisamos a nadie: el agente despierta solo, revisa la obra y avisa. Si P. Salas no responde en 5 minutos, le insiste; si sigue sin responder, busca a otra persona y le avisa a la jefa. Y si fuera rojo, como una baranda que falta, primero pide proteger la zona.» |
| 3:40 a 4:10 | Notebook, Registro | Narra | Todo queda escrito: quién, qué, cuándo y por qué. Botón de pausa |
| 4:10 a 4:40 | Notebook, Indicadores | Narra | El siguiente paso: piloto de 4 semanas y qué se mide |
| 4:40 a 5:00 | Plano | Narra | Cierre: «Lo que el capataz ve, la jefa de obra lo resuelve hoy. Menos tiempo coordinando, más tiempo construyendo.» |

**La foto es real y la ve el modelo.** Es la esquina de un tabique pintado con el canto saltado (se ve el yeso) y rayas negras de roce. No hay hormigón ni fierro: la frase no tiene que decir eso, porque el jurado ve la foto. Sáquenla igual que la de prueba: cerca, vertical y con luz.

Lo que puede variar y no importa: el modelo puede elegir verde o amarillo, o «Mancha en muro» por las rayas en vez de «Terminación dañada». Las dos son de terminaciones, así que la persona sigue siendo P. Salas. Narra lee lo que salió en la tarjeta, sin defender un resultado preparado. Si saliera rojo, sería un error del modelo: la jefa lo cambia en Aprobar y eso también se puede mostrar.

Si WhatsApp no está disponible, de 2:00 a 3:10 se muestra lo mismo en el notebook: en `Aprobar` la jefa aprueba H-003, y en el panel junto al chat de `Reportar` se ven el encargo de P. Salas y el estado de cada mensaje. Narra dice «esto mismo le llega por WhatsApp» solo si está probado ese día.

## Roles (sugerencia)

| Rol | Quién | Por qué | Equipo |
|---|---|---|---|
| **Narra** | Eliezer | Lleva el tiempo y responde las preguntas de seguridad y separación entre empresas | Clicker o teclado de las láminas |
| **Jefa de obra** | Miguel | Conoce el agente, la autonomía y Aprobar; responde las preguntas del agente | Notebook proyectado y su celular con WhatsApp |
| **Capataz y trabajador** | Basti | Hace el reporte y muestra el plano en 3D; responde las preguntas del plano | Celular proyectado (espejo) y un segundo celular como P. Salas |

Cada uno ensaya su parte y la de otro, por si alguien falta.

## Preparar la demo

La base de la demo se crea **la misma mañana** con [`datos/demo/demo-limpia.sql`](../datos/demo/demo-limpia.sql). Para ensayar esta noche, se corre otra vez con otro nombre: cada vez crea una empresa nueva y limpia.

1. **Crear la empresa.** En Supabase → SQL Editor, pegar `datos/demo/demo-limpia.sql`. En la última línea poner el nombre (por ejemplo `'Constructora Los Andes'`) el celular de quien hará de trabajador (`'+56 9 1234 5678'`) y `'P. Salas'`. Correr y copiar el resultado. El celular queda solo en P. Salas: así el agente lo elige a él entre los de terminaciones.
2. **Cuentas.** Abrir `https://moduar.sktrive.cl` + el enlace de la jefa (Carla Muñoz) en el notebook y crear la cuenta. Lo mismo con el del capataz (Pedro Soto) en el celular.
3. **Plano.** Con la sesión de Carla, en **Proyectos**, abrir Edificio Los Aromos y subir [`datos/planilla-los-aromos.csv`](../datos/planilla-los-aromos.csv). Revisar en Plano que se vean los 2 pisos.
4. **Modelo de IA.** Con la sesión de Carla, en **Ajustes → Modelo de IA**: proveedor compatible con OpenAI o Gateway, modelo `gemini-3.5-flash-lite`, la llave, **Probar conexión** y **Guardar**. El modelo es de cada empresa: hay que hacerlo en cada empresa nueva.
5. **WhatsApp de la jefa.** En **Ajustes → WhatsApp**, Carla registra su celular.
6. **Número de Kapso.** En Coolify, `KAPSO_NUMEROS` con la línea que dio el paso 1 y redesplegar el puente. Quien hará de P. Salas y Carla le escriben «hola» al número para abrir la ventana de 24 horas.
7. **Autonomía.** En **Reportar**, «Cuánto decide solo» en **Pregunta todo**. Así el agente elige a P. Salas y le pide el visto bueno a la jefa por WhatsApp aunque el hallazgo sea verde. Con «Según el color», un verde o amarillo se asigna solo y la jefa no recibe nada que aprobar: se perdería ese momento de la demo.
8. **Medir.** Un reporte de prueba en otro recinto libre (el baño del D-204, nunca el estar del D-201), con reloj: de Enviar a la tarjeta, y de la tarjeta al WhatsApp de la jefa. Anotar los tiempos.

**Diez minutos antes:** celulares cargados y sin notificaciones, sesiones abiertas (Pedro en Reportar, Carla en Plano), el estar del D-201 sin hallazgos abiertos, la esquina del tabique a mano para la foto, agente activo y Probar conexión una vez.

## Preguntas probables

Las de siempre están en [guion-demo.md](guion-demo.md#preguntas-probables-del-jurado). Estas salen de los riesgos del producto, y cada respuesta se puede mostrar:

**¿Y si recomienda algo equivocado?** Propone, no impone. Lo rojo siempre lo aprueba la jefa; lo demás, solo si ella activa «Según el color», y lo puede deshacer. Su decisión y su motivo quedan en el registro.

**¿Puede dar una instrucción insegura?** Los riesgos de caída y eléctricos son siempre rojos: el código sube la prioridad del modelo, nunca la baja. En rojo, lo único que pide solo es proteger la zona; la reparación espera a la jefa. No reemplaza protocolos ni al profesional competente.

**¿Qué pasa si falta información?** Pregunta antes de proponer: si no sabe dónde es, pide el lugar; si no hay nadie disponible de esa especialidad, se lo dice a la jefa en vez de inventar a alguien.

**¿Qué pasa con los datos de los trabajadores?** Cada empresa ve solo lo suyo: la empresa sale de la sesión y la base filtra por empresa (probado en la base real). Las fotos quedan en un bucket privado. En el hackathon todo es ficticio.

**¿Y si se cae WhatsApp?** Todo funciona igual en la web: el reporte, la aprobación y el panel de encargos con el estado de cada mensaje. Si un aviso no llega, el agente se lo dice a la jefa para que avise en persona.

**¿Cuánto cuesta o cuánto ahorra?** No lo hemos medido y no queremos inventar una cifra. Lo pensamos como suscripción por obra, y el piloto es para medir el ahorro de verdad.

## Video de respaldo

La idea es no usarlo, pero grabarlo da tranquilidad y sirve si el jurado revisa el repo después.

- **Qué grabar:** el mismo recorrido de la demo, de corrido, en una empresa de ensayo: reporte, tarjeta, plano, WhatsApp de la jefa y del trabajador, registro. Entre 60 y 90 segundos.
- **Cómo:** pantalla del notebook con OBS (o `wf-recorder` en Linux) y el celular en espejo con `scrcpy`, los dos en la misma escena. Sin voz; textos cortos sobreimpresos («El agente eligió a P. Salas: está en la obra»).
- **Cuándo:** esta noche, después del segundo ensayo, cuando todo haya salido bien una vez.
- **Dónde:** guardado en el notebook y en un pendrive, no solo en la nube. Opcional: subirlo sin listar y enlazarlo desde el README.

## Qué no decir

- Que MODUAR baja la desviación de plazo o cuánto ahorra: no está medido.
- Que escucha audios o lee videos, o que reorganiza la planificación, las dependencias entre actividades o los materiales: no lo hace. Asigna a la persona indicada para cada hallazgo.
- Precios, retorno o proyección de clientes: el jurado pidió demo, no modelo de negocio.
- Que funciona en una obra real o con datos reales: todo es ficticio.
- Que el agente aprueba o cierra trabajos: nunca lo hace.
- Que WhatsApp funciona, si ese día no se probó con el número de la demo.
