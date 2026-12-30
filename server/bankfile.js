import ExcelJS from 'exceljs';

export const BANK_FIELDS = {
  account_no: 'Account number', account_name: 'Account name', amount: 'Net amount', reference: 'Batch reference',
  doctor: 'Doctor', tin: 'TIN', pay_date: 'Payment date', blank: 'Blank column',
};
export const DEFAULT_LAYOUT = {
  sheet: 'Sheet1', headings: true,
  columns: [
    { heading: 'Account Number', field: 'account_no' }, { heading: 'Account Name', field: 'account_name' },
    { heading: 'Amount', field: 'amount' }, { heading: 'Reference', field: 'reference' },
  ],
};

export async function buildBankFile(batch, payments, layout) {
  const book = new ExcelJS.Workbook();
  book.creator = 'Quick Accounts';
  const sheet = book.addWorksheet(layout.sheet);
  if (batch.status !== 'approved') sheet.addRow(['NOT APPROVED. DO NOT UPLOAD TO THE BANK']).font = { bold: true, color: { argb: 'FFC00000' } };
  if (layout.headings) sheet.addRow(layout.columns.map((c) => c.heading)).font = { bold: true };
  for (const p of payments) {
    const values = { ...p, amount: p.net / 100, reference: batch.code, pay_date: batch.pay_date, blank: '' };
    const row = sheet.addRow(layout.columns.map((c) => values[c.field] ?? ''));
    layout.columns.forEach((c, i) => { row.getCell(i + 1).numFmt = c.field === 'amount' ? '0.00' : '@'; });
  }
  layout.columns.forEach((c, i) => { sheet.getColumn(i + 1).width = /name|doctor/.test(c.field) ? 34 : 20; });
  return Buffer.from(await book.xlsx.writeBuffer());
}
