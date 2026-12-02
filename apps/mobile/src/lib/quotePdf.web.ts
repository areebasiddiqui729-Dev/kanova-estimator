// Web version of quotePdf.ts. Browsers have no share sheet or app file cache, so the quote opens in the
// browser's print dialog, where it can be printed or saved as a PDF ("Save as PDF" / "Microsoft Print to PDF").
import type { Business } from './business';
import { quoteHtml, type DocKind } from './quoteHtml';
import type { QuoteRow } from './quotes';

export { INVOICE_DUE_DAYS, quoteHtml } from './quoteHtml';

export async function shareQuotePdf(business: Business, row: QuoteRow, kind: DocKind = 'quote'): Promise<void> {
  if (kind === 'invoice' && !row.invoice_number) throw new Error('Create the invoice first');

  // A hidden frame holds the document so the app page itself isn't printed.
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
  document.body.appendChild(frame);

  const win = frame.contentWindow;
  const doc = frame.contentDocument;
  if (!win || !doc) {
    frame.remove();
    throw new Error('Could not open the print view');
  }

  // The file name suggested when saving as PDF comes from the document title.
  const title = kind === 'invoice' ? `Invoice-${row.invoice_number}` : `Quote-${row.quote_number}`;
  doc.open();
  doc.write(quoteHtml(business, row, kind).replace('<head>', `<head><title>${title}</title>`));
  doc.close();

  // Wait for the logo (if any) to load before printing.
  await new Promise<void>((resolve) => {
    if (doc.readyState === 'complete') resolve();
    else win.addEventListener('load', () => resolve(), { once: true });
  });

  win.focus();
  win.print();
  // print() blocks until the dialog closes in most browsers; remove the frame afterwards.
  setTimeout(() => frame.remove(), 1000);
}
