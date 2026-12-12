import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { ThemeProvider } from "next-themes";
import { Footer, Header } from "@/components/chrome";
import { site } from "@/lib/site";
import { JsonLd } from "@/components/json-ld";
import { OG_IMAGE } from "@/lib/seo";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: "APIWatch: Open-Source Self-Hosted API Monitoring", template: `%s | ${site.name}` },
  description: site.definition,
  applicationName: site.name,
  keywords: site.keywords,
  authors: [{ name: "APIWatch contributors", url: site.repo }],
  creator: "APIWatch",
  category: "technology",
  icons: { icon: "/icon.svg" },
  alternates: { canonical: site.url },
  openGraph: { title: "APIWatch: Open-Source Self-Hosted API Monitoring", description: site.definition, url: site.url, siteName: site.name, type: "website", locale: "en_US", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", title: "APIWatch: Open-Source Self-Hosted API Monitoring", description: site.definition, images: [OG_IMAGE.url] },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
  verification: {
    google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || undefined,
    other: process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION ? { "msvalidate.01": process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION } : undefined,
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fcfcfd" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0d12" },
  ],
};

const SITE_LD = [
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${site.url}/#website`,
    name: site.name,
    url: site.url,
    description: site.definition,
    inLanguage: "en",
    publisher: { "@id": `${site.url}/#org` },
  },
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${site.url}/#org`,
    name: site.name,
    url: site.url,
    logo: `${site.url}/icon.svg`,
    sameAs: [site.repo],
  },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        <JsonLd data={SITE_LD} />
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <Header />
          <main>{children}</main>
          <Footer />
        </ThemeProvider>
      </body>
    </html>
  );
}
