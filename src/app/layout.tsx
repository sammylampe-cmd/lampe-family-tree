import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Lampe & Lipton Family Tree",
  description: "The Lampe and Lipton family tree.",
  applicationName: "Family Tree",
  appleWebApp: {
    capable: true,
    title: "Family Tree",
    statusBarStyle: "default",
  },
  robots: {
    index: false,
    follow: false,
    googleBot: { index: false, follow: false },
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f2f7" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta name="robots" content="noindex, nofollow" />
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem("theme");if(t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`,
          }}
        />
        <meta name="mobile-web-app-capable" content="yes" />
        <link rel="manifest" href="/lampe-family-tree/manifest.webmanifest" />
        <link rel="icon" href="/lampe-family-tree/icons/icon-192.png" />
        <link rel="apple-touch-icon" href="/lampe-family-tree/icons/apple-touch-icon.png" />
      </head>
      <body>{children}</body>
    </html>
  );
}
