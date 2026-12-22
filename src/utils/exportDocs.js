import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { formatDate, titleCase } from './format.js';

function money(val) {
  const n = Number(val) || 0;
  return `INR ${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function addBrandHeader(doc, enterprise, docTitle, refText) {
  const name = enterprise?.name || 'CashFlow FinServe Pvt. Ltd.';
  doc.setFillColor(18, 134, 102);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(name, 14, 13);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(enterprise?.tagline || 'Digital Loan & Finance Management', 14, 20);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text(docTitle, doc.internal.pageSize.getWidth() - 14, 13, { align: 'right' });
  if (refText) {
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text(refText, doc.internal.pageSize.getWidth() - 14, 20, { align: 'right' });
  }
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(8.5);
  const metaLine = [enterprise?.address, enterprise?.phone, enterprise?.email].filter(Boolean).join('  |  ');
  if (metaLine) doc.text(metaLine, 14, 35);
}

function addFooterSignature(doc, enterprise, startY) {
  const y = Math.min(Math.max(startY + 14, 220), 260);
  doc.setDrawColor(203, 213, 225);
  doc.line(14, y, 80, y);
  doc.line(130, y, 196, y);
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Customer Signature', 14, y + 5);
  doc.text(enterprise?.authorized_signatory || 'Authorized Signatory', 196, y + 5, {
    align: 'right',
  });
  doc.setFontSize(7.5);
  doc.text(
    enterprise?.receipt_footer || 'Computer-generated document from CashFlow LMS.',
    105,
    284,
    { align: 'center' }
  );
}

export function exportReceiptPDF(txn, enterprise) {
  const doc = new jsPDF();
  const isDisb = txn.txn_type === 'disbursement';
  addBrandHeader(
    doc,
    enterprise,
    isDisb ? 'DISBURSEMENT RECEIPT' : 'REPAYMENT RECEIPT',
    `Ref: ${txn.txn_code}`
  );

  autoTable(doc, {
    startY: 44,
    theme: 'grid',
    head: [['Customer & Loan Details', 'Transaction Information']],
    body: [
      [
        `Customer: ${txn.customer_name || '-'}\nID: ${txn.customer_code || '-'}\nMobile: ${txn.customer_mobile || '-'}\nLoan Ref: ${txn.loan_ref || '-'}`,
        `Transaction ID: ${txn.txn_code}\nDate: ${formatDate(txn.txn_date)}\nType: ${titleCase(txn.txn_type)}\nMethod: ${titleCase(txn.payment_method)}\nStatus: ${titleCase(txn.status)}`,
      ],
    ],
    headStyles: { fillColor: [15, 23, 42] },
    styles: { fontSize: 9, cellPadding: 4 },
  });

  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 8,
    theme: 'striped',
    head: [['Component', 'Amount']],
    body: [
      ['Principal Component', money(txn.principal_component)],
      ['Interest Component', money(txn.interest_component)],
      ['Fees / Charges', money(txn.fee_component)],
      ['Total Transaction Amount', money(txn.amount)],
      ['Remaining Loan Balance', money(txn.total_outstanding ?? 0)],
    ],
    headStyles: { fillColor: [18, 134, 102] },
    styles: { fontSize: 9.5, cellPadding: 3.5 },
  });

  if (txn.description) {
    doc.setFontSize(9);
    doc.text(`Remarks: ${txn.description}`, 14, doc.lastAutoTable.finalY + 10);
  }
  addFooterSignature(doc, enterprise, doc.lastAutoTable.finalY + 20);
  doc.save(`${txn.txn_code}-receipt.pdf`);
}

export function exportLoanAgreementPDF(loan, schedule, enterprise) {
  const doc = new jsPDF();
  addBrandHeader(doc, enterprise, 'LOAN AGREEMENT', `Loan Ref: ${loan.loan_ref}`);

  autoTable(doc, {
    startY: 42,
    theme: 'grid',
    head: [['Borrower Information', 'Loan Summary']],
    body: [
      [
        `Name: ${loan.customer_name}\nCustomer ID: ${loan.customer_code}\nMobile: ${loan.customer_mobile || '-'}\nAddress: ${loan.customer_address || '-'}`,
        `Principal: ${money(loan.principal_amount)}\nInterest Rate: ${loan.interest_rate}% (${titleCase(loan.interest_method)})\nDuration: ${loan.duration_value} ${loan.duration_unit}\nFrequency: ${titleCase(loan.repayment_frequency)}\nDisbursement: ${formatDate(loan.disbursement_date)}\nTotal Interest: ${money(loan.total_interest)}\nProcessing Fee: ${money(loan.processing_fee)}\nTotal Payable: ${money(loan.total_payable)}`,
      ],
    ],
    headStyles: { fillColor: [15, 23, 42] },
    styles: { fontSize: 8.5, cellPadding: 3.5 },
  });

  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 8,
    head: [['#', 'Due Date', 'Principal', 'Interest', 'Total Due', 'Status']],
    body: (schedule || []).map((s) => [
      s.installment_no,
      formatDate(s.due_date),
      money(s.principal_due),
      money(s.interest_due),
      money(s.total_due),
      titleCase(s.status),
    ]),
    headStyles: { fillColor: [18, 134, 102] },
    styles: { fontSize: 8, cellPadding: 2.5 },
  });

  const termsY = doc.lastAutoTable.finalY + 8;
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.text('Terms & Conditions:', 14, termsY);
  doc.setFont('helvetica', 'normal');
  const lines = doc.splitTextToSize(
    enterprise?.default_terms || loan.terms_text || 'Standard lending terms apply.',
    182
  );
  doc.text(lines, 14, termsY + 5);
  addFooterSignature(doc, enterprise, termsY + 25);
  doc.save(`${loan.loan_ref}-agreement.pdf`);
}

export function exportClosureCertificatePDF(loan, enterprise) {
  const doc = new jsPDF();
  addBrandHeader(doc, enterprise, 'LOAN CLOSURE CERTIFICATE', `Ref: ${loan.loan_ref}`);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text('NO DUES CERTIFICATE', 105, 58, { align: 'center' });
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  const text = `This is to certify that ${loan.customer_name} (Customer ID: ${loan.customer_code}) has fully repaid and settled Loan Account ${loan.loan_ref} for the principal amount of ${money(loan.principal_amount)} disbursed on ${formatDate(loan.disbursement_date)}.\n\nAs of ${formatDate(loan.closed_at || new Date().toISOString())}, the total paid amount stands at ${money(loan.total_paid)} and the outstanding balance is INR 0.00. There are no pending dues against this loan account.`;
  doc.text(doc.splitTextToSize(text, 180), 14, 72);
  addFooterSignature(doc, enterprise, 160);
  doc.save(`${loan.loan_ref}-closure-certificate.pdf`);
}

export function exportCustomerStatementPDF(customer, loans, transactions, enterprise) {
  const doc = new jsPDF();
  addBrandHeader(doc, enterprise, 'ACCOUNT STATEMENT', `ID: ${customer.customer_code}`);
  doc.setFontSize(10);
  doc.text(`Customer: ${customer.full_name}  |  Mobile: ${customer.mobile}`, 14, 44);
  autoTable(doc, {
    startY: 50,
    head: [['Loan Ref', 'Principal', 'Interest', 'Paid', 'Outstanding', 'Status']],
    body: (loans || []).map((l) => [
      l.loan_ref,
      money(l.principal_amount),
      money(l.total_interest),
      money(l.total_paid),
      money(l.total_outstanding),
      titleCase(l.status),
    ]),
    headStyles: { fillColor: [15, 23, 42] },
    styles: { fontSize: 8 },
  });
  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 8,
    head: [['Txn ID', 'Date', 'Loan', 'Type', 'Method', 'Amount', 'Status']],
    body: (transactions || []).map((t) => [
      t.txn_code,
      formatDate(t.txn_date),
      t.loan_ref,
      titleCase(t.txn_type),
      titleCase(t.payment_method),
      money(t.amount),
      titleCase(t.status),
    ]),
    headStyles: { fillColor: [18, 134, 102] },
    styles: { fontSize: 7.5 },
  });
  addFooterSignature(doc, enterprise, doc.lastAutoTable.finalY + 12);
  doc.save(`${customer.customer_code}-statement.pdf`);
}

export function exportReportPDF(report, enterprise) {
  const doc = new jsPDF({ orientation: 'landscape' });
  addBrandHeader(doc, enterprise, report.title.toUpperCase(), `Generated: ${formatDate(new Date().toISOString())}`);
  autoTable(doc, {
    startY: 42,
    head: [report.columns.map((c) => titleCase(c))],
    body: report.rows.map((r) => report.columns.map((c) => (r[c] ?? '').toString())),
    headStyles: { fillColor: [18, 134, 102] },
    styles: { fontSize: 7.5, cellPadding: 2.5 },
  });
  doc.save(`${report.type}-${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function exportReportExcel(report) {
  const ws = XLSX.utils.json_to_sheet(
    report.rows.map((r) => {
      const obj = {};
      for (const c of report.columns) obj[titleCase(c)] = r[c];
      return obj;
    })
  );
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Report');
  XLSX.writeFile(wb, `${report.type}-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportReportCSV(report) {
  const headers = report.columns.map((c) => `"${titleCase(c)}"`).join(',');
  const lines = report.rows.map((r) =>
    report.columns.map((c) => `"${String(r[c] ?? '').replace(/"/g, '""')}"`).join(',')
  );
  const csv = [headers, ...lines].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${report.type}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
