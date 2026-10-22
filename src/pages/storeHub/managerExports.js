const encoder = new TextEncoder();

function safeFilePart(value) {
  return String(value ?? 'home-essential-tools-portal')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'home-essential-tools-portal';
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvValue(value) {
  let text = String(value ?? '');
  if (/^[\s]*[=+@-]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function pdfText(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/([\\()])/g, '\\$1');
}

function buildPdf(lines) {
  const expanded = lines.flatMap((line) => {
    const text = String(line ?? '');
    if (!text) return [''];
    const parts = [];
    for (let start = 0; start < text.length; start += 86) parts.push(text.slice(start, start + 86));
    return parts;
  });
  const commands = ['BT', '/F1 18 Tf', '54 744 Td', `(${pdfText(expanded[0])}) Tj`, '/F1 10 Tf'];
  for (const line of expanded.slice(1, 31)) commands.push('0 -22 Td', `(${pdfText(line)}) Tj`);
  commands.push('ET');
  const stream = commands.join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${encoder.encode(stream).length} >>\nstream\n${stream}\nendstream`,
  ];
  let documentText = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(encoder.encode(documentText).length);
    documentText += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = encoder.encode(documentText).length;
  documentText += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.slice(1).forEach((offset) => {
    documentText += `${String(offset).padStart(10, '0')} 00000 n \n`;
  });
  documentText += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return encoder.encode(documentText);
}

function filenamePrefix(businessName) {
  return `${safeFilePart(businessName)}-${new Date().toISOString().slice(0, 10)}`;
}

export function downloadOverviewPdf({ businessName, verificationStatus, workforce, products, payoutOverview }) {
  const activeStaff = workforce.filter((worker) => worker.status === 'ACTIVE').length;
  const sellers = workforce.filter((worker) => worker.account_type === 'SELLER' && worker.status === 'ACTIVE').length;
  const delivery = workforce.filter((worker) => worker.account_type === 'DELIVERY_WORKER' && worker.status === 'ACTIVE').length;
  const pending = workforce.filter((worker) => worker.status === 'PENDING').length;
  const activeProducts = products.filter((product) => product.status === 'ACTIVE').length;
  const units = products.reduce((sum, product) => sum + (Number(product.stock_quantity) || 0), 0);
  const destination = payoutOverview?.activeDestination;
  const generatedAt = new Date().toLocaleString();
  const lines = [
    'Home Essential & Tools Portal Hub Manager - Overview Summary',
    `Business: ${businessName || 'Store Hub business'}`,
    `Generated: ${generatedAt}`,
    '',
    `Verification status: ${verificationStatus || 'Unknown'}`,
    `Active workforce: ${activeStaff} (Sellers ${sellers}; Delivery Workers ${delivery}; Pending ${pending})`,
    `Catalog: ${products.length} items; ${activeProducts} active; ${units} units in stock`,
    `Payout destination: ${destination ? `Configured (${destination.status || 'status unavailable'})` : 'Not configured'}`,
    '',
    'This summary contains operational counts only. Sensitive payout identifiers are excluded.',
  ];
  downloadBlob(new Blob([buildPdf(lines)], { type: 'application/pdf' }), `${filenamePrefix(businessName)}-overview.pdf`);
}

export function downloadCatalogCsv({ businessName, products }) {
  const rows = [
    ['Business SKU', 'Product Name', 'Category', 'Stock Quantity', 'Final Price', 'Status'],
    ...products.map((product) => [
      product.sku,
      product.name,
      product.category,
      product.stock_quantity ?? 0,
      product.final_price ?? '',
      product.status,
    ]),
  ];
  const csv = `\uFEFF${rows.map((row) => row.map(csvValue).join(',')).join('\r\n')}`;
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${filenamePrefix(businessName)}-catalog.csv`);
}
