import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Public pages (/p, /r) and APIs do not need the session refresh.
  matcher: ["/dashboard/:path*", "/login", "/auth/:path*"],
};
