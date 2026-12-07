import { extractText, getDocumentProxy } from "unpdf";

export async function extractPdfText(data: ArrayBuffer): Promise<string> {
  const pdf = await getDocumentProxy(new Uint8Array(data), {
    maxImageSize: 16_777_216,
  });

  if (pdf.numPages > 100) {
    throw new Error("PDF excede o limite de 100 páginas.");
  }

  const result = await extractText(pdf, { mergePages: true });
  return result.text.replace(/\r\n/g, "\n").trim();
}
