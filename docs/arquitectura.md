# Arquitectura

![Diagrama de arquitectura de MODUAR](arquitectura.svg)

Para las diapositivas: [`arquitectura.png`](arquitectura.png) (3200 × 1800).

## El recorrido de un hallazgo

1. **El capataz reporta.** Manda una foto y una frase desde el celular. Todo entra por Nginx.
2. **La web guarda la foto** en un bucket privado de Supabase, en la carpeta de su empresa. Para mostrarla, crea un enlace firmado que vence.
3. **La web pasa el reporte al agente** con el token de la persona.
4. **El agente consulta al modelo de IA.** El modelo ve la foto y pide herramientas: buscar el recinto, la partida, la cuadrilla y los hallazgos ya reportados. Son 14 pasos como máximo.
5. **El código revisa la propuesta y la guarda** en la base con estado `propuesto`.
6. **El hallazgo aparece en el plano.** La web pide el plano a su servicio y los hallazgos al agente, y los junta en 2D y 3D.
7. **La jefa de obra decide:** aprueba, cambia o rechaza.
8. **La decisión se guarda** a su nombre. La base la anota en el registro en el mismo momento.
9. **El agente la hace cumplir, si la jefa lo activó.** Elige a la persona más capacitada de las que están en la obra, le encarga el trabajo por WhatsApp, ordena su fila por prioridad, insiste si no responde, busca a otra si no puede, y pide el cierre con una foto. Todo se ve en Reportar.

## Qué hace cada servicio

| Servicio | Qué hace | Tecnología |
|---|---|---|
| Nginx | Recibe todo por un solo puerto (8080) y lo reparte | Nginx |
| Web | Pantallas del capataz y de la jefa de obra | Next.js, React, Tailwind, three.js |
| Agente | Clasifica, ubica y propone. También entrega los hallazgos y el registro, y recibe las decisiones y la pausa | Hono, AI SDK de Vercel, zod |
| Plano | Convierte una planilla de recintos y m², un modelo IFC o un plano CAD en un plano por capas | Hono, SheetJS, web-ifc, LibreDWG |
| WhatsApp | Puente opcional, fuera del diagrama. Recibe reportes con la sesión de cada persona y lleva los encargos a los trabajadores | Hono, Baileys o Kapso |
| Supabase | Base de datos, cuentas y fotos | Postgres, Auth, Storage |

Todos comparten los mismos tipos de datos, en `packages/contracts`.

## Las decisiones que importan

**El modelo no puede aprobar.** Tiene diez herramientas: nueve leen y una guarda propuestas. Aprobar, cambiar, rechazar, cerrar y pausar son rutas aparte, solo para la jefa de obra.

**Cuánto decide solo el agente lo fija la jefa de obra.** Parte apagado. Puede pedir que pregunte todo, o que decida según el color: lo amarillo y lo verde lo asigna y avisa solo, y se puede deshacer; en rojo pide proteger la zona al tiro, pero la reparación espera a la jefa. Nunca cierra un trabajo. La regla es código, no una instrucción al modelo, y la base la vuelve a revisar: el agente entra con su propia identidad, limitada a su empresa, y Postgres rechaza que apruebe un rojo.

**A quién le toca también lo decide el código.** Da puntos por estar en la obra, por la experiencia en ese tipo de problema y por la carga de trabajo, y guarda las razones y las otras personas que miró.

**Las reglas críticas están en el código, no en el modelo.** Falta de baranda, vano sin tapar, andamio inseguro, tablero sin tapa y cable expuesto son siempre rojos. El código puede subir la prioridad que propone el modelo, nunca bajarla. También revisa que la cuadrilla sea de la especialidad y que el trabajador esté disponible.

**Dos barreras separan a las empresas.** La empresa sale del token firmado, nunca del mensaje ni del modelo, y las herramientas filtran por ella. Además, Postgres aplica las reglas de acceso (RLS) con los permisos de la persona, así que una consulta mal escrita tampoco muestra datos ajenos.

**Lo que escribe una persona es un dato, no una orden.** Las instrucciones del agente son fijas, y nada de los mensajes ni de la base se agrega a ellas.

**El registro no se puede alterar.** Lo escribe la base con cada propuesta, decisión o pausa, y rechaza editar o borrar sus filas.

## Límites de hoy

- El servicio de plano guarda en una carpeta del servidor, no en la base. Con Docker queda en un volumen; sin `CAD_DIRECTORIO` ni `PLANOS_DIRECTORIO` guarda en memoria y se pierde al reiniciar.
- El modelo de IA y Supabase necesitan internet. Las fotos y frases de los reportes se envían al proveedor de IA que elige la jefa de obra.
- Quién está en la obra se sabe porque la persona escribe "llegué" o porque alguien lo marca en Reportar. No hay conexión con un torniquete ni con un reloj control.
- Al revisar un trabajo terminado, el modelo mira solo la foto final. No la compara con la primera, y quien cierra es la jefa de obra.
- Nginx atiende por HTTP. En el servidor, el HTTPS lo pone Coolify; con el Docker Compose local no hay.
- El plano es una propuesta que debe validar un profesional.

## Cambiar el diagrama

Edita `arquitectura.svg` y vuelve a generar el PNG desde la raíz, después de `pnpm install`:

```powershell
node docs/generar-diagrama.mjs
```
