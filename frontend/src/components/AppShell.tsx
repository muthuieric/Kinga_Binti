"use client";

import { usePathname } from "next/navigation";
import { HOME_PAGE } from "@/lib/pages";
import { AuthGate } from "./AuthGate";
import { MaaNotice, SiteHeader } from "./site-header";
import { FooterLine, SiteFooter } from "./SiteFooter";

/** Around every page. The home page lays out its own width and has the large footer. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const isHome = usePathname() === HOME_PAGE;
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip">
      <SiteHeader />
      <main className={isHome ? "flex-1" : "wide flex-1 pt-6 pb-16 sm:pt-10"}>
        <div className={isHome ? "wide pt-6 empty:hidden" : "contents"}>
          <MaaNotice />
        </div>
        <AuthGate>{children}</AuthGate>
      </main>
      {isHome ? <SiteFooter /> : <FooterLine />}
    </div>
  );
}
