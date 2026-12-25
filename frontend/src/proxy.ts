import { NextResponse, type NextRequest } from "next/server";
import { isPublic, loginPath } from "@/lib/pages";

/**
 * Sends visitors without a session to the login page before any page loads. The cookie only says
 * that there was a login; the API checks the real one on every request, and AuthGate handles
 * sessions that have ended since.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (isPublic(pathname) || request.cookies.has("kb_session")) return NextResponse.next();
  return NextResponse.redirect(new URL(loginPath(pathname + search), request.url));
}

export const config = {
  // Everything except the login page, Next.js internals and public files such as icon.svg.
  matcher: ["/((?!login$|_next/|.*\\.[a-z0-9]+$).*)"],
};
