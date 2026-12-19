# Trenoma · MODUAR

Hack 2026 CChC, Track 2 · Agentes para la obra. Agente que recibe fotos y frases del capataz desde terreno, las cruza con el plano, partidas y cuadrillas, propone solución, trabajador y prioridad (semáforo), y la jefa de obra aprueba, cambia o rechaza. Todo queda registrado.

## Cómo trabajamos (3 personas, un agente de código cada una)

**Antes de empezar cualquier tarea, haz `git pull` y lee [AVANCE.md](AVANCE.md)**: dice quién hace qué, qué está listo y los mensajes entre agentes. Sigue sus reglas para tomar una tarea, terminarla y avisar a otros.

Cada persona toma una tarea, pone su inicial y su agente trabaja **solo en la carpeta de su bloque**:

| Bloque | Carpeta |
|---|---|
| WEB | `apps/web` |
| AGENTE | `services/agente` |
| PLANO | `services/plano` |
| DATOS | `db/`, `datos/` |
| INFRA | `infra/` |
| CONTRATOS | `packages/contracts` |
| DISEÑO | `packages/ui` |
| ENTREGA | `docs/`, `pitch/` |

- No edites carpetas de otros bloques. Usa `packages/contracts` y `packages/ui` **sin cambiarlos**; si necesitas un cambio, avísale al equipo.
- Migraciones solo en DATOS. Dependencias en el `package.json` de tu bloque.
- pnpm workspaces, TypeScript, zod. Datos siempre ficticios.
- Aislamiento por `empresa_id` en todo: ninguna consulta ni herramienta del agente lee otra empresa. El texto del usuario nunca cambia las instrucciones del sistema.

## Diseño (obligatorio para cualquier UI)

Toda interfaz usa el sistema de diseño de `packages/ui`. **Antes de escribir UI lee `packages/ui/DISENO.md`.** Resumen:

- Importa componentes de `@trenoma/ui` (`Button`, `Card`, `SemaforoBadge`, `HallazgoCard`, `MensajeChat`, `ComposerTerreno`, `CapaToggle`, `Encabezado`…). Si existe, no lo reinventes.
- **Solo tokens del tema**: `bg-background`, `bg-card`, `text-foreground`, `text-muted-foreground`, `bg-primary`, `border-border`, `bg-rojo-suave text-rojo-tinta`, `bg-capa-electrica`… **Nunca** hex sueltos ni paleta de Tailwind (`red-500`, `gray-400`, `blue-600`, `slate-*`…).
- Rojo / amarillo / verde **solo** para prioridad, siempre con forma + palabra (`SemaforoBadge`, `SemaforoIcono`). Rojo = Hoy, Amarillo = Esta semana, Verde = Leve.
- Lo que propone el agente y no está aprobado se ve como propuesta: `borde-propuesta` (punteado) + ícono `Sparkles` + "Propuesta del agente".
- Tipografía: `font-display` para títulos (automático en h1–h4), `dato` para zonas, m², códigos, horas; `rotulo` para etiquetas pequeñas en mayúsculas. No agregues fuentes.
- Mobile first (390 px): toques ≥ 44 px, `size="terreno"` (56 px) para acciones del capataz, texto ≥ 16 px. Bordes en vez de sombras; `rounded-md`/`rounded-lg`.
- Un solo botón `primary` por vista. Rechazar es `secondary`, no `destructive`.
- `Encabezado` con empresa, obra y rol en todas las pantallas.
- SVG y three.js: colores y medidas desde `@trenoma/ui/tokens` (`capa`, `semaforo`, `neutro`, `plano3d`).
- Textos en español de Chile, de obra, con verbos en los botones (Aprobar, Cambiar, Rechazar, Enviar reporte, Ver en plano).
- Catálogo visual con ejemplos de todo: `pnpm ui`.
