/**
 * Refresca la sesión de Supabase y manda a /ingresar a quien entra a una zona
 * privada sin sesión. Los permisos finos se verifican en el servidor y en RLS.
 */
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PRIVATE_PREFIXES = [
  "/panel",
  "/pedidos",
  "/inventario",
  "/anuncios",
  "/admin",
  "/cuenta",
  "/pos",
  "/clientes",
  "/mayoreo/solicitud",
];

export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.next();

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const isPrivate = PRIVATE_PREFIXES.some(
    (p) => request.nextUrl.pathname === p || request.nextUrl.pathname.startsWith(`${p}/`),
  );

  if (isPrivate && !data?.claims) {
    const login = request.nextUrl.clone();
    login.pathname = "/ingresar";
    login.search = `?next=${encodeURIComponent(request.nextUrl.pathname + request.nextUrl.search)}`;
    return NextResponse.redirect(login);
  }
  return response;
}

export const config = {
  matcher: [
    "/panel/:path*",
    "/pedidos/:path*",
    "/inventario/:path*",
    "/anuncios/:path*",
    "/admin/:path*",
    "/cuenta/:path*",
    "/pos/:path*",
    "/clientes/:path*",
    "/mayoreo/solicitud",
    "/ingresar",
    "/registro",
  ],
};
