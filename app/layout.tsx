import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import Image from "next/image";
import Link from "next/link";
import { FlaskConical } from "lucide-react";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Podge", template: "%s · Podge" },
  description: "Your private library of saved Podge artifacts.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#111111" },
  ],
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <header className="topbar">
          <div className="bar-inner">
            <Link className="brand" href="/artifacts" translate="no">
              <Image src="/icon.svg" alt="" width={33} height={33} unoptimized />
              Podge
            </Link>
            <div className="sample">
              <strong>
                <FlaskConical size={14} /> Sample mode
              </strong>
              <p>Fictional data only. iMessage is not connected.</p>
            </div>
          </div>
        </header>
        <main id="main">{children}</main>
      </body>
    </html>
  );
}
