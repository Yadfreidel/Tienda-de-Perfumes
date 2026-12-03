/**
 * Íconos de la app (PWA, favicon, Apple) generados a partir del logo que se
 * sube en el panel. Sin logo, dibuja el monograma "L7".
 */
import { ImageResponse } from "next/og";
import { getTheme } from "@/features/tienda/data";

const SIZES: Record<string, number> = { "64": 64, "180": 180, "192": 192, "512": 512, maskable: 512 };

export function generateStaticParams() {
  return Object.keys(SIZES).map((size) => ({ size }));
}

export async function GET(_req: Request, { params }: RouteContext<"/pwa-icon/[size]">) {
  const { size: key } = await params;
  const size = SIZES[key];
  if (!size) return new Response("No encontrado", { status: 404 });
  const theme = await getTheme();
  const maskable = key === "maskable";
  const inner = maskable ? Math.round(size * 0.72) : size;

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: theme.colors.background,
      }}
    >
      {theme.logo_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={theme.logo_url}
          width={inner}
          height={inner}
          alt=""
          style={{ borderRadius: maskable ? 0 : inner / 2, objectFit: "cover" }}
        />
      ) : (
        <div
          style={{
            width: inner,
            height: inner,
            borderRadius: inner / 2,
            border: `${Math.max(2, Math.round(inner / 40))}px solid ${theme.colors.primary}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: theme.colors.primary,
            fontSize: Math.round(inner * 0.42),
            fontFamily: "serif",
            letterSpacing: Math.round(inner * 0.02),
          }}
        >
          L7
        </div>
      )}
    </div>,
    {
      width: size,
      height: size,
      headers: { "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400" },
    },
  );
}
