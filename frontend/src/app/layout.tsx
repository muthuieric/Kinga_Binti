import type { Metadata, Viewport } from "next";

import "../styles.css";
import { AppShell } from "@/components/AppShell";
import { palette } from "@/shared/palette";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "Kinga Binti",
  description: "Community stories from Narok and Kajiado, recorded with consent to protect girls.",
  metadataBase: new URL("https://kingabinti.example.com"),
  openGraph: {
    type: "website",
    title: "Kinga Binti",
    description:
      "Community stories from Narok and Kajiado, recorded with consent to protect girls.",
  },
  twitter: {
    card: "summary_large_image",
  },
  icons: {
    icon: "/icon.svg",
    shortcut: "/icon.svg",
    apple: "/icon.svg",
  },
  manifest: "/manifest.json",
};

export const viewport: Viewport = { themeColor: palette.background };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
