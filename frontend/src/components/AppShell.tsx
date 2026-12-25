import { T } from "@/lib/i18n";
import { AuthGate } from "./AuthGate";
import { MaaNotice, SiteHeader } from "./site-header";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-5 sm:py-8">
        <MaaNotice />
        <AuthGate>{children}</AuthGate>
      </main>
      <footer className="border-t px-4 py-6 text-center text-sm text-muted-foreground">
        <T k="footer" />
      </footer>
    </div>
  );
}
