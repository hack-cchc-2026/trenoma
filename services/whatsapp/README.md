# AGENTE · @trenoma/whatsapp

Puente de WhatsApp hacia el agente (tarea 3.4). El capataz manda una foto y una frase por WhatsApp,
el puente se las pasa al agente igual que la pantalla `/reportar` y le responde con el texto del agente
y un resumen del hallazgo:

```
Propuse reponer la impermeabilización del baño del 204.

📋 *H-001 · Filtración*
📍 D-204-B · Baño (piso 2)
⚠️ Prioridad: Amarillo · Esta semana
👷 Cuadrilla Sanitaria 1 · M. Rojas
Queda como propuesta hasta que la jefa de obra la apruebe.
```

La jefa de obra lo ve y lo decide en `/aprobar`, como cualquier otro hallazgo.

> **Baileys no es oficial.** Usa el protocolo de WhatsApp Web sin permiso de Meta, y WhatsApp puede
> bloquear el número. Usa un **chip de prepago aparte**, nunca tu número personal. El puente no escribe en
> grupos ni a listas, y a un número que no está registrado le contesta una sola vez al día. Desde la 3.28 sí
> escribe primero, pero solo a los trabajadores de la obra y a la jefa, y solo si la jefa dejó que el agente
> coordine: eso sube el riesgo de bloqueo. Conviene que cada persona le escriba antes "llegué". Para algo más
> que la demo, lo correcto es la API oficial (WhatsApp Cloud API).

## Kapso: la API oficial, sin riesgo de bloqueo

Para que Meta no bloquee el número, una empresa puede atender por **Kapso** (API oficial de WhatsApp,
Cloud API) en vez del QR. Todo lo demás es igual: quién escribe, sesión, obra, foto, conversación, avisos
y separación por empresa. Solo cambia por dónde entran y salen los mensajes (`src/kapso.ts`):

- **Entran** por el webhook `POST /api/whatsapp/kapso` (nginx ya lo pasa al puente). Kapso manda
  `whatsapp.message.received` (formato v2) firmado con HMAC-SHA256 del cuerpo en `X-Webhook-Signature`:
  sin firma válida responde 401 y no entra nada. Responde 200 al tiro y el agente piensa aparte (Kapso
  exige respuesta en menos de 10 s). Las entregas repetidas (`X-Idempotency-Key` o el mismo `wamid`) se
  atienden una sola vez. Las fotos se bajan de `media_url` con la llave de Kapso (solo si es del dominio de Kapso).
- **Salen** por `POST https://api.kapso.ai/meta/whatsapp/v24.0/{phone_number_id}/messages` con `X-API-Key`.
  Mientras el agente piensa, marca leído el mensaje con «escribiendo…» y lo repite cada 20 s.
- **Ajustes** muestra el número de Kapso como conectado y no ofrece QR. Ojo: hoy la pantalla todavía
  muestra «Desvincular número» y el puente responde 409; y sin `/569…` en `KAPSO_NUMEROS` sale sin número.

### Pasarse a Kapso, paso a paso

1. En <https://app.kapso.ai>, conecta el número de la empresa (WhatsApp → Connect number) y anota su
   `phone_number_id`. Crea una API key del proyecto.
2. En el número, agrega un webhook de tipo Kapso: URL `https://moduar.sktrive.cl/api/whatsapp/kapso`,
   evento `whatsapp.message.received`, sin buffering, y un `secret_key` largo inventado por ti.
3. En las variables del servidor (Coolify o `.env`, nunca en el repo):
   - `KAPSO_API_KEY`: la API key.
   - `KAPSO_WEBHOOK_SECRET`: el mismo `secret_key` del paso 2.
   - `KAPSO_NUMEROS`: `phone_number_id=empresa_id/56912345678` (pon siempre el número: sin él Ajustes no
     dice a qué número escribir y el log lo avisa). Varias empresas separadas por comas.
   - **Número compartido:** `phone_number_id=*/56912345678`. Un solo número para todas las empresas: por cada
     mensaje el puente busca en qué empresa está inscrito ese teléfono (primero el número de su cuenta en Ajustes;
     si no tiene, un trabajador con ese celular) y lo pasa al puente de esa empresa, que solo ve sus datos. Si el
     teléfono está en dos empresas no adivina: le pide que quede en una sola. Para eso la llave secreta lee solo
     `empresa_id` y `telefono` de `trabajador`. Con `*`, todas las empresas escriben por ese número (no por QR).
4. Redespliega el puente. En el log sale `Kapso: 1 número(s) por la API oficial`.
5. Prueba: desde un teléfono registrado en Ajustes, manda una foto y «filtración en el baño del 204».
   Llega una sola respuesta con el resumen y el hallazgo queda en `Aprobar`.

Si esa empresa tenía un número vinculado con QR, desvincúlalo en Ajustes **antes** del paso 3: con Kapso puesto, Ajustes ya no
deja desvincular y quedarían dos puertas. Las tres variables van juntas: si hay `KAPSO_NUMEROS` y falta otra, el puente no parte.

### A quien no ha escrito en 24 horas

La Cloud API solo deja mandar texto libre dentro de 24 horas desde el último mensaje de cada persona. Las respuestas
a un reporte siempre caen dentro. Para los avisos que inicia el agente de fondo (3.28), el puente pregunta antes a
Kapso cuándo escribió esa persona (`src/plantilla.ts` y `src/kapso.ts`):

1. **Dentro del plazo:** sale el mensaje normal.
2. **Fuera del plazo:** sale la plantilla `moduar_aviso_obra`, con la primera línea del aviso y el botón **Ver mensaje**.
   Al tocarlo, o al escribir cualquier cosa, se abre el plazo y sale el mensaje completo. Si se juntan varios avisos, va
   una plantilla por hora como máximo y después salen todos en orden. Esperan hasta 12 horas en `kapso-pendientes.json`.
3. **Sin plantilla aprobada:** el puente responde `sin_whatsapp`, y el agente le avisa a la jefa o busca a otra persona.

La plantilla la crea el puente al partir, si la cuenta no la tiene, y Meta la revisa (suele tardar hasta 24 horas). En el
log sale `[kapso] plantilla moduar_aviso_obra: PENDING`. No hay que reiniciar cuando la aprueben. Meta no deja editarla:
para cambiar el texto hay que cambiar también el nombre en `src/plantilla.ts`. Mientras no esté aprobada, conviene que
cada trabajador le escriba «llegué» al número al empezar la jornada.

## Un número por empresa

La jefa de obra vincula el número de su empresa en **Ajustes → WhatsApp → Vincular número**: la app muestra el QR
y lo escanea con el celular que va a atender el agente. Cada empresa tiene su propia conexión y su propio puente:

- Su número atiende solo a la gente registrada de esa empresa. A alguien de otra le responde que no está registrado,
  aunque esté en la lista fija del `.env`: manda la empresa de su sesión.
- El mismo número no puede quedar en dos empresas. La segunda se desvincula sola, sin decir de quién es.
- El QR se muestra 3 minutos. Si nadie lo escanea, se corta y hay que volver a tocar el botón.
- Hay un máximo de empresas vinculadas a la vez (`WHATSAPP_MAX_NUMEROS`, 10 por defecto), porque cada una ocupa memoria.

## Cómo funciona

1. **Quién escribe.** Cada persona registra su WhatsApp en **Ajustes** de la app (todos los roles ven esa
   sección). La jefa de obra ve los números de toda su empresa y puede poner o corregir el de cualquiera de
   su equipo. Solo celulares de Chile (`+56 9` y 8 dígitos) y un número no puede quedar en dos personas.
   Los números se guardan en el servidor del puente (`numeros.json` en su carpeta de datos), sin migración.
   Los teléfonos que no están registrados reciben "Este número no está registrado en MODUAR" una vez al día
   y nada llega al agente.
2. **Con qué sesión.** El agente exige el token de la persona, y el puente nunca conoce su clave. Usa la
   llave secreta de Supabase para una sola cosa: pedirle a Supabase Auth un enlace de acceso para ese correo
   (`generateLink`, que no manda correo) y canjearlo al tiro por la sesión de esa persona. Desde ahí todo va
   con su token: el agente lo valida con las claves públicas (`crearAutorizador`) y la base aplica RLS por su
   empresa. La llave secreta nunca se usa para consultar datos. La sesión se guarda en memoria y se renueva sola.
3. **Qué obra.** La más antigua que la persona puede ver (como la app cuando no hay obra elegida), o la que
   diga el respaldo del `.env` (`telefono=correo/obra_id`). La obra que la persona eligió en la web no se
   usa (vive en una cookie del navegador), así que el resumen dice «🏗️ Obra: …» para buscarlo ahí.
4. **La foto.** Se sube a Storage (bucket `fotos`, carpeta `<empresa_id>/<obra_id>/`) con la sesión de la
   persona, igual que la app, y va al agente como `data:` con su ruta en `metadata.foto_id`. Así el hallazgo
   queda con foto en `/aprobar`.
5. **La conversación.** Se guarda en memoria por teléfono (12 mensajes, se olvida tras una hora sin
   mensajes) para que el agente entienda "¿qué piso?" → "el 3". La foto va solo en el último mensaje que
   trae una. Lo que llega junto (una foto y luego la frase) se espera 2,5 s y va en un solo turno; con Kapso,
   si la foto todavía se está bajando, la frase la espera (hasta 35 s).
6. **Errores.** Agente en pausa, sesión caída, audios, fotos muy pesadas o que no se pudieron bajar reciben
   una respuesta corta. Si el agente pasa de 12 s, sale una vez «Lo estoy revisando». Si Supabase falla al
   abrir la sesión, lo que contó se retoma en el próximo mensaje. Una respuesta larga corta el texto del
   agente, nunca el resumen.

Escribiendo `nuevo` se empieza un reporte desde cero; `ayuda` explica cómo reportar.

## Encargos a los trabajadores (3.28)

Los trabajadores no tienen cuenta: se reconocen por el celular guardado en DB → Trabajadores.

| Escribe | Qué pasa |
|---|---|
| Un trabajador: "llegué" o "me voy" | Queda en la obra, o fuera de ella |
| Un trabajador: `1`, "voy" | Acepta el encargo |
| Un trabajador: `2`, "no puedo" y por qué | El agente busca a otra persona |
| Un trabajador: "listo", mejor con foto | Queda terminado y la jefa decide si lo cierra |
| La jefa: "sí H-031" o "no H-031" | Aprueba la propuesta o se queda con la decisión. Va con su propia sesión |

El agente y el puente se hablan por `/interno/*`, con `AGENTE_INTERNO_SECRETO` y sin pasar por nginx. Si falta ese
secreto, el puente funciona como antes y los encargos se avisan en persona desde Reportar.

## API de Ajustes

El puente expone `GET` y `PUT /api/whatsapp` (contratos `API.verWhatsApp` y `API.guardarWhatsApp`) en el
puerto 4004. Para el número de la empresa, `GET`, `POST` y `DELETE /api/whatsapp/vinculo` (`API.verVinculoWhatsApp`,
`vincularWhatsApp` y `desvincularWhatsApp`), solo para la jefa de obra: la empresa es la del token. La web la llama desde su servidor con `WHATSAPP_URL`, y nginx también la pasa en
`/api/whatsapp`. Las personas de la empresa se leen de `usuario` con el token de quien pregunta, así que RLS
deja ver y asignar solo a gente de su misma empresa. Si el número choca con alguien de otra empresa, la
respuesta no dice de quién es.

## Configurar

En el `.env` de la raíz (ver `infra/.env.example`):

| Variable | Para qué |
|---|---|
| `SUPABASE_URL` | Proyecto de Supabase |
| `SUPABASE_SECRET_KEY` | Solo para abrir la sesión de cada persona. Nunca en el repo |
| `SUPABASE_PUBLISHABLE_KEY` | Leer las personas de la empresa, la obra y subir la foto, siempre como la persona |
| `WHATSAPP_URL` | Para la web: dónde está la API del puente. En docker compose ya viene `http://whatsapp:4004`; con `pnpm dev`, `http://localhost:4004` |
| `AGENTE_URL` | Dónde está el agente. Por defecto `http://localhost:4002`; en docker compose ya viene `http://agente:4001` |
| `AGENTE_INTERNO_SECRETO` | Para los encargos (3.28): el mismo valor largo y al azar en el agente y en el puente. Nunca en el repo |
| `WHATSAPP_DATOS` | Carpeta con la sesión vinculada de cada empresa (`sesiones/<empresa_id>/`) y los números (`numeros.json`). Por defecto `services/whatsapp/.datos-whatsapp/` (ignorada por git) |
| `WHATSAPP_CONTACTOS` | Opcional, respaldo para la demo: números fijos `telefono=correo` o `telefono=correo/obra_id`, separados por comas. En Ajustes salen como "Fijo en el servidor" y no se cambian ahí |
| `WHATSAPP_MAX_NUMEROS` | Cuántas empresas pueden tener su número vinculado a la vez, 10 por defecto |
| `FOTOS_BUCKET` | Bucket de fotos, `fotos` por defecto |
| `WHATSAPP_LOG` | Detalle de Baileys: `warn` (por defecto), `info` o `debug` |

Cada persona necesita su cuenta de Supabase Auth (`pnpm --filter @trenoma/login crear-cuentas`) y, para
reportar, un rol que pueda hacerlo (capataz, prevencionista o jefa de obra).

## Vincular el número, paso a paso

1. Pon el chip de prepago en un celular, instala WhatsApp (o WhatsApp Business) y actívalo con ese número.
2. Levanta todo:
   - Sin Docker, en tres terminales: `pnpm --filter @trenoma/agente dev`, `pnpm --filter @trenoma/whatsapp dev`
     y `pnpm --filter @trenoma/web dev` (con `WHATSAPP_URL=http://localhost:4004` en el `.env`).
   - Con Docker: `docker compose -f infra/docker-compose.yml --profile whatsapp up -d --build` y después
     `docker compose -f infra/docker-compose.yml logs -f whatsapp`.
3. Entra a la app como la jefa de obra, abre **Ajustes → WhatsApp** y toca **Vincular número**. En el celular del chip:
   **WhatsApp → Dispositivos vinculados → Vincular un dispositivo**, y escanea el QR. La pantalla pasa sola a "Conectado".
4. Cada persona entra a **Ajustes** y guarda su WhatsApp (el de su celular, no el del chip). Ahí mismo sale a qué número
   escribirle.
5. Desde el celular del capataz, escríbele al chip una foto con "filtración en el baño del 304".

La sesión queda guardada (carpeta `.datos-whatsapp/` o volumen `whatsapp-datos`): al reiniciar no pide QR. Para cambiar de
número, usa **Desvincular número** en Ajustes. Si se desvincula desde el celular, Ajustes lo avisa. No corras dos puentes con
la misma sesión. Las sesiones vinculadas antes de este cambio (carpeta `sesion/`) ya no se usan: hay que vincular de nuevo.

## Pruebas

```sh
pnpm --filter @trenoma/whatsapp check
```

Usan la app real del agente con Postgres en memoria (esquema, RLS y seed) y un modelo simulado, sin
WhatsApp ni Supabase: mensaje entrante → agente → hallazgo guardado a nombre de la persona → respuesta.
También prueban la lectura de mensajes de Baileys, los números no registrados, la pausa, el historial,
que la llave secreta solo se use para abrir la sesión y la API de Ajustes contra la tabla `usuario` real con
RLS: cada uno el suyo, la jefa solo los de su empresa, números de Chile y sin repetir.

## Límites

- El historial vive en memoria: se pierde al reiniciar el puente.
- Los números de Ajustes viven en un archivo del puente, no en la base. Si se quiere en `usuario`, es una
  migración de DATOS y el puente puede leerlo de ahí.
- Solo texto y fotos. Los audios reciben "Por ahora entiendo texto y fotos".
- Quien tenga en la mano un teléfono de la lista reporta a nombre de esa persona. Para la demo basta;
  en serio, habría que verificar el número desde la app.
