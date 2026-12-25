import { T } from "@/lib/i18n";
import { AuthGate } from "./AuthGate";
import { MaaNotice, SiteHeader } from "./site-header";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    // Room for the button that lies over the bottom of the public page.
    <div className="flex min-h-dvh flex-col has-[[data-leave]]:pb-20">
      <SiteHeader />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-10">
        <MaaNotice />
        <AuthGate>{children}</AuthGate>
      </main>
      <footer className="type-meta border-t px-6 py-6 text-center">
        <T k="footer" />
      </footer>
    </div>
  );
}
