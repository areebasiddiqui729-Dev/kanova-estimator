// Builds the customer-facing quote/invoice HTML. Shared by the phone (quotePdf.ts) and web (quotePdf.web.ts) versions.
import type { QuoteLine } from '@kanova/pricing';
import type { Business } from './business';
import { money, typeName } from './format';
import type { QuoteRow } from './quotes';

// A4 at 72 PPI.
export const A4 = { width: 595, height: 842 };

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const fmtDate = (d: Date) => d.toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });

function lineDescription(row: QuoteRow, line: QuoteLine): string {
  const surface = row.surfaces.find((s) => s.id === line.surfaceId);
  const name = typeName(line.type);
  const bothSides = surface?.sides === 2;
  if (line.pricing === 'per_unit' && surface?.unitCount) {
    const n = surface.unitCount;
    return `${name} — ${n} ${line.unit}${n === 1 ? '' : 's'}${bothSides ? ', inside and outside' : ''}`;
  }
  const qty = Math.round(line.quantity.expected * 10) / 10;
  return `${name} — ${qty} m²${bothSides ? ' (both sides)' : ''}`;
}

/** Invoices are due this many days after they are issued. */
export const INVOICE_DUE_DAYS = 14;

export type DocKind = 'quote' | 'invoice';

/** Customer-facing quote or invoice: firm figures (the expected values), no AI ranges or internal notes. */
export function quoteHtml(business: Business, row: QuoteRow, kind: DocKind = 'quote'): string {
  const q = row.quote;
  const invoice = kind === 'invoice';
  const created = new Date(row.created_at);
  const issued = invoice && row.invoiced_at ? new Date(row.invoiced_at) : created;
  const validUntil = new Date(created.getTime() + business.quote_valid_days * 86_400_000);
  const due = new Date(issued.getTime() + INVOICE_DUE_DAYS * 86_400_000);
  const contact = [business.phone, business.email, business.address].filter(Boolean).map((s) => esc(s!));
  const logo = business.logo?.startsWith('data:image/') ? `<img class="logo" src="${business.logo}">` : '';

  const lines = q.lines
    .map((l) => {
      const amount = l.pricing === 'hourly' ? l.labourCost.expected + l.consumablesCost.expected : l.fixedPrice.expected;
      return `<tr><td>${esc(lineDescription(row, l))}</td><td class="num">${money(amount)}</td></tr>`;
    })
    .join('');
  const callOut = q.callOutFee > 0 ? `<tr><td>Call-out fee</td><td class="num">${money(q.callOutFee)}</td></tr>` : '';
  const extras = (q.extras ?? []).map((e) => `<tr><td>${esc(e.label)}</td><td class="num">${money(e.amount)}</td></tr>`).join('');
  const discount = q.discount
    ? `<tr><td>Discount${q.discount.kind === 'percent' ? ` (${q.discount.value}%)` : ''}</td><td class="num">−${money(q.discount.amount.expected)}</td></tr>`
    : '';
  const minimum = q.minimumChargeApplied
    ? `<tr><td colspan="2" class="note">Minimum job charge applies.</td></tr>`
    : '';
  const customer = [row.customer_name, row.customer_phone, row.customer_email].filter(Boolean).map((s) => esc(s!));

  return `<!doctype html><html><head><meta charset="utf-8"><style>
  @page { margin: 36px; }
  body { font-family: -apple-system, Roboto, "Segoe UI", Arial, sans-serif; color: #14202b; font-size: 12px; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #0b6e99; padding-bottom: 12px; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  .muted { color: #5b6b7a; }
  .doc { text-align: right; }
  .doc h2 { font-size: 20px; color: #0b6e99; margin: 0 0 4px; letter-spacing: 1px; }
  .parties { display: flex; gap: 40px; margin: 18px 0; }
  .label { font-size: 10px; text-transform: uppercase; letter-spacing: .8px; color: #5b6b7a; margin-bottom: 3px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th { text-align: left; background: #f0f5f8; padding: 8px; font-size: 11px; }
  td { padding: 8px; border-bottom: 1px solid #e3e9ee; }
  .num { text-align: right; white-space: nowrap; }
  .totals { width: 260px; margin-left: auto; margin-top: 10px; }
  .totals td { border: 0; padding: 4px 8px; }
  .grand td { font-size: 15px; font-weight: 700; border-top: 2px solid #14202b; padding-top: 8px; }
  .note { color: #5b6b7a; font-size: 11px; border: 0; }
  .terms { margin-top: 28px; font-size: 11px; color: #5b6b7a; line-height: 1.5; }
  .brand { display: flex; gap: 14px; align-items: center; }
  .logo { max-height: 64px; max-width: 160px; }
</style></head><body>
  <div class="top">
    <div class="brand">${logo}<div>
      <h1>${esc(business.name)}</h1>
      ${business.abn ? `<div class="muted">ABN ${esc(business.abn)}</div>` : ''}
      <div class="muted">${contact.join(' · ')}</div>
    </div></div>
    <div class="doc">
      <h2>${invoice ? 'TAX INVOICE' : 'QUOTE'}</h2>
      <div>${invoice ? `Invoice No. ${row.invoice_number}` : `No. ${row.quote_number}`}</div>
      ${invoice ? `<div class="muted">For quote No. ${row.quote_number}</div>` : ''}
      <div class="muted">${fmtDate(issued)}</div>
    </div>
  </div>
  <div class="parties">
    <div><div class="label">${invoice ? 'Bill to' : 'Prepared for'}</div><div>${customer.length ? customer.join('<br>') : '—'}</div></div>
    <div><div class="label">Job</div><div>${esc(row.title)}</div></div>
    <div><div class="label">${invoice ? 'Payment due' : 'Valid until'}</div><div>${fmtDate(invoice ? due : validUntil)}</div></div>
  </div>
  <table>
    <tr><th>Description</th><th class="num">Amount (ex GST)</th></tr>
    ${lines}${callOut}${extras}${discount}${minimum}
  </table>
  <table class="totals">
    <tr><td>Subtotal</td><td class="num">${money(q.priceExTax.expected)}</td></tr>
    <tr><td>GST</td><td class="num">${money(q.tax.expected)}</td></tr>
    <tr class="grand"><td>Total</td><td class="num">${money(q.total.expected)}</td></tr>
  </table>
  <div class="terms">${
    invoice
      ? `Payment is due within ${INVOICE_DUE_DAYS} days, by ${fmtDate(due)}. Please quote invoice No. ${row.invoice_number} with your payment.<br>
    Thank you for your business${business.phone ? ` — call ${esc(business.phone)} with any questions` : ''}.`
      : `This quote is based on the photos provided. If the job on the day differs from what the photos show,
    we will confirm any change in price with you before starting.<br>
    Thank you for the opportunity to quote${business.phone ? ` — call ${esc(business.phone)} to book` : ''}.`
  }</div>
</body></html>`;
}
