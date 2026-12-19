# WEB · @trenoma/web

App Next.js (App Router) + Tailwind: chat, visor del plano 2D y 3D, semáforo, aprobación y paneles por rol.

```sh
pnpm --filter @trenoma/web dev     # http://localhost:3000
pnpm --filter @trenoma/web check
```

Antes de escribir UI: [packages/ui/DISENO.md](../../packages/ui/DISENO.md).

## Pantallas

| Ruta | Quién entra | Qué falta |
|---|---|---|
| `/login` | Todos | — |
| `/reportar` | Capataz, prevencionista, jefa de obra | 1.5: chat con AI SDK y foto |
| `/aprobar` | Jefa de obra | 2.4: aprobar, cambiar o rechazar |
| `/plano` | Todos | 1.2, 1.7 y 2.3: visor 2D, 3D y semáforo |
| `/registro` | Todos | 2.5: registro de acciones |

Los roles salen de `API` en `@trenoma/contracts`, en `src/lib/secciones.ts`. Toda pantalla nueva dentro de `src/app/(obra)` parte con `const token = await exigirSeccion("/ruta")`: el layout no basta para protegerla.

## Acceso

- **Con Supabase:** `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY` en el `.env` de la raíz. Se entra con correo y clave.
- **Modo de ejemplo:** sin esas variables, en desarrollo se entra eligiendo un rol ficticio. En producción solo se activa con `MODO_EJEMPLO=1`.

## Plano 2D (tarea 1.2)

`/plano` dibuja el `Plano` de `@trenoma/contracts` en SVG, un piso a la vez, con capas que se prenden y apagan: arquitectura, estructura, eléctrica, sanitaria, clima y hallazgos. Los hallazgos abiertos (propuesto, aprobado, modificado) se ven con la forma del semáforo y pintan su recinto con la prioridad más urgente; los propuestos llevan borde punteado. Al tocar uno se ve su detalle. Si el plano no está validado dice "Propuesta · validar con profesional".

- **Modo de ejemplo:** muestra los planos de ejemplo, sin backend. Se cambia con `/plano?ejemplo=aromos|medidas|solo-m2` (botones arriba). `aromos` es el de contracts, con sus hallazgos; los otros dos son copias de `services/plano/ejemplos`.
- **Con Supabase:** el servidor pide `GET /api/plano?obra_id=` a PLANO con el token de la sesión. Necesita `PLANO_URL` en el `.env` (en local `http://localhost:4003`) y la obra en `/plano?obra=<id>` hasta que DATOS conecte la obra del usuario. Si falla, muestra un plano de ejemplo y lo dice. Los hallazgos llegan cuando exista `GET /api/hallazgos`.

Para la vista 3D (1.7): `<VisorPlano vista3d={(estado) => <Plano3D {...estado} />} />`. Con eso aparece el selector 2D / 3D, y la vista 3D recibe el mismo piso, capas, hallazgos y selección. Los cálculos que sirven para las dos están en `src/lib/plano/geometria.ts`, sin React.

| Archivo | Qué hace |
|---|---|
| `src/components/plano/visor-plano.tsx` | Visor: selector de piso, interruptores de capas, detalle del hallazgo y leyenda |
| `src/components/plano/plano-svg.tsx` | Lienzo SVG de un piso: 50 unidades por metro y barra de escala |
| `src/lib/plano/geometria.ts` | Centro de recintos, hallazgos por nivel, semáforo por zona, escala |
| `src/lib/plano/api.ts` | `pedirPlano`, con mensajes de error en español |
| `src/lib/plano/servidor.ts` | Elige qué plano mostrar según el modo |
| `test/geometria.test.ts` | Pruebas de los cálculos y de los planos de ejemplo |
