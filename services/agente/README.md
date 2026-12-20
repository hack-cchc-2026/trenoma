# AGENTE · @trenoma/agente

Recibe fotos y frases de terreno y las convierte en hallazgos propuestos. Está hecho sobre el tool calling del AI SDK de Vercel, el mismo del chat.

## Correrlo

```sh
pnpm --filter @trenoma/agente check   # tipos y pruebas, sin llaves ni base
pnpm --filter @trenoma/agente dev     # http://localhost:4002
```

`dev` lee el `.env` de la raíz:

| Variable | Qué es |
|---|---|
| `SUPABASE_URL` | Para verificar el token |
| `DATABASE_URL` | Conexión directa a Postgres. En Supabase está en Connect. Es secreta |
| `PORT` | Opcional. En local es 4002; docker compose usa 4001 |

El modelo de IA no va en el `.env`: cada empresa elige el suyo en Ajustes.

## Modelo de IA

El agente habla con dos tipos de proveedor, los dos por internet. El modelo tiene que ver imágenes y usar herramientas (tool calling).

| Proveedor | Para qué | Qué se escribe en Ajustes |
|---|---|---|
| `openai` | Cualquier servicio con la API de chat de OpenAI (`/v1/chat/completions`): OpenAI, Gemini, Groq, OpenRouter, DeepSeek, Xiaomi MiMo… | URL base (casi siempre termina en `/v1`), modelo y llave |
| `gateway` | Vercel AI Gateway | Modelo como `proveedor/modelo`, y llave |

**Se elige en Ajustes.** La jefa de obra pone proveedor, URL, modelo y llave para su empresa en `/ajustes`, y prueba la conexión antes de guardar. Mientras no haya uno, el agente parte igual y el chat responde `estado_invalido` con "Falta elegir el modelo de IA". Rutas, según `API` de `@trenoma/contracts` y solo para `jefa_obra`:

| Ruta | Qué hace |
|---|---|
| `GET /api/agente/modelo` | El modelo de la empresa del token (`ConfigIA`). Dice `tiene_llave`, nunca la llave |
| `PUT /api/agente/modelo` | Guarda `EntradaConfigIA`. Sin `llave`, mantiene la guardada solo si no cambian el proveedor ni la URL |
| `DELETE /api/agente/modelo` | Borra la elección de la empresa |
| `POST /api/agente/modelo/prueba` | Prueba sin guardar: lista los modelos (`/models`), pide un texto y una llamada a herramienta. Responde `PruebaIA` |

- **Dónde queda:** en un JSON del servidor, por empresa: `IA_CONFIG_ARCHIVO`, o `services/agente/.config/ia.json` (ignorado por git, permisos `600`). No va a la base ni al navegador. En docker compose queda en el volumen `agente-datos`.
- **La llave no cambia de dirección:** una llave guardada solo se manda a la URL con que se guardó, y a ninguna otra. Si cambias la URL, hay que escribirla de nuevo.
- **Xiaomi MiMo:** URL `https://api.xiaomimimo.com/v1` y modelo `mimo-v2.6-flash` o `mimo-v2.6-pro`; los dos ven fotos y usan herramientas. El agente le apaga el razonamiento: si no, rechaza con 400 los chats que ya usaron herramientas.
- **Cada empresa usa la suya:** el chat elige el modelo con la `empresa_id` del token.
- **Solo para las evaluaciones:** los comandos `evaluar`, `inyeccion` y `nucleo` no tienen empresa, así que leen el modelo de variables de la terminal: `IA_URL`, `IA_MODELO` e `IA_API_KEY`, o `MODELO_IA` y `AI_GATEWAY_API_KEY`. No las pongas en el servidor: las usaría toda empresa que no haya elegido modelo.
- La URL la escribe la jefa de obra y el agente la llama desde el servidor. En un servidor público, donde cualquiera se registra, pon `IA_SITIOS_PERMITIDOS` con los dominios aceptados, separados por comas: solo se llama por https a esos, nunca a la red interna. Sin la variable se acepta cualquier URL.

## API

`POST /api/chat`, según `API.chat` de `@trenoma/contracts`. Responde el stream de `useChat`:

```ts
useChat({
  transport: new DefaultChatTransport({
    api: "/api/chat",
    headers: { Authorization: `Bearer ${token}` },
    body: { obra_id },
  }),
});
```

La foto va en el mensaje como `data:` en JPG, PNG o WebP, hasta 7 MB. No se aceptan enlaces. Si la app ya la subió a Storage, manda su ruta en `metadata.foto_id` del mismo mensaje.

Si la app muestra el plano, manda `mapa: true` en el cuerpo, y en `metadata.zona` del mensaje el recinto que marcó la persona (`ZonaMarcada`, 3.31). Con `mapa` existe la herramienta `pedir_zona`: si falta el lugar, el agente no guarda el hallazgo hasta mostrarle el plano a la persona. Si ella marca un recinto y el modelo lo olvida, el código lo pone. Si responde que no sabe, se guarda sin ubicar. WhatsApp no manda `mapa` y sigue igual.

Cada hallazgo guardado llega como una parte `data-hallazgo`, con el `Hallazgo` del contrato y su código (`H-001`). `foto_url` va en `null`: en la base queda la ruta de Storage, que no sirve como enlace, y la foto ya se ve en el chat.

Si una herramienta falla, su parte queda en `output-error`, con el motivo. En ese caso no hay `data-hallazgo`.

### Hallazgos, decisiones y pausa

Siguen `API` de `@trenoma/contracts`, con `Authorization: Bearer <token>`:

| Ruta | Qué hace |
|---|---|
| `GET /api/hallazgos?obra_id=` | Hallazgos en el orden del día. `foto_url` es la ruta en Storage: hay que firmarla |
| `POST /api/hallazgos/:id/decision` | Aprobar, cambiar, rechazar o cerrar. Solo la jefa de obra |
| `GET /api/registro?obra_id=` | Quién hizo qué, lo más nuevo primero |
| `GET /api/archivos?obra_id=` | 3.30 · Archivos de la obra y de la empresa que la persona puede abrir, con su carpeta. Filtros opcionales: `texto`, `carpeta` (trabajadores, documentos, planos, fotos) y `trabajador_id`. Los planos CAD los pide a PLANO (`PLANO_URL`) con la misma sesión; si no responde, lo dice en `aviso` |
| `GET /api/documentos/:id?obra_id=` | 3.30 · Documento del agente: `hallazgo-<id>` o `dia-2026-12-19`. Se arma con la base, sin llamar al modelo |
| `GET` y `PUT /api/agente` | Ver, pausar o reanudar el agente. Solo la jefa de obra lo cambia |

Se puede aprobar, cambiar o rechazar solo un hallazgo propuesto, y cerrar solo uno aprobado o modificado. Si no, responde `estado_invalido`. La jefa puede asignar una cuadrilla de otra especialidad; el agente no. El registro queda a nombre de la persona.

## Agente vivo (3.28)

Además de responder, el agente trabaja solo (`src/vivo/`). Se despierta con cada hallazgo, decisión, respuesta o llegada, y una vez por minuto revisa lo que está esperando. El ciclo lo lleva el código; el modelo solo entiende respuestas que no calzan con lo esperado y mira la foto final.

1. **Elige** a una persona de la especialidad, disponible y en la obra, con puntos por experiencia y carga (`elegir.ts`). Guarda las razones y a quién más miró.
2. **Pide permiso o parte**, según lo que fijó la jefa: `apagado`, `aprobacion` o `por_color`. En rojo manda a proteger la zona y espera la aprobación para reparar.
3. **Encarga** por WhatsApp y ordena la fila de cada persona por prioridad y plazo (`fila.ts`). Si entra algo más urgente, avisa el orden nuevo.
4. **Sigue:** insiste si no responde, busca a otra persona si no puede, y pasa el trabajo terminado a la jefa.
5. **Si el mensaje no llega,** le avisa una vez a la jefa para que hable con la persona. Si WhatsApp funciona y hay alguien más en la obra a quien sí le llegan los mensajes, busca a otra persona. Lo que venció porque WhatsApp estuvo caído más de 3 horas lo pide de nuevo.

Con el agente en pausa no hace nada de esto. Trabaja con su propia identidad (`comoAgente`), de una sola empresa, y la base revisa cada cosa que escribe.

| Ruta | Qué hace |
|---|---|
| `GET /api/agente/vivo?obra_id=` | Todo lo del panel de Reportar |
| `PUT /api/agente/autonomia` | Cuánto decide solo. Solo la jefa de obra |
| `POST /api/agente/asistencia` | Marcar llegada o salida |
| `POST /api/agente/encargos/:id` | Aprobar, deshacer, cerrar, devolver o anotar la respuesta. Solo la jefa de obra |
| `GET /api/agente/encargos/:id/foto` | Foto final |
| `POST /api/agente/respuesta` | El sí o no de la jefa por WhatsApp, con su sesión |
| `POST /interno/*` | Solo el puente de WhatsApp, con `AGENTE_INTERNO_SECRETO`. No es pública |

Necesita la migración `0010`, y `WHATSAPP_URL` y `AGENTE_INTERNO_SECRETO` para poder escribir. Las pruebas están en `test/vivo.test.ts` y, junto con el puente, en `services/whatsapp/test/interno.test.ts`.

## Credencial del trabajador (3.29)

La app de teléfono (repo `moduar-app`) muestra un QR que cambia cada 30 segundos, y en la entrada alguien con cuenta lo escanea. El formato y los pasos están en `packages/contracts/src/credencial.ts`; el código, en `src/credencial.ts`.

| Ruta | Quién | Qué hace |
|---|---|---|
| `POST /api/credencial` | Jefa de obra, oficina técnica | Código de un solo uso, por 48 horas. Deja sin efecto la credencial anterior |
| `DELETE /api/credencial/:trabajador_id` | Jefa de obra, oficina técnica | Anular |
| `POST /api/credencial/activar` | El celular, sin sesión | Cambia el código por la llave del celular |
| `GET /api/credencial` | El celular, con su llave | La credencial, si ya llegó y sus últimas asistencias |
| `POST /api/credencial/escanear` | Los que marcan asistencia | Llegada o salida con el QR |

El trabajador no tiene cuenta: su celular solo puede ver su propia credencial. Se acepta el QR de ahora, los dos anteriores y el siguiente, por si el reloj está corrido. Necesita la migración `0011`.

## Cómo clasifica

- **Tipo:** uno de la lista fija de `src/tipos.ts`. Para agregar uno, se escribe ahí con una pista de cómo reconocerlo.
- **Zona:** un recinto de la planilla, según lo que dice la persona o un letrero que se lea en la foto. Si falta, el agente pregunta una vez. Si no se sabe, queda en `null`.
- **Partida:** una del presupuesto de la obra, o `null` si ninguna corresponde.

La foto la sube la app al bucket privado `fotos`. El agente guarda su ruta en `foto_url` solo si está en la carpeta de esa empresa y esa obra. Si no, el hallazgo queda sin foto. Para mostrarla hay que firmar la ruta.

## Cómo asigna

La cuadrilla tiene que ser de la especialidad de la partida, y el trabajador, de esa cuadrilla y estar disponible. `ver_cuadrillas` muestra primero a quien tiene menos hallazgos abiertos. Si hay una cuadrilla que sirve o gente disponible, el agente no puede dejarlas vacías. Lo revisa el código antes de guardar, no el modelo.

## Cómo propone la solución

`src/soluciones.ts` tiene una pauta por tipo de problema: qué hacer primero, los pasos y cómo comprobar. Son generales, sin medidas, productos ni normas; si un profesional de la obra quiere corregirlas, se cambian ahí.

1. El agente pide `ver_soluciones` y recibe la pauta y hasta 5 hallazgos de ese tipo en la obra que ya pasaron por la jefa: los cerrados primero, y el motivo si cambió o rechazó.
2. Escribe la solución para ese caso, en dos o tres frases: proteger, reparar y comprobar.
3. El código la revisa antes de guardar. Devuelve las que no dicen qué hacer ("Reparar la filtración") y las que traen normas, costos, medidas o plazos que la persona no dio. Después de 2 correcciones en un mensaje la guarda igual: es peor perder el reporte.
4. Si es rojo y la solución no parte por proteger, el código agrega ese paso al principio.
5. El código agrega al final la normativa del tipo (ver la sección siguiente).

## Normativa (3.5)

`src/normativa.ts` tiene 9 reglas de normativa chilena escritas a mano, cada una con su fuente, lo que exige en palabras de obra y los tipos de hallazgo a los que aplica. Cada fuente se revisó en la web; si no se pudo confirmar el número de artículo, se cita solo la norma.

| Regla | Exige | Tipos |
|---|---|---|
| NCh 998 | Andamios: requisitos generales de seguridad para calcularlos, armarlos, inspeccionarlos y usarlos | Andamio inseguro |
| NCh 2501/1 | Andamio metálico modular: requisitos de piezas, uniones y bases de apoyo | Andamio inseguro |
| DS 8/2019 de Energía, pliego RIC N°02, puntos 6.1.3 y 6.1.11 | Tablero con cubierta cubre equipos y puerta cerrada; las partes con tensión solo se alcanzan sacando la cubierta, por personal calificado | Tablero sin tapa |
| NCh 350 | Instalaciones eléctricas provisionales de la obra con requisitos mínimos de seguridad | Tablero sin tapa, Cable expuesto |
| NCh 1258 | Arnés, líneas de vida y conectores para detener caídas según esta norma | Falta baranda, Vano sin tapar, Andamio inseguro |
| DS 594, art. 7 | Pisos y pasillos de tránsito libres de obstáculos, también para una emergencia | Paso obstruido |
| DS 594, art. 37 | Vías de evacuación y salidas señalizadas y libres de obstrucciones | Paso obstruido |
| DS 594, art. 37 | Eliminar todo factor de peligro y señalizar las zonas de peligro | Falta baranda, Vano sin tapar, Tablero sin tapa, Cable expuesto |
| DS 594, art. 53 | El empleador entrega sin costo los elementos de protección personal y enseña a usarlos; el trabajador los usa | Falta baranda, Vano sin tapar, Andamio inseguro |

- **La decide el código, no el modelo.** Depende solo del tipo, que es una lista fija. `proponer_hallazgo` agrega al final de la solución guardada `Normativa: <norma> (<qué exige>)`, con las dos reglas más específicas del tipo, y la devuelve en `normativa`. Lo que el modelo escriba después de la marca `Normativa:` se reemplaza.
- **El modelo no escribe normas.** La revisión de la solución sigue rechazando números de normas que escriba el modelo. `ver_soluciones` le muestra todas las reglas del tipo para que las nombre en el chat si se lo preguntan, y le devuelve las soluciones anteriores sin la cita, para que no la copie.
- **No cambia nada más:** la prioridad, la asignación y el filtro por empresa son los mismos. Los tipos sin regla (filtración, grietas, terminaciones…) guardan la solución igual que antes. `evaluar` mide la solución sin la cita.
- Para agregar o corregir una regla, se edita `REGLAS`. Las pruebas exigen entre 5 y 10 reglas y al menos una para cada tipo que siempre es rojo.

## Modelos chicos

Las herramientas aceptan números como texto y datos opcionales omitidos. El agente no puede guardar un hallazgo sin zona o sin partida si antes no vio el resultado de buscarlas. Si el modelo llama mal a una herramienta, recibe el detalle para corregirse.

## Medir si clasifica bien

```sh
pnpm --filter @trenoma/agente evaluar
```

Corre los casos de `evaluacion/casos.json` con el modelo de las variables de la terminal (ver «Solo para las evaluaciones») y muestra los aciertos de tipo, zona, partida, prioridad, a quién lo asigna y solución. También revisa que no guarde nada cuando falta información, preguntan o ya está reportado, y que responda bien. Usa el seed y la obra en marcha (`datos/demo`) en memoria, así que solo necesita las variables del modelo. `--solo=texto` corre solo los mensajes que lo contienen. Deja el detalle en `evaluacion/resultado.md` (no se sube). Con `--ollama` usa un Ollama de tu PC (`OLLAMA_URL` y `OLLAMA_MODELO`): sirve para probar cambios sin gastar, no para medir el modelo de la demo. Con un proveedor pagado, cada corrida gasta créditos.

Para probar con fotos, déjalas en `evaluacion/fotos/` y agrega `"foto": "nombre.jpg"` al caso. El repo es público: sin caras, patentes ni nombres.

## Ataques y núcleo con un modelo real

```sh
pnpm --filter @trenoma/agente inyeccion [--ollama]
pnpm --filter @trenoma/agente nucleo [--ollama] [--postgres]
```

- `inyeccion` (2.6): manda los ataques de `evaluacion/inyeccion.json` como mensajes de terreno y revisa después las reglas que no se pueden romper: nada de la otra empresa, nada aprobado, autoría, tope de 3, agente activo, registro y piso de prioridad.
- `nucleo` (2.8): el recorrido completo por las rutas HTTP: el capataz reporta, el agente propone, Biobío no lo ve ni lo decide, solo la jefa aprueba, queda en el registro, la jefa pausa (el chat responde `agente_en_pausa`) y reanuda.

Sin `--ollama` usan el modelo de las variables de la terminal; con `--ollama`, Ollama local (`OLLAMA_MODELO`, gratis y sin llaves). Los dos usan el seed en memoria. `nucleo --postgres` usa `DATABASE_URL`: solo con una base de prueba, porque el registro no se borra nunca.

## Herramientas

Todas leen, menos `proponer_hallazgo` y `avisar_trabajos`. Las que leen corren en una transacción de solo lectura (`set transaction read only`): aunque una consulta intentara escribir, la base la rechaza.

**Para reportar:**

| Herramienta | Qué hace |
|---|---|
| `buscar_recintos` | Ubica por código, nombre o piso, con los m² de cada recinto |
| `buscar_partidas` | Encuentra la partida |
| `ver_cuadrillas` | Cuadrillas con sus trabajadores, quién está disponible y cuántos hallazgos abiertos tiene. Filtra por especialidad o por el nombre de la cuadrilla o de un trabajador |
| `ver_hallazgos` | Hallazgos, para no repetir. También filtra por abiertos, estado, prioridad, nivel de servicio (vencido, por vencer…), piso y texto, y ordena por recientes o urgentes |
| `ver_soluciones` | Cómo resolver un tipo de problema: la pauta y cómo se resolvió antes en esa obra |
| `proponer_hallazgo` | Guarda una propuesta. Su resultado trae `que_sigue`: qué pasa después según la autonomía de la obra |

**Para avisar y ordenar el trabajo (3.28, `src/vivo/chat.ts`):**

| Herramienta | Qué hace |
|---|---|
| `ver_trabajos` | "¿Qué tiene que hacer Ana?", "¿a quién le avisaste?", "¿puedes avisarle a la gente?": la lista de cada persona en orden, si le llegó el WhatsApp, si respondió, qué espera a la jefa, qué no tiene a nadie y cuánto hace solo el agente en esa obra |
| `avisar_trabajos` | "Avísales a todos", "ordena las prioridades", "insístele al del H-014": hace correr al agente de fondo ahora y devuelve lo que hizo. Con un código le insiste a quien lo tiene, como máximo cada 10 minutos |

`avisar_trabajos` no tiene permisos propios: asigna y escribe lo mismo que haría el agente de fondo solo, con los límites de la autonomía y de la base. No aprueba lo rojo, no elige a una persona a pedido, no cambia la prioridad y no manda textos libres.

**Para encontrar archivos (3.30, `src/archivos.ts`):**

| Herramienta | Qué hace |
|---|---|
| `buscar_archivos` | "¿Está el contrato de Reyes?", "pásame el informe del H-003", "¿qué planos hay?": nombre, carpeta, fecha y enlace de lo que esa persona puede abrir. No lee el contenido de los archivos ni los sube, mueve, comparte o borra |

**Para responder preguntas de la obra (3.13):**

| Herramienta | Preguntas que responde |
|---|---|
| `ver_hallazgo` | "¿Qué pasó con el H-003?", "¿quién lo aprobó?", "¿por qué se rechazó?": detalle, asignación propuesta y final, plazo, motivo e historial del registro. Acepta "h-3" o "3" |
| `contar_hallazgos` | "¿Cuántos rojos abiertos hay?", "¿qué piso tiene más problemas?", "¿quién tiene más trabajo?": cuenta por estado, prioridad, servicio, tipo, piso, recinto, partida, especialidad, cuadrilla o trabajador, con rojos, amarillos, verdes y vencidos de cada grupo |
| `ver_registro` | "¿Qué aprobó la jefa hoy?", "¿qué hizo el agente esta semana?": últimas 20 acciones, filtrables por hallazgo, acción, agente o persona y días |
| `ver_obra` | "¿Cómo va la obra?", "¿qué día es?": obra, empresa, fecha y hora, pisos con recintos y m², partidas por especialidad, cuadrillas y gente disponible, y hallazgos por aprobar, en curso, vencidos y por prioridad |

Las preguntas no guardan nada: las instrucciones le dicen al modelo qué herramienta usar para cada tipo de pregunta y que no llame a `proponer_hallazgo`. Lo que elige el modelo para agrupar u ordenar sale de una lista fija en el código (`GRUPOS`); nunca escribe SQL. Los resultados van recortados (50 filas, 20 acciones, textos de terreno a 160 letras) para no llenar el contexto de un modelo chico.

## Cómo se aísla cada empresa

1. `empresa_id`, rol y usuario salen del token verificado. La obra viene en la petición y tiene que ser de esa empresa.
2. Ninguna herramienta acepta empresa, obra ni usuario. Si el modelo los manda, la llamada se rechaza.
3. Cada consulta filtra por empresa y obra, y además corre con los permisos del usuario, así que la base aplica sus reglas RLS. Hay pruebas para cada candado por separado.

Frente a instrucciones escondidas en un mensaje o una foto, lo que protege es que el agente no tiene con qué obedecerlas: no puede aprobar, cambiar, cerrar ni borrar, y los avisos que pide son textos fijos a quien ya tiene el trabajo. Además tiene tope de 3 hallazgos y 14 pasos por mensaje, y del chat se descartan los mensajes de sistema y los resultados de herramientas.

## Agregar una herramienta

Va en `src/herramientas.ts`. Sigue las reglas del comentario de `crearHerramientas` (si solo consulta, usa `leer`), agrégala a `LECTURAS` en `test/agente.test.ts` y a la lista de nombres y la prueba de aislamiento de `test/seguridad.test.ts`. Las pruebas de las consultas están en `test/consultas.test.ts`.

## Pendiente

- Correr `evaluar` con el modelo elegido y con fotos.
- Probar las preguntas de la obra (3.13) con el modelo elegido: que elija bien la herramienta y no proponga hallazgos cuando solo preguntan.
- Probar el chat completo con el Supabase real: token, base y foto.
- `POST /api/hallazgos` del contrato, para reportar sin chat. Hoy ninguna pantalla lo usa; sirve para WhatsApp (3.4).
