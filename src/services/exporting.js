/**
 * Data export (BR E.4).
 *
 * Both formats take the same inputs: the column descriptions a table is
 * already using, and the rows currently on screen. That means an export always
 * matches what the person is looking at, filters and sort order included,
 * rather than quietly dumping the whole collection.
 */
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'

/** Applies a column's formatter so the export reads like the table does. */
function cellValue(row, column) {
  const raw = row[column.key]
  const value = column.format ? column.format(raw, row) : raw
  return value === null || value === undefined ? '' : String(value)
}

/**
 * Escapes one CSV field.
 *
 * Two separate problems are handled here.
 *
 * The first is ordinary CSV quoting: a field containing a comma, a quote or a
 * newline must be wrapped in quotes, and any quote inside it doubled.
 *
 * The second is formula injection. Excel and Sheets treat a cell beginning
 * with =, +, - or @ as a formula, so a contributor who names a resource
 * `=HYPERLINK("http://evil.example","Click")` would have that execute when a
 * coordinator opens the export. Prefixing with a single quote makes the
 * spreadsheet treat it as text. This is the same defence-at-the-boundary idea
 * as the XSS sanitising: the data is made safe for where it is going.
 */
function escapeCsv(value) {
  let text = String(value ?? '')

  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`

  if (/[",\n\r]/.test(text)) {
    text = `"${text.replace(/"/g, '""')}"`
  }

  return text
}

function timestamp() {
  const now = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)

  // Revoking immediately can cancel the download in some browsers, so the
  // object URL is released on the next tick instead.
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

export function toCsvText(rows, columns) {
  const header = columns.map((c) => escapeCsv(c.label)).join(',')
  const body = rows.map((row) => columns.map((c) => escapeCsv(cellValue(row, c))).join(','))
  return [header, ...body].join('\r\n')
}

export function exportCsv(rows, columns, name = 'export') {
  // The BOM makes Excel open UTF-8 correctly. Without it, accented characters
  // and the degree sign come out as mojibake on Windows.
  const blob = new Blob(['﻿', toCsvText(rows, columns)], {
    type: 'text/csv;charset=utf-8;'
  })
  download(blob, `${name}-${timestamp()}.csv`)
}

export function exportPdf(rows, columns, { name = 'export', title = 'Export', subtitle = '' } = {}) {
  // Landscape, because these tables are wider than they are tall.
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' })
  const pageWidth = pdf.internal.pageSize.getWidth()

  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(16)
  pdf.text(title, 40, 42)

  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(9)
  pdf.setTextColor(110)
  pdf.text(
    [subtitle, `${rows.length} ${rows.length === 1 ? 'row' : 'rows'}`, `Exported ${timestamp()}`]
      .filter(Boolean)
      .join('  ·  '),
    40,
    58
  )

  autoTable(pdf, {
    startY: 74,
    head: [columns.map((c) => c.label)],
    body: rows.map((row) => columns.map((c) => cellValue(row, c))),
    styles: { font: 'helvetica', fontSize: 8, cellPadding: 5, overflow: 'linebreak' },
    headStyles: { fillColor: [20, 35, 43], textColor: [241, 243, 239], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [245, 247, 244] },
    margin: { left: 40, right: 40, bottom: 40 },
    didDrawPage: (data) => {
      const page = pdf.getNumberOfPages()
      pdf.setFontSize(8)
      pdf.setTextColor(140)
      pdf.text('Climate Classroom', data.settings.margin.left, pdf.internal.pageSize.getHeight() - 20)
      pdf.text(
        `Page ${page}`,
        pageWidth - data.settings.margin.right,
        pdf.internal.pageSize.getHeight() - 20,
        { align: 'right' }
      )
    }
  })

  pdf.save(`${name}-${timestamp()}.pdf`)
}

/** Returns the PDF as a base64 string, for attaching to an email (BR D.2). */
export function pdfAsBase64(rows, columns, { title = 'Export', subtitle = '' } = {}) {
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' })

  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(16)
  pdf.text(title, 40, 42)

  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(9)
  pdf.setTextColor(110)
  pdf.text([subtitle, `${rows.length} rows`].filter(Boolean).join('  ·  '), 40, 58)

  autoTable(pdf, {
    startY: 74,
    head: [columns.map((c) => c.label)],
    body: rows.map((row) => columns.map((c) => cellValue(row, c))),
    styles: { font: 'helvetica', fontSize: 8, cellPadding: 5, overflow: 'linebreak' },
    headStyles: { fillColor: [20, 35, 43], textColor: [241, 243, 239], fontStyle: 'bold' },
    margin: { left: 40, right: 40, bottom: 40 }
  })

  // datauristring looks like "data:application/pdf;filename=...;base64,JVBER..."
  return pdf.output('datauristring').split('base64,')[1]
}
