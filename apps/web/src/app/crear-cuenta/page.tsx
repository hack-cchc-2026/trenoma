import { Button, buttonVariants, Marca, ROL } from "@trenoma/ui";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { PUEDE } from "@/lib/cuentas/reglas";
import { COOKIE_INVITACION, sinAcceso, verInvitacion, type Invitacion } from "@/lib/cuentas/servidor";
import { configSupabase } from "@/lib/entorno";
import { obtenerSesion } from "@/lib/sesion";
import { crearSupabase } from "@/lib/supabase";
import { usarOtraCuenta } from "./acciones";
import { FormularioCuenta } from "./formulario";

// El enlace de invitación va en la dirección: que no salga hacia otros sitios.
export const metadata: Metadata = { title: "Crear cuenta · MODUAR", referrer: "no-referrer" };

/** 3.20: quien llega con un enlace se une a esa empresa; quien llega sin enlace crea la suya y la administra. */
export default async function CrearCuenta({ searchParams }: { searchParams: Promise<{ invitacion?: string | string[] }> }) {
  if (await obtenerSesion()) redirect("/");
  const pedida = (await searchParams).invitacion;
  const enlace = typeof pedida === "string" ? pedida : undefined;

  if (!configSupabase()) {
    return (
      <Marco titulo="Crear cuenta">
        <p>Este sitio está en modo de ejemplo: no se crean cuentas. Entra eligiendo un rol.</p>
        <Link href="/login" className={buttonVariants({ size: "terreno" })}>
          Elegir un rol
        </Link>
      </Marco>
    );
  }

  const { data } = await (await crearSupabase()).auth.getSession();
  if (data.session && (await sinAcceso(data.session.user.id))) {
    return (
      <Marco titulo="Tu cuenta no tiene acceso">
        <p>Pídele a quien administra las cuentas de tu empresa que lo revise. Si te lo acaban de devolver, vuelve a entrar.</p>
        <form action={usarOtraCuenta}>
          <Button type="submit" variant="secondary" size="terreno">
            Volver a entrar
          </Button>
        </form>
      </Marco>
    );
  }

  const codigo = enlace ?? (await cookies()).get(COOKIE_INVITACION)?.value;
  let invitacion: Invitacion | null = null;
  let falla = false;
  if (codigo) {
    try {
      invitacion = await verInvitacion(codigo);
    } catch {
      falla = true;
    }
  }
  if (falla || (enlace && !invitacion)) {
    return (
      <Marco titulo={falla ? "No se pudo abrir la invitación" : "Esta invitación ya no sirve"}>
        <p>{falla ? "Revisa la señal y vuelve a abrir el enlace." : "Venció, ya se usó o se anuló. Pídele un enlace nuevo a quien te invitó."}</p>
        <Link href="/login" className={buttonVariants({ variant: "secondary", size: "terreno" })}>
          Ya tengo cuenta
        </Link>
      </Marco>
    );
  }

  const correo = data.session?.user.email ?? null;
  return (
    <Marco titulo={invitacion ? `Únete a ${invitacion.empresa}` : correo ? "Crea tu empresa" : "Crea tu cuenta"}>
      <p>
        {invitacion ? (
          <>
            Entras como <strong>{ROL[invitacion.rol]}</strong>. {PUEDE[invitacion.rol]}
            {invitacion.administra && " También administras las cuentas."}
          </>
        ) : (
          "Tu empresa parte contigo: la administras, invitas a tu equipo y decides el rol de cada persona."
        )}
      </p>
      <FormularioCuenta invitacion={invitacion ? codigo! : null} correoAbierto={correo} />
      {correo ? (
        <form action={usarOtraCuenta} className="text-sm text-muted-foreground">
          Entraste como <span className="break-all">{correo}</span>.{" "}
          <button type="submit" className="min-h-11 font-semibold text-foreground underline underline-offset-4">
            Usar otra cuenta
          </button>
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">
          ¿Ya tienes cuenta?{" "}
          <Link href="/login" className="inline-flex min-h-11 items-center font-semibold text-foreground underline underline-offset-4">
            Entra aquí
          </Link>
        </p>
      )}
      {!invitacion && <p className="text-sm text-muted-foreground">¿Te invitaron? Abre de nuevo el enlace que te enviaron para entrar a esa empresa.</p>}
    </Marco>
  );
}

function Marco({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6 px-4 py-10">
      <Marca />
      <h1 className="text-3xl">{titulo}</h1>
      {children}
    </main>
  );
}
