import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Antibody · Mission Control",
  description: "An opt-in immune system for Gno.land realms: block, immunize, autopsy.",
};

const nav = [
  { href: "/", label: "Mission control" },
  { href: "/antibodies", label: "Antibodies" },
  { href: "/lab", label: "Attack Lab" },
  { href: "/adopt", label: "Adopt" },
  { href: "/about", label: "About" },
];

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable} font-sans antialiased`}>
        <header className="border-b border-line bg-panel">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
            <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
              <span aria-hidden className="grid h-6 w-6 place-items-center rounded bg-accent/15 text-accent">
                ✚
              </span>
              Antibody
            </Link>
            <nav className="flex flex-wrap gap-4 text-sm text-muted">
              {nav.map((n) => (
                <Link key={n.href} href={n.href} className="hover:text-fg">
                  {n.label}
                </Link>
              ))}
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
        <footer className="mx-auto max-w-7xl px-4 pb-8 text-xs text-muted">
          Demo and lab realms are TEST ONLY and intentionally vulnerable. Antibody is an independent project, not
          affiliated with Gno.land.
        </footer>
      </body>
    </html>
  );
}
