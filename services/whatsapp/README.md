# AGENTE · @trenoma/whatsapp

Puente de WhatsApp hacia el agente (tarea 3.4). El capataz manda una foto y una frase por WhatsApp,
el puente se las pasa al agente igual que la pantalla `/reportar` y le responde con el texto del agente
y un resumen del hallazgo:

```
Propuse reponer la impermeabilización del baño del 304.

📋 *H-001 · Filtración*
📍 D-304-B · Baño (piso 3)
🟡 Prioridad: Esta semana
👷 Cuadrilla Sanitaria 1 · M. Rojas
Queda como propuesta hasta que la jefa de obra la apruebe.
```

La jefa de obra lo ve y lo decide en `/aprobar`, como cualquier otro hallazgo.

> **Baileys no es oficial.** Usa el protocolo de WhatsApp Web sin permiso de Meta, y WhatsApp puede
> bloquear el número. Usa un **chip de prepago aparte**, nunca tu número personal. El puente solo
> responde: no manda mensajes por su cuenta, no escribe en grupos ni a listas, y a un número que no
> está registrado le contesta una sola vez al día. Para algo más que la demo, lo correcto es la API
> oficial (WhatsApp Cloud API).

## Cómo funciona

1. **Quién escribe.** Solo los teléfonos de `WHATSAPP_CONTACTOS` llegan al agente. Cada uno apunta al
   correo de una fila de `usuario` (y, si se quiere, a una obra). Los demás reciben "Este número no está
   registrado en MODUAR" y nada más.
2. **Con qué sesión.** El agente exige el token de la persona. El puente usa la llave secreta de Supabase
   para una sola cosa: pedirle a Supabase Auth un enlace de acceso para ese correo (`generateLink`, que no
   manda correo) y canjearlo al tiro por la sesión de esa persona. Desde ahí todo va con su token: el agente
   lo valida con las claves públicas (`crearAutorizador`) y la base aplica RLS por su empresa. La llave
   secreta nunca se usa para consultar datos. La sesión se guarda en memoria y se renueva sola.
3. **Qué obra.** La del contacto (`telefono=correo/obra_id`) o, si no tiene, la más antigua que la persona
   puede ver (como la app cuando no hay obra elegida).
4. **La foto.** Se sube a Storage (bucket `fotos`, carpeta `<empresa_id>/<obra_id>/`) con la sesión de la
   persona, igual que la app, y va al agente como `data:` con su ruta en `metadata.foto_id`. Así el hallazgo
   queda con foto en `/aprobar`.
5. **La conversación.** Se guarda en memoria por teléfono (12 mensajes, se olvida tras una hora sin
   mensajes) para que el agente entienda "¿qué piso?" → "el 3". La foto va solo en el último mensaje que
   trae una. Lo que llega junto (una foto y luego la frase) se espera 2,5 s y va en un solo turno.
6. **Errores.** Agente en pausa, sesión caída, audios o fotos muy pesadas reciben una respuesta corta.

Escribiendo `nuevo` se empieza un reporte desde cero; `ayuda` explica cómo reportar.

## Configurar

En el `.env` de la raíz (ver `infra/.env.example`):

| Variable | Para qué |
|---|---|
| `SUPABASE_URL` | Proyecto de Supabase |
| `SUPABASE_SECRET_KEY` | Solo para abrir la sesión de cada persona. Nunca en el repo |
| `SUPABASE_PUBLISHABLE_KEY` | Leer la obra y subir la foto como la persona. Sin ella no hay foto en el hallazgo y cada contacto necesita su `obra_id` |
| `WHATSAPP_CONTACTOS` | `telefono=correo` o `telefono=correo/obra_id`, separados por comas. Teléfono con código de país, sin `+`: `56912345678=pedro@andes-sur.example` |
| `AGENTE_URL` | Dónde está el agente. Por defecto `http://localhost:4002`; en docker compose ya viene `http://agente:4001` |
| `WHATSAPP_SESION` | Carpeta de la sesión vinculada. Por defecto `services/whatsapp/.sesion-whatsapp/` (ignorada por git) |
| `FOTOS_BUCKET` | Bucket de fotos, `fotos` por defecto |
| `WHATSAPP_LOG` | Detalle de Baileys: `warn` (por defecto), `info` o `debug` |

Cada persona de la lista necesita su cuenta de Supabase Auth (`pnpm --filter @trenoma/login crear-cuentas`)
con un rol que pueda reportar (capataz, prevencionista, oficina técnica o jefa de obra).

Los teléfonos reales van **solo en el `.env`**: el repo es público.

## Vincular el número, paso a paso

1. Pon el chip de prepago en un celular, instala WhatsApp (o WhatsApp Business) y actívalo con ese número.
2. Agrega a `WHATSAPP_CONTACTOS` el teléfono de quien va a reportar (el capataz de la demo), no el del chip.
3. Levanta el agente y el puente:
   - Sin Docker, en dos terminales: `pnpm --filter @trenoma/agente dev` y `pnpm --filter @trenoma/whatsapp dev`.
   - Con Docker: `docker compose -f infra/docker-compose.yml --profile whatsapp up -d --build` y después
     `docker compose -f infra/docker-compose.yml logs -f whatsapp`.
4. En la terminal aparece un QR. En el celular del chip: **WhatsApp → Configuración → Dispositivos
   vinculados → Vincular un dispositivo**, y escanéalo. El QR cambia cada ~20 segundos; si vence, sale otro.
5. Cuando diga `WhatsApp conectado como 569…`, escríbele al número del chip desde el teléfono del capataz:
   una foto con "filtración en el baño del 304".

La sesión queda guardada (carpeta `.sesion-whatsapp/` o volumen `whatsapp-sesion`): al reiniciar no pide QR.
Si se desvincula desde el celular, el puente borra la sesión y muestra un QR nuevo. Para cambiar de número,
borra esa carpeta (o `docker volume rm moduar_whatsapp-sesion`). No corras dos puentes con la misma sesión.

## Pruebas

```sh
pnpm --filter @trenoma/whatsapp check
```

Usan la app real del agente con Postgres en memoria (esquema, RLS y seed) y un modelo simulado, sin
WhatsApp ni Supabase: mensaje entrante → agente → hallazgo guardado a nombre de la persona → respuesta.
También prueban la lectura de mensajes de Baileys, los números no registrados, la pausa, el historial y
que la llave secreta solo se use para abrir la sesión.

## Límites

- El historial vive en memoria: se pierde al reiniciar el puente.
- Solo texto y fotos. Los audios reciben "Por ahora entiendo texto y fotos".
- Quien tenga en la mano un teléfono de la lista reporta a nombre de esa persona. Para la demo basta;
  en serio, habría que verificar el número desde la app.
