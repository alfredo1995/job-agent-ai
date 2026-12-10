"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Candidaturas" },
  { href: "/resume-dashboard", label: "Currículo" },
  { href: "/agent-config", label: "Preferências" },
  { href: "/opportunities", label: "Oportunidades" },
  { href: "/applications", label: "Histórico" },
];

export function AppNav() {
  const pathname = usePathname();
  return (
    <nav className="mb-6 flex flex-wrap items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2">
      <span className="mr-2 text-xs font-semibold uppercase tracking-[0.2em] text-sky-400">
        Job Agent AI
      </span>
      {LINKS.map((link) => {
        const active = pathname === link.href;
        return (
          <Link
            key={link.href}
            href={link.href}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
              active
                ? "bg-sky-500 text-slate-950"
                : "text-slate-300 hover:bg-slate-800 hover:text-slate-100"
            }`}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
