import path from "node:path";
import mammoth from "mammoth";
import { extractText } from "unpdf";

export const MAX_RESUME_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_EXTRACTED_CHARS = 40_000;

export class ResumeParseError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "ResumeParseError";
    this.statusCode = statusCode;
  }
}

function isPdfBuffer(buffer: Buffer): boolean {
  if (buffer.length < 5) return false;
  return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
}

function isZipBuffer(buffer: Buffer): boolean {
  if (buffer.length < 4) return false;
  // DOCX files are OpenXML ZIP archives starting with PK\x03\x04 (or empty/spanned PK headers).
  return (
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07) &&
    (buffer[3] === 0x04 || buffer[3] === 0x06 || buffer[3] === 0x08)
  );
}

function cleanExtractedText(raw: string): string {
  return raw
    .replace(/\u0000/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function extractResumeText(
  buffer: Buffer,
  originalName: string,
  mimeType: string
): Promise<string> {
  if (!buffer || buffer.length === 0) {
    throw new ResumeParseError("The uploaded resume file is empty. Please choose a PDF or DOCX file.", 400);
  }

  if (buffer.length > MAX_RESUME_BYTES) {
    throw new ResumeParseError("Resume file is too large. Please upload a file smaller than 5 MB.", 413);
  }

  const ext = path.extname(originalName || "").toLowerCase();
  const normalizedMime = (mimeType || "").toLowerCase();

  const looksLikePdf =
    ext === ".pdf" ||
    normalizedMime === "application/pdf";

  const looksLikeDocx =
    ext === ".docx" ||
    normalizedMime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

  if (!looksLikePdf && !looksLikeDocx) {
    throw new ResumeParseError("Unsupported file format. Please upload a PDF or DOCX resume.", 400);
  }

  let rawText = "";

  if (looksLikePdf) {
    if (!isPdfBuffer(buffer)) {
      throw new ResumeParseError(
        "This file doesn't appear to be a valid PDF. Please re-export or upload a valid PDF or DOCX file.",
        400
      );
    }

    try {
      const result = await extractText(new Uint8Array(buffer), { mergePages: true });
      rawText = typeof result.text === "string" ? result.text : "";
    } catch {
      throw new ResumeParseError(
        "We couldn't read this PDF file. Make sure it isn't password-protected or corrupted.",
        422
      );
    }
  } else {
    if (!isZipBuffer(buffer)) {
      throw new ResumeParseError(
        "This file doesn't appear to be a valid DOCX document. Older .doc files aren't supported — please save as .docx or .pdf.",
        400
      );
    }

    try {
      const result = await mammoth.extractRawText({ buffer });
      rawText = result.value || "";
    } catch {
      throw new ResumeParseError(
        "We couldn't read this DOCX file. Make sure it isn't password-protected or corrupted.",
        422
      );
    }
  }

  const cleaned = cleanExtractedText(rawText);
  if (cleaned.length < 30) {
    throw new ResumeParseError(
      "We couldn't find enough readable text in that resume. If it's a scanned image, please upload a text-based PDF or DOCX.",
      422
    );
  }

  return cleaned.length > MAX_EXTRACTED_CHARS
    ? cleaned.slice(0, MAX_EXTRACTED_CHARS)
    : cleaned;
}
