// URLs vindas de feeds/descrições externas só são renderizadas como link
// quando http(s). Esquemas como javascript:/data: viram "#" — evita XSS
// por href em páginas da própria aplicação.
export function safeHttpUrl(rawUrl: string | null | undefined): string {
  if (!rawUrl) return "#";
  try {
    const url = new URL(rawUrl);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : "#";
  } catch {
    return "#";
  }
}
