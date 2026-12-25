"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { AuthProvider } from "@/lib/auth";
import { I18nProvider } from "@/lib/i18n";
import { OutboxSync } from "@/lib/outbox";
import { PrivacyProvider } from "@/lib/privacy";

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Cached data shows at once, then refreshes whenever a page is opened.
        staleTime: 0,
        retry: false,
        refetchOnWindowFocus: false,
        // The backend can be on localhost or the LAN, so try even when the browser says "offline".
        networkMode: "always",
      },
    },
  });
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(createQueryClient);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js")
      .catch((err) => console.warn("PWA ServiceWorker registration failed:", err));
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <AuthProvider>
          <OutboxSync />
          <PrivacyProvider>{children}</PrivacyProvider>
        </AuthProvider>
      </I18nProvider>
    </QueryClientProvider>
  );
}
