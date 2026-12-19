# Trenoma

Repositorio del equipo **Trenoma** en el Hack 2026 CChC (18 al 20 de diciembre de 2026).

**Track:** Agentes para la obra

Quién hace qué y en qué va cada tarea: [AVANCE.md](AVANCE.md).

## Estructura

Una carpeta por bloque. Cada persona toma una tarea y trabaja solo en la carpeta de ese bloque, en su propia rama.

| Bloque | Carpeta | Paquete |
|---|---|---|
| WEB | [`apps/web`](apps/web) | `@trenoma/web` |
| AGENTE | [`services/agente`](services/agente) | `@trenoma/agente` |
| PLANO | [`services/plano`](services/plano) | `@trenoma/plano` |
| CONTRATOS | [`packages/contracts`](packages/contracts) | `@trenoma/contracts` |
| DISEÑO | [`packages/ui`](packages/ui) | `@trenoma/ui` |
| DATOS | [`db`](db), [`datos`](datos) | |
| INFRA | [`infra`](infra) | |
| ENTREGA | [`docs`](docs), [`pitch`](pitch) | |

## Empezar

Requiere Node 22.18 o superior.

```sh
corepack enable     # una vez, activa pnpm
pnpm install
pnpm check          # revisa tipos en todos los paquetes
pnpm ui             # catálogo del sistema de diseño
```

Para agregar una dependencia a tu bloque: `pnpm --filter @trenoma/web add <paquete>`. Las llaves van en `.env`, que no se sube al repo.
