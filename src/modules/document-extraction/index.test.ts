import { strToU8, zipSync } from "fflate";
import { describe, expect, it, vi } from "vitest";
import { extractDocxText } from "@/modules/document-extraction/docx";
import { extractPdfText } from "@/modules/document-extraction/pdf";
import { extractResumeText, validateResumeFile } from "@/modules/document-extraction";

vi.setConfig({ testTimeout: 20_000 });

function buildPdf(text: string) {
  const escape = text.replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)");
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>\nendobj\n",
    "4 0 obj\n<< /Length 44 >>\nstream\nBT /F1 12 Tf 72 720 Td (" + escape + ") Tj ET\nendstream\nendobj\n",
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const object of objects) {
    offsets.push(pdf.length);
    pdf += object;
  }
  const xrefOffset = pdf.length;
  pdf += "xref\n0 6\n0000000000 65535 f \n";
  for (let index = 1; index <= 5; index += 1) {
    pdf += `${offsets[index].toString().padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new TextEncoder().encode(pdf).buffer;
}

describe("resume document extraction", () => {
  it("rechaza tipos y tamanhos invalidos", () => {
    const invalid = new File(["texto"], "curriculo.txt", { type: "text/plain" });
    expect(() => validateResumeFile(invalid)).toThrow("Arquivo inválido");
  });

  it("extrai texto real de um PDF sintetizado", async () => {
    const text = await extractPdfText(buildPdf("Maria Silva, desenvolvedora"));
    expect(text).toContain("Maria Silva");
  });

  it("extrai texto real de um DOCX sintetizado", async () => {
    const files = {
      "[Content_Types].xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`),
      "_rels/.rels": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`),
      "word/document.xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body><w:p><w:r><w:t>Joao Souza - Engenheiro de Software</w:t></w:r></w:p></w:body>
</w:document>`),
    };

    const data = zipSync(files).buffer;
    const text = await extractDocxText(data);
    expect(text).toContain("Joao Souza");
  });

  it("rejeita assinatura PDF inválida", async () => {
    const file = new File(["não é PDF"], "curriculo.pdf", { type: "application/pdf" });
    await expect(extractResumeText(file)).rejects.toThrow("PDF");
  });
});
