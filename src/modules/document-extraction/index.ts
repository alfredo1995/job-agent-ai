import { extractDocxText } from "@/modules/document-extraction/docx";
import { extractPdfText } from "@/modules/document-extraction/pdf";

export const MAX_RESUME_SIZE_BYTES = 10 * 1024 * 1024;

export function validateResumeFile(file: File) {
  const name = file.name.toLowerCase();
  const mime = file.type.toLowerCase();

  const pdf =
    name.endsWith(".pdf") &&
    ["application/pdf", "application/x-pdf"].includes(mime);
  const docx =
    name.endsWith(".docx") &&
    [
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/zip",
      "application/octet-stream",
    ].includes(mime);

  if (!pdf && !docx) {
    throw new Error("Arquivo inválido. Envie um PDF ou DOCX.");
  }

  if (file.size === 0) {
    throw new Error("O arquivo está vazio.");
  }

  if (file.size > MAX_RESUME_SIZE_BYTES) {
    throw new Error("O arquivo excede o limite de 10 MB.");
  }

  return pdf ? "pdf" : "docx";
}

export async function extractResumeText(file: File): Promise<string> {
  const type = validateResumeFile(file);
  const data = await file.arrayBuffer();

  if (type === "pdf") {
    const signature = new TextDecoder().decode(data.slice(0, 5));
    if (!signature.startsWith("%PDF-")) {
      throw new Error("O arquivo PDF está ilegível ou possui conteúdo inválido.");
    }
    return extractPdfText(data);
  }

  const bytes = new Uint8Array(data.slice(0, 4));
  if (
    bytes[0] !== 0x50 ||
    bytes[1] !== 0x4b ||
    (bytes[2] !== 0x03 && bytes[2] !== 0x05 && bytes[2] !== 0x07)
  ) {
    throw new Error("O arquivo DOCX está ilegível ou possui conteúdo inválido.");
  }

  return extractDocxText(data);
}
