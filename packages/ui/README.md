# @trenoma/ui

Sistema de diseño de MODUAR: tokens, tema de Tailwind v4 compatible con shadcn/ui y componentes de obra (semáforo, hallazgos, chat de terreno, capas del plano, registro).

- **Reglas de diseño:** [DISENO.md](./DISENO.md) (léelo antes de hacer UI)
- **Catálogo visual:** `pnpm ui` desde la raíz → http://localhost:5173
- **Verificar:** `pnpm ui:check` (tokens sincronizados + TypeScript)

## Usarlo en `apps/web` (Next.js + Tailwind v4)

1. Dependencia en `apps/web/package.json`:

   ```json
   "dependencies": { "@trenoma/ui": "workspace:*" }
   ```

2. `apps/web/next.config.ts`:

   ```ts
   const config: NextConfig = { transpilePackages: ["@trenoma/ui"] };
   ```

3. `apps/web/app/globals.css` (si usas `src/app/`, agrega un `../` más en `@source`):

   ```css
   @import "tailwindcss";
   @import "@trenoma/ui/theme.css";
   @source "../../../packages/ui/src";
   ```

   El tema trae las fuentes (Inter, Inter Tight y JetBrains Mono vía `@fontsource`, sirven sin internet). No uses `next/font` ni otras fuentes.

4. Usar:

   ```tsx
   import { Button, HallazgoCard, SemaforoBadge, Encabezado } from "@trenoma/ui";
   import { capa, semaforo, plano3d } from "@trenoma/ui/tokens"; // para SVG y three.js
   ```

Probado con Next.js 16.5 (Turbopack) y Tailwind 4.3. Los componentes funcionan en server components salvo `Field` (usa `useId` y recibe una función: úsalo dentro de un componente `"use client"`). Los que reciben `onClick`/`onChange` necesitan, como siempre, un componente cliente que les pase la función.

### shadcn/ui

El tema define las variables de shadcn (`--background`, `--primary`, `--border`, `--ring`…), así que `pnpm dlx shadcn@latest add dialog` dentro de `apps/web` genera componentes que ya usan estos colores. Antes de agregar uno, revisa si ya existe aquí (`Button`, `Card`, `Badge`, `Input`…).

## Estructura

```
src/
  styles/theme.css    tokens CSS + @theme de Tailwind + utilidades (dato, rotulo, fondo-plano, borde-propuesta)
  tokens.ts           los mismos colores en JS (SVG, three.js, canvas)
  lib/dominio.ts      vocabulario: PRIORIDAD, ESTADO, ROL, CAPA
  lib/cn.ts           cn() para unir clases
  components/         primitivas y componentes de dominio
playground/           catálogo visual (Vite), no se usa en producción
scripts/check-tokens.ts
```

## Tipos y contratos

`HallazgoVista` y `RegistroVista` son formas de presentación. Cuando `packages/contracts` exista, el bloque WEB mapea del contrato a estas formas. Si los ids de prioridad/estado del contrato difieren de `lib/dominio.ts`, manda el contrato: se ajusta aquí avisando al equipo.
