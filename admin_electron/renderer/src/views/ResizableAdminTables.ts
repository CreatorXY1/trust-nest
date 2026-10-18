const RESIZABLE_TABLE_SELECTOR = '.data-table, .bento-data-table, .bento-attestation-table';
const MIN_COLUMN_WIDTH = 64;

function setColumnWidth(table: HTMLTableElement, index: number, width: number): void {
  const header = table.querySelectorAll<HTMLTableCellElement>('thead th')[index];
  if (!header) return;
  header.style.width = `${width}px`;
  table.querySelectorAll<HTMLTableRowElement>('tbody tr').forEach((row) => {
    const cell = row.children[index] as HTMLTableCellElement | undefined;
    if (cell && !cell.hasAttribute('colspan')) cell.style.width = `${width}px`;
  });
}

function attachHandle(table: HTMLTableElement, header: HTMLTableCellElement, index: number): void {
  if (header.querySelector('.admin-column-resizer')) return;
  const handle = document.createElement('button');
  handle.type = 'button';
  handle.className = 'admin-column-resizer';
  handle.setAttribute('aria-label', `Resize ${header.textContent?.trim() || `column ${index + 1}`} column`);
  handle.title = 'Drag to resize column; use arrow keys for fine adjustment';
  handle.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const columns = table.querySelectorAll<HTMLTableCellElement>('thead th');
    const current = columns[index];
    const next = columns[index + 1];
    if (!current) return;
    const delta = (event.key === 'ArrowRight' ? 1 : -1) * (event.shiftKey ? 24 : 8);
    const currentWidth = current.getBoundingClientRect().width;
    if (!next) {
      table.style.tableLayout = 'fixed';
      table.style.width = `${Math.max(table.getBoundingClientRect().width + delta, MIN_COLUMN_WIDTH * columns.length)}px`;
      setColumnWidth(table, index, Math.max(MIN_COLUMN_WIDTH, currentWidth + delta));
      return;
    }
    const nextWidth = next.getBoundingClientRect().width;
    const applied = Math.max(MIN_COLUMN_WIDTH - currentWidth, Math.min(delta, nextWidth - MIN_COLUMN_WIDTH));
    table.style.tableLayout = 'fixed';
    columns.forEach((column, columnIndex) => setColumnWidth(table, columnIndex, column.getBoundingClientRect().width));
    setColumnWidth(table, index, currentWidth + applied);
    setColumnWidth(table, index + 1, nextWidth - applied);
  });

  handle.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    event.stopPropagation();
    const columns = table.querySelectorAll<HTMLTableCellElement>('thead th');
    const current = columns[index];
    const next = columns[index + 1];
    if (!current) return;
    const currentWidth = current.getBoundingClientRect().width;
    const nextWidth = next?.getBoundingClientRect().width ?? 0;
    const startX = event.clientX;
    const startTableWidth = table.getBoundingClientRect().width;
    const originalLayout = table.style.tableLayout;
    table.style.tableLayout = 'fixed';
    if (!table.style.width) table.style.width = `${startTableWidth}px`;
    columns.forEach((column, columnIndex) => setColumnWidth(table, columnIndex, column.getBoundingClientRect().width));
    handle.setPointerCapture(event.pointerId);
    handle.classList.add('is-dragging');

    const move = (moveEvent: PointerEvent) => {
      const requested = moveEvent.clientX - startX;
      if (next) {
        const applied = Math.max(MIN_COLUMN_WIDTH - currentWidth, Math.min(requested, nextWidth - MIN_COLUMN_WIDTH));
        setColumnWidth(table, index, currentWidth + applied);
        setColumnWidth(table, index + 1, nextWidth - applied);
      } else {
        const width = Math.max(MIN_COLUMN_WIDTH, currentWidth + requested);
        setColumnWidth(table, index, width);
        table.style.width = `${Math.max(startTableWidth + width - currentWidth, MIN_COLUMN_WIDTH * columns.length)}px`;
      }
    };
    const finish = () => {
      handle.classList.remove('is-dragging');
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', finish);
      handle.removeEventListener('pointercancel', finish);
      if (table.style.tableLayout === 'fixed' && !table.dataset.adminResized) {
        table.dataset.adminResized = 'true';
      }
      if (!table.dataset.adminResized) table.style.tableLayout = originalLayout;
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', finish, { once: true });
    handle.addEventListener('pointercancel', finish, { once: true });
  });

  header.appendChild(handle);
}

function enhanceTable(table: HTMLTableElement): void {
  const headers = table.querySelectorAll<HTMLTableCellElement>('thead th');
  if (!headers.length) return;
  table.classList.add('admin-table-resizable');
  headers.forEach((header, index) => attachHandle(table, header, index));
}

export function observeResizableAdminTables(root: HTMLElement): () => void {
  const enhanceWithin = (node: ParentNode) => {
    if (node instanceof HTMLTableElement && node.matches(RESIZABLE_TABLE_SELECTOR)) enhanceTable(node);
    node.querySelectorAll?.<HTMLTableElement>(RESIZABLE_TABLE_SELECTOR).forEach(enhanceTable);
  };
  enhanceWithin(root);
  const observer = new MutationObserver((records) => {
    records.forEach((record) => {
      const ownerTable = record.target instanceof HTMLElement ? record.target.closest('table') : null;
      if (ownerTable instanceof HTMLTableElement && ownerTable.matches(RESIZABLE_TABLE_SELECTOR)) enhanceTable(ownerTable);
      record.addedNodes.forEach((node) => {
        if (node instanceof HTMLElement) enhanceWithin(node);
      });
    });
  });
  observer.observe(root, { childList: true, subtree: true });
  return () => observer.disconnect();
}
