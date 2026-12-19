import { usuarios } from "@trenoma/contracts/ejemplos";
import { Button, Marca, ROL } from "@trenoma/ui";
import Link from "next/link";
import { redirect } from "next/navigation";
import { configSupabase, modoEjemplo } from "@/lib/entorno";
import { obtenerSesion } from "@/lib/sesion";
import { entrarDeEjemplo } from "./acciones";
import { FormularioLogin } from "./formulario";

export default async function Login() {
  if (await obtenerSesion()) redirect("/");
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6 px-4 py-10">
      <Marca />
      {modoEjemplo() ? (
        <>
          <div>
            <h1 className="text-3xl">Elige un rol</h1>
            <p className="mt-2">Modo de ejemplo: personas y obra ficticias.</p>
          </div>
          <form action={entrarDeEjemplo} className="flex flex-col gap-2">
            {Object.values(usuarios).map((u) => (
              <Button key={u.rol} type="submit" name="rol" value={u.rol} variant="secondary" size="terreno" className="justify-between">
                {ROL[u.rol]}
                <span className="text-sm font-normal text-muted-foreground">{u.nombre}</span>
              </Button>
            ))}
          </form>
        </>
      ) : configSupabase() ? (
        <>
          <h1 className="text-3xl">Entra a tu obra</h1>
          <FormularioLogin />
          <p className="text-sm text-muted-foreground">
            ¿Primera vez aquí?{" "}
            <Link href="/crear-cuenta" className="inline-flex min-h-11 items-center font-semibold text-foreground underline underline-offset-4">
              Crea una cuenta
            </Link>
          </p>
        </>
      ) : (
        <div>
          <h1 className="text-3xl">Falta configurar el acceso</h1>
          <p className="mt-2">Agrega SUPABASE_URL y SUPABASE_PUBLISHABLE_KEY al .env del servidor.</p>
        </div>
      )}
    </main>
  );
}
