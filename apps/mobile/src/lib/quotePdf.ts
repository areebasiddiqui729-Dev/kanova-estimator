import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { Business } from './business';
import { A4, quoteHtml, type DocKind } from './quoteHtml';
import type { QuoteRow } from './quotes';

export { INVOICE_DUE_DAYS, quoteHtml } from './quoteHtml';

/** Renders the quote (or, once it has a number, its invoice) to PDF and opens the share sheet (SMS, WhatsApp, email...). */
export async function shareQuotePdf(business: Business, row: QuoteRow, kind: DocKind = 'quote'): Promise<void> {
  if (kind === 'invoice' && !row.invoice_number) throw new Error('Create the invoice first');
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device');
  const { base64 } = await Print.printToFileAsync({ html: quoteHtml(business, row, kind), ...A4, base64: true });
  if (!base64) throw new Error('PDF was not generated');

  // On Android the print module's output file sits outside this app's readable folders, so neither we
  // nor the share sheet can open it. Write the PDF bytes into our own cache instead — which also gives
  // the customer a sensible file name.
  const name = kind === 'invoice' ? `Invoice-${row.invoice_number}` : `Quote-${row.quote_number}`;
  const pdf = new File(Paths.cache, `${name}.pdf`);
  pdf.create({ overwrite: true });
  pdf.write(base64, { encoding: 'base64' });

  await Sharing.shareAsync(pdf.uri, {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf', // iOS: lets Mail, Messages and WhatsApp treat it as a PDF
    dialogTitle: kind === 'invoice' ? `Send invoice ${row.invoice_number}` : `Send quote ${row.quote_number}`,
  });
}
