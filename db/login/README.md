# DATOS · @trenoma/login

Login con Supabase Auth. El token lleva `empresa_id`, `rol` y `nombre` dentro de `app_metadata`, que la persona no puede editar: lo escriben las funciones de `db/migrations/0008_cuentas.sql` o la llave secreta del servidor.

## Proteger una ruta (AGENTE, PLANO, WEB en el servidor)

```ts
import { API } from "@trenoma/contracts";
import { crearAutorizador, ErrorSesion } from "@trenoma/login";

const autorizar = crearAutorizador(process.env.SUPABASE_URL!); // una vez, al partir

try {
  const token = await autorizar(req.headers.get("authorization"), API.decidir.roles);
  // token.empresa_id filtra todas las consultas
} catch (e) {
  if (e instanceof ErrorSesion) return Response.json(e.cuerpo, { status: e.status });
  throw e;
}
```

## Iniciar sesión (WEB)

```ts
const { data, error } = await supabase.auth.signInWithPassword({ email, password });
// Se envía a la API como: Authorization: Bearer ${data.session.access_token}
```

En el navegador, el rol sirve para elegir qué pantalla mostrar. El permiso lo decide siempre el servidor con `autorizar`.

## Leer la empresa y el rol en RLS (`db/`)

```sql
(select auth.jwt() -> 'app_metadata' ->> 'empresa_id')
(select auth.jwt() -> 'app_metadata' ->> 'rol')
```

## Cuentas: registro e invitaciones

- **Primera persona:** se registra en `/crear-cuenta`, crea su empresa y queda como jefa de obra que administra las cuentas. Puede partir con una copia de la obra ficticia del seed.
- **El resto:** quien administra crea un enlace en Ajustes → Equipo, con el rol ya elegido. Sirve para una persona y vence en 7 días.
- **Roles y accesos:** en la misma pantalla. Quitar el acceso o cambiar el rol vale de inmediato en la base, aunque el token siga vigente; las pantallas muestran el rol nuevo al volver a entrar.
- **Administrar las cuentas no da permiso para aprobar:** eso depende del rol de obra. Siempre queda al menos una persona que administra.

Para entrar a una empresa que ya existe en la base (por ejemplo, la del seed), se crea la primera invitación en el SQL Editor y se abre `/crear-cuenta?invitacion=<código>`:

```sql
select app.nueva_invitacion('aaaaaaaa-0000-4000-8000-000000000001', 'Carla', 'jefa_obra', true);
```

## Crear las cuentas del seed con un comando

Cada persona es una fila de la tabla `usuario` y una cuenta de Supabase Auth con el mismo id. El comando crea las cuentas de todas las filas, con su empresa y su rol:

```sh
pnpm --filter @trenoma/login crear-cuentas
```

Necesita en el `.env` de la raíz `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (nunca en el navegador) y `CLAVE_USUARIO`, la clave inicial de todas.

Para agregar a alguien, se agrega su fila y se corre de nuevo. A las cuentas que ya existen les actualiza empresa y rol, sin tocar su clave.

## Configurar Supabase

- **Claves de firma:** el proyecto debe usar claves asimétricas (ES256 o RS256). Se revisa en Settings → JWT Keys.
- **Registro público:** activado (Authentication → Sign In / Providers → Allow new users to sign up). Quien se registra sin invitación solo ve la empresa que crea.
- **Confirmar el correo:** el correo que trae Supabase solo envía a integrantes del proyecto y pocos por hora. Para la demo, desactivar Confirm email; para uso real, dejarlo activo y configurar un SMTP propio.
- **Site URL** (Authentication → URL Configuration): la dirección de la web, para que el enlace del correo vuelva a la app.
- Si cambias el rol o la empresa de alguien con el comando, vale en las pantallas desde que se renueva su token (1 hora por defecto).
