import "./globals.css";
import type { ReactNode } from "react";

export const metadata = {
  title: "Pharmacy Platform",
  description: "Patient intake and prescription tracking."
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <nav className="topnav">
            <a href="/">Home</a>
            <a href="/intake">Patient intake</a>
            <a href="/status">Status</a>
            <a href="/pharmacist">Pharmacist dashboard</a>
            <a href="/admin">Admin</a>
          </nav>
        </header>
        {children}
      </body>
    </html>
  );
}
