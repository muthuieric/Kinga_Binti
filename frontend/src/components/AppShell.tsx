import Link from "next/link";
import { AccountMenu } from "./AccountMenu";
import { AuthGate } from "./AuthGate";
import { PendingBadge } from "./OutboxPanel";
import { LangSwitch, NavLinks, OnlineBadge } from "./site-header";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="top-0 z-40 sm:sticky border-b bg-background/90 backdrop-blur">
        <div className="shuka h-1.5" />
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-3 px-5 py-3 2xl:max-w-[96rem]">
          <Link href="/" className="flex shrink-0 items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-primary font-display text-lg text-primary-foreground shadow-xs">
              K
            </span>
            <span className="leading-tight">
              <span className="block font-display text-lg">Kinga Binti</span>
              <span className="hidden text-[11px] lg:block 2xl:hidden uppercase tracking-widest text-muted-foreground">
                Community Narrative Monitor
              </span>
            </span>
          </Link>
          <NavLinks
            className="ml-2 hidden flex-1 gap-0.5 2xl:flex"
            linkClass="py-1.5 transition hover:bg-muted hover:text-foreground"
          />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 sm:ml-auto">
            <PendingBadge />
            <OnlineBadge />
            <LangSwitch />
            <AccountMenu />
          </div>
        </div>
        <NavLinks
          className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 pb-2 2xl:hidden"
          linkClass="py-1"
        />
      </header>
      <main className="mx-auto max-w-7xl px-5 py-8">
        <AuthGate>{children}</AuthGate>
      </main>
      <footer className="border-t py-6 text-center text-xs text-muted-foreground">
        Narok & Kajiado Counties · Consent-first · Kenya DPA 2019 aligned · Research aid — human
        review required
      </footer>
    </div>
  );
}
