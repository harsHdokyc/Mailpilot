import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

const PROTECTED = ["/dashboard", "/settings", "/campaigns"];

export async function middleware(request: NextRequest) {
  const { response, signedIn } = await updateSession(request);
  const path = request.nextUrl.pathname;
  const needsAuth = PROTECTED.some((p) => path === p || path.startsWith(`${p}/`));

  let target: URL | null = null;
  if (needsAuth && !signedIn) {
    target = new URL("/login", request.url);
    target.searchParams.set("next", path);
  } else if (path === "/login" && signedIn) {
    target = new URL("/dashboard", request.url);
  }
  if (target) {
    const redirect = NextResponse.redirect(target);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c)); // keep refreshed tokens
    return redirect;
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
