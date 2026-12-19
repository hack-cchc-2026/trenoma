# DATOS · datos

Datos de partida, siempre ficticios: 2 empresas con un proyecto y una obra (construcción) cada una, sus usuarios, partidas, cuadrillas y recintos.

| Archivo | Qué trae |
|---|---|
| `seed.sql` | Todo lo anterior, para la base. Se corre después de `db/migrations` y se puede repetir |
| `planilla-los-aromos.csv` | Recintos de Edificio Los Aromos (Constructora Andes Sur) |
| `planilla-el-roble.csv` | Recintos de Condominio El Roble (Constructora Biobío Norte) |
| `planilla-casa-fzk.csv` | Recintos de Casa FZK, casa real de 2 pisos sacada del modelo IFC "AC20-FZK-Haus" del KIT (Andes Sur) |
| `casa-fzk.sql` | Proyecto y obra Casa FZK con partidas, cuadrillas y recintos. Va aparte del seed, se carga después: `psql "$DATABASE_URL" -f datos/casa-fzk.sql` |
| `demo/obra-en-marcha.sql` | Una obra en marcha: 16 hallazgos de Los Aromos en todos los estados, con sus decisiones y registro, y 2 de El Roble. Aparte del seed |

- **Los Aromos** usa las mismas personas, recintos y partidas que `@trenoma/contracts/ejemplos`.
- **El Roble** sirve para probar el aislamiento: repite a propósito el código de partida `3.2.1` y la "Cuadrilla Terminaciones". Si el agente los mezcla, se nota.
- El seed no trae hallazgos: se crean reportando desde la app o se cargan con `demo/obra-en-marcha.sql`.

## Cargar

- **Supabase:** pegar `seed.sql` en el SQL Editor.
- **Local:** lo carga el Postgres del compose, junto con `db/migrations`. Con `DATOS_DEMO=1` en el `.env` carga también la obra en marcha.
- **Obra en marcha en Supabase:** pegar `demo/obra-en-marcha.sql` en el SQL Editor, después del seed. **No se puede deshacer:** el registro no se borra nunca. Las fechas se calculan al cargarla, así que conviene hacerlo el mismo día de la prueba o la demo.

## Usuarios

`seed.sql` crea las filas de `usuario`, no las cuentas para entrar. Cada cuenta de Supabase Auth debe tener el mismo id que su fila.

## Generar el plano

```sh
pnpm --filter @trenoma/plano generar datos/planilla-los-aromos.csv plano.json
```

Si cambias los recintos, cámbialos en la planilla y en `seed.sql`.
