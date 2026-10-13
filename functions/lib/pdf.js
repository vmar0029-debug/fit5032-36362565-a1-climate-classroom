import PDFDocument from 'pdfkit'

/**
 * A one page "activity sheet" PDF for a resource, attached by the
 * emailResourcePdf function (BR D.2: email with an attachment). Built in
 * memory, never written to disk.
 */
export function resourceSheetPdf(resource, { appLink = '' } = {}) {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({ size: 'A4', margin: 56, info: { Title: resource.title, Author: 'Climate Classroom' } })
    const chunks = []
    pdf.on('data', (c) => chunks.push(c))
    pdf.on('end', () => resolve(Buffer.concat(chunks)))
    pdf.on('error', reject)

    const ink = '#14232b'
    const soft = '#3d5560'
    const faint = '#6c8189'
    const moss = '#2e6b4e'

    pdf.fillColor(moss).font('Helvetica-Bold').fontSize(9).text('CLIMATE CLASSROOM · ACTIVITY SHEET', { characterSpacing: 1 })
    pdf.moveDown(0.6)
    pdf.fillColor(faint).font('Helvetica').fontSize(10).text(String(resource.topic || '').toUpperCase(), { characterSpacing: 1 })
    pdf.moveDown(0.3)
    pdf.fillColor(ink).font('Helvetica-Bold').fontSize(22).text(String(resource.title || 'Untitled activity'))
    pdf.moveDown(0.8)

    const facts = [
      ['Year level', String(resource.level ?? '')],
      ['Time needed', `${resource.minutes ?? ''} minutes`],
      ['Shared by', String(resource.contributor || '')]
    ]
    const y = pdf.y
    facts.forEach(([label, value], i) => {
      const x = 56 + i * 160
      pdf.fillColor(faint).font('Helvetica').fontSize(8).text(label.toUpperCase(), x, y, { width: 150, characterSpacing: 0.8 })
      pdf.fillColor(ink).font('Helvetica').fontSize(12).text(value, x, y + 13, { width: 150 })
    })
    pdf.x = 56
    pdf.y = y + 44
    pdf.moveTo(56, pdf.y).lineTo(539, pdf.y).strokeColor('#d3dbd6').lineWidth(1).stroke()
    pdf.moveDown(1)

    pdf.fillColor(ink).font('Helvetica-Bold').fontSize(12).text('About this activity')
    pdf.moveDown(0.4)
    pdf.fillColor(soft).font('Helvetica').fontSize(11).text(String(resource.summary || ''), { lineGap: 3 })

    const questions = Array.isArray(resource.questions) ? resource.questions.filter(Boolean) : []
    if (questions.length) {
      pdf.moveDown(1.2)
      pdf.fillColor(ink).font('Helvetica-Bold').fontSize(12).text('Discussion questions')
      pdf.moveDown(0.4)
      questions.forEach((q, i) => {
        pdf.fillColor(soft).font('Helvetica').fontSize(11).text(`${i + 1}. ${q}`, { lineGap: 3 })
        pdf.moveDown(0.3)
      })
    }

    if (appLink) {
      pdf.moveDown(1.5)
      pdf.fillColor(faint).font('Helvetica').fontSize(9).text('Open it on Climate Classroom:')
      pdf.fillColor('#1f6f8b').fontSize(9).text(appLink, { link: appLink, underline: true })
    }

    pdf.end()
  })
}
