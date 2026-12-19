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
