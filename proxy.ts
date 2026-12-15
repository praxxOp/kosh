import { NextResponse, type NextRequest } from "next/server";

/** The hackathon build lived under /dashboard/kosh; send old links to their new homes. */
const MOVED: Record<string, string> = {
  "/dashboard/kosh/policy": "/rules",
  "/dashboard/kosh/audit": "/activity",
  "/dashboard/kosh/broker": "/portfolio",
};

export function proxy(request: NextRequest) {
  return NextResponse.redirect(new URL(MOVED[request.nextUrl.pathname] ?? "/", request.url));
}

export const config = {
  matcher: ["/dashboard", "/dashboard/:path*"],
};
