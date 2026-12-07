import mammoth from "mammoth/mammoth.browser.js";

export async function extractDocxText(data: ArrayBuffer): Promise<string> {
  const result = await mammoth.extractRawText({ arrayBuffer: data });
  return result.value.replace(/\r\n/g, "\n").trim();
}
