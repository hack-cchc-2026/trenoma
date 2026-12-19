# DATOS · @trenoma/login

Login con Supabase Auth. El token lleva `empresa_id`, `rol` y `nombre` dentro de `app_metadata`, que solo se edita con la llave secreta del servidor. No necesita tablas ni migraciones.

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

## Crear cuentas

Cada persona es una fila de la tabla `usuario` y una cuenta de Supabase Auth con el mismo id. El comando crea las cuentas de todas las filas, con su empresa y su rol:

```sh
pnpm --filter @trenoma/login crear-cuentas
```

Necesita en el `.env` de la raíz `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (nunca en el navegador) y `CLAVE_USUARIO`, la clave inicial de todas.

Para agregar a alguien, se agrega su fila y se corre de nuevo. A las cuentas que ya existen les actualiza empresa y rol, sin tocar su clave.

## Configurar Supabase

- **Claves de firma:** el proyecto debe usar claves asimétricas (ES256 o RS256). Se revisa en Settings → JWT Keys.
- **Registro público:** desactivado. Las cuentas se crean solo con el comando.
- Si cambias el rol o la empresa de alguien, vale desde que se renueva su token (1 hora por defecto).
