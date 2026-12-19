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
| `demo/refrescar-fechas.sql` | Corre las fechas de la obra en marcha a "ahora" (H-014 de hace 35 min, H-010 por vencer). Se corre la mañana de la demo |
| `demo/demo-limpia.sql` | Crea una empresa ficticia nueva y limpia para un ensayo o la demo: Los Aromos con su gente, asistencia de hoy, 2 hallazgos cerrados e invitaciones para la jefa y el capataz. Cada vez crea otra. Pasos en `docs/demo-final.md` |

- **Los Aromos** usa las mismas personas, recintos y partidas que `@trenoma/contracts/ejemplos`.
- **El Roble** sirve para probar el aislamiento: repite a propósito el código de partida `3.2.1` y la "Cuadrilla Terminaciones". Si el agente los mezcla, se nota.
- El seed no trae hallazgos: se crean reportando desde la app o se cargan con `demo/obra-en-marcha.sql`.

## Cargar

Orden: `db/migrations` → `seed.sql` → `casa-fzk.sql` → `demo/obra-en-marcha.sql` → `demo/refrescar-fechas.sql`.

- **Supabase:** pegar `seed.sql` en el SQL Editor. Repetirlo no cambia las filas que ya existen, salvo los recintos (código, nombre, piso y m²) y las fichas de trabajador vacías: así se corrigen los códigos viejos de Los Aromos (D-201 en el piso 2, P-301, ESC-3). Para revisar: `select codigo, nivel from public.recinto where obra_id = 'aaaaaaaa-0000-4000-8000-000000000002' order by id limit 3;` debe dar `D-101-E|1`, `D-101-B|1`, `D-102-D1|1`.
- `casa-fzk.sql` necesita el seed antes (usa la empresa Andes Sur).
- **Local:** lo carga el Postgres del compose, junto con `db/migrations`. Con `DATOS_DEMO=1` en el `.env` carga también la obra en marcha.
- **Obra en marcha en Supabase:** pegar `demo/obra-en-marcha.sql` en el SQL Editor, después del seed. **No se puede deshacer:** el registro no se borra nunca. Las fechas se calculan al cargarla y volver a pegarla no las mueve. Antes de cargarla, revisa que nadie haya usado los códigos H-001 a H-016 en Los Aromos (`select codigo from public.hallazgo where obra_id = 'aaaaaaaa-0000-4000-8000-000000000002' order by codigo;`): si están tomados, esos hallazgos se saltan sin aviso.
- **La mañana de la demo:** pegar `demo/refrescar-fechas.sql` en el SQL Editor. Corre los hallazgos de la carga y su registro para que los plazos calcen con el guion, y al final muestra cómo quedaron H-007, H-009, H-010 y H-014 (vencido, vencido, por vencer, a tiempo). Se puede repetir.

## Usuarios

`seed.sql` crea las filas de `usuario`, no las cuentas para entrar. Cada cuenta de Supabase Auth debe tener el mismo id que su fila.

## Generar el plano

```sh
pnpm --filter @trenoma/plano generar datos/planilla-los-aromos.csv plano.json
```

Si cambias los recintos, cámbialos en la planilla y en `seed.sql`.
