import * as XLSX from 'xlsx'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'

export function exportToExcel(filename, rows, sheetName = 'Report') {
  const safeRows = Array.isArray(rows) && rows.length > 0 ? rows : [{ Info: 'No records found' }]
  const ws = XLSX.utils.json_to_sheet(safeRows)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31))
  const finalName = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`
  XLSX.writeFile(wb, finalName)
}

export function exportToPdf({ title, subtitle = '', columns = [], rows = [], filename = '' }) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' })
  doc.setFontSize(15)
  doc.setTextColor(27, 122, 47)
  doc.text(String(title || 'Vertexia POS Report'), 40, 42)

  doc.setFontSize(9.5)
  doc.setTextColor(100, 116, 139)
  const meta = [subtitle, `Generated ${new Date().toLocaleString()}`].filter(Boolean).join(' • ')
  doc.text(meta, 40, 58)

  const head = [columns.map((c) => c.label)]
  const body =
    rows.length > 0
      ? rows.map((r) => columns.map((c) => String(r[c.key] ?? '')))
      : [[`No records found`, ...columns.slice(1).map(() => '')]]

  autoTable(doc, {
    startY: 72,
    head,
    body,
    styles: { fontSize: 9, cellPadding: 6 },
    headStyles: { fillColor: [27, 122, 47], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [244, 247, 245] },
  })

  const outName =
    filename ||
    `${String(title || 'report')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')}.pdf`
  doc.save(outName.endsWith('.pdf') ? outName : `${outName}.pdf`)
}
