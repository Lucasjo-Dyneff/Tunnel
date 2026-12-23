import { PDFDocument } from 'pdf-lib';

/**
 * Fusionne les PDF des documents du contrat en un seul, dans l'ordre donné
 * (PdfMerger.php, qui appelle Ghostscript : ici pdf-lib, sans programme
 * externe à installer sur le serveur).
 */
export async function mergePdfs(documents: Buffer[]): Promise<Buffer> {
  const merged = await PDFDocument.create();
  for (const bytes of documents) {
    const source = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const pages = await merged.copyPages(source, source.getPageIndices());
    for (const page of pages) merged.addPage(page);
  }
  return Buffer.from(await merged.save());
}
