import { neutro, plano } from "@trenoma/ui/tokens";
import { ImageResponse } from "next/og";

const LADOS = ["180", "192", "512"];

export const dynamicParams = false;
export const generateStaticParams = () => LADOS.map((lado) => ({ lado }));

/** Ícono de la app en PNG, con la misma marca del Encabezado. Se genera al compilar. */
export async function GET(_: Request, { params }: { params: Promise<{ lado: string }> }) {
  const lado = Number((await params).lado);
  return new ImageResponse(
    (
      <svg viewBox="0 0 24 24" width={lado} height={lado}>
        <rect width="24" height="24" fill={plano.azul} />
        <path d="M6 17V8l6 5 6-5v9" fill="none" stroke={neutro.papel} strokeWidth="2" strokeLinejoin="round" />
      </svg>
    ),
    { width: lado, height: lado },
  );
}
