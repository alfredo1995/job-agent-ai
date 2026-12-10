import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // Links externos malformados (ex.: "/login**?utm_source=...") chegam com
  // asteriscos literais no path. Remove os "*" e redireciona para a rota limpa.
  if (pathname.includes("*")) {
    const cleaned = pathname.replace(/\*+/g, "").replace(/\/{2,}/g, "/") || "/";
    if (cleaned !== pathname) {
      return NextResponse.redirect(new URL(`${cleaned}${search}`, request.url), 307);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|.*\\..*).*)"],
};
