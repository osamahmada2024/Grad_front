import type { Metadata, Viewport } from "next";
import { Cousine, Inter } from "next/font/google";
import "./globals.css";
import { AppProviders } from "@/components/providers/app-providers";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

const cousine = Cousine({
  variable: "--font-cousine",
  subsets: ["latin"],
  weight: ["400", "700"],
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#080d18" },
    { media: "(prefers-color-scheme: light)", color: "#f4f7fb" },
  ],
  width: "device-width",
  initialScale: 1,
  colorScheme: "dark light",
};

const SITE_DESCRIPTION =
  "Cyroxen Security Operations Console — real-time Tracee kernel telemetry, AI & Sigma rule triage, MITRE ATT&CK coverage, network topology, and enterprise MFA/session control.";

export const metadata: Metadata = {
  title: {
    default: "Cyroxen — Security Operations Console",
    template: "%s · Cyroxen",
  },
  description: SITE_DESCRIPTION,
  applicationName: "Cyroxen",
  keywords: [
    "Cyroxen",
    "SOC",
    "SIEM",
    "Threat Detection",
    "MITRE ATT&CK",
    "Tracee",
    "Security Operations",
  ],
  icons: {
    icon: [
      { url: "/icon.png", sizes: "64x64", type: "image/png" },
      { url: "/cyrexon-mark.png", sizes: "256x256", type: "image/png" },
    ],
    shortcut: "/icon.png",
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    siteName: "Cyroxen",
    title: "Cyroxen — Security Operations Console",
    description: SITE_DESCRIPTION,
    images: [
      {
        url: "/cyrexon-mark.png",
        width: 256,
        height: 256,
        alt: "Cyroxen — Security Operations Console",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: "Cyroxen — Security Operations Console",
    description: SITE_DESCRIPTION,
    images: ["/cyrexon-mark.png"],
  },
  robots: {
    index: false,
    follow: false,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="dark"
      className={`${inter.variable} ${cousine.variable} dark h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full bg-[var(--background)] text-[var(--text-primary)] font-sans antialiased">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
