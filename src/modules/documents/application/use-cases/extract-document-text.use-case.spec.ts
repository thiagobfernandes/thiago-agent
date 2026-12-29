import { crc32 } from 'node:zlib'
import { spawnSync } from 'node:child_process'
import { DocumentExtractionFailureEnum } from '../../domain/enums/document-extraction-failure.enum.js'
import { CommandLineDocumentTextExtractorAdapter } from '../../infrastructure/command-line.document-text-extractor.adapter.js'
import { DOCUMENT_MAX_BYTES, DOCUMENT_MAX_CHARS, ExtractDocumentTextUseCase } from './extract-document-text.use-case.js'

const hasTool = (tool: string, versionFlag: string) => !spawnSync(tool, [versionFlag]).error

function buildPdf(content: string): Buffer {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let pdf = '%PDF-1.4\n'
  const offsets = objects.map((object, index) => {
    const offset = pdf.length
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`
    return offset
  })
  const xref = pdf.length
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.map((offset) => String(offset).padStart(10, '0') + ' 00000 n \n').join('')}`
  return Buffer.from(`${pdf}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`)
}

// Zip mínimo sem compressão, só com word/document.xml.
function buildDocx(xml: string): Buffer {
  const name = Buffer.from('word/document.xml')
  const data = Buffer.from(xml)
  const common = Buffer.alloc(26)
  common.writeUInt16LE(20, 0)
  common.writeUInt32LE(crc32(data), 10)
  common.writeUInt32LE(data.length, 14)
  common.writeUInt32LE(data.length, 18)
  common.writeUInt16LE(name.length, 22)
  const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), common, name, data])
  const central = Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), common, Buffer.alloc(14), name])
  const end = Buffer.alloc(22)
  end.write('PK\x05\x06', 'latin1')
  end.writeUInt16LE(1, 8)
  end.writeUInt16LE(1, 10)
  end.writeUInt32LE(central.length, 12)
  end.writeUInt32LE(local.length, 16)
  return Buffer.concat([local, central, end])
}

describe('ExtractDocumentTextUseCase', () => {
  const useCase = new ExtractDocumentTextUseCase(new CommandLineDocumentTextExtractorAdapter())

  it.each(['plano.txt', 'PLANO.MD'])('should read %s as text', async (fileName) => {
    expect(await useCase.execute({ fileName, content: Buffer.from('  Semana 1: álgebra\n') })).toEqual({ fileName, text: 'Semana 1: álgebra' })
  })

  it.each([
    ['foto.png', Buffer.from('x'), DocumentExtractionFailureEnum.UNSUPPORTED],
    ['sem-extensao', Buffer.from('x'), DocumentExtractionFailureEnum.UNSUPPORTED],
    ['a.txt', Buffer.alloc(DOCUMENT_MAX_BYTES + 1, 'a'), DocumentExtractionFailureEnum.TOO_LARGE],
    ['a.txt', Buffer.alloc(DOCUMENT_MAX_CHARS + 1, 'a'), DocumentExtractionFailureEnum.TOO_LONG],
    ['a.txt', Buffer.from('  \n'), DocumentExtractionFailureEnum.NO_TEXT],
    ['a.txt', Buffer.from([0xff, 0xfe, 0x00]), DocumentExtractionFailureEnum.INVALID],
  ])('should refuse %s with the reason (case %#)', async (fileName, content, reason) => {
    await expect(useCase.execute({ fileName, content })).rejects.toMatchObject({ reason })
  })

  describe.skipIf(!hasTool('pdftotext', '-v'))('PDF', () => {
    it('should read the text of a real PDF', async () => {
      const { text } = await useCase.execute({ fileName: 'a.pdf', content: buildPdf('BT /F1 12 Tf 72 700 Td (Semana 1: Algebra) Tj ET') })
      expect(text).toBe('Semana 1: Algebra')
    })

    it.each([
      ['without text', buildPdf(''), DocumentExtractionFailureEnum.NO_TEXT],
      ['corrupted', Buffer.from('not a pdf'), DocumentExtractionFailureEnum.INVALID],
    ])('should refuse a PDF %s', async (_scenario, content, reason) => {
      await expect(useCase.execute({ fileName: 'a.pdf', content })).rejects.toMatchObject({ reason })
    })
  })

  describe.skipIf(!hasTool('unzip', '-v'))('DOCX', () => {
    it('should read paragraphs, tables and entities of a real DOCX', async () => {
      const cell = (text: string) => `<w:tc><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:tc>`
      const xml = `<w:document><w:body><w:p><w:r><w:t>Fase 1 &amp; 2</w:t></w:r></w:p><w:tbl><w:tr>${cell('Seg')}${cell('Álgebra')}</w:tr></w:tbl></w:body></w:document>`
      const { text } = await useCase.execute({ fileName: 'a.docx', content: buildDocx(xml) })
      expect(text).toBe('Fase 1 & 2\nSeg | Álgebra |')
    })

    it('should refuse a corrupted DOCX', async () => {
      await expect(useCase.execute({ fileName: 'a.docx', content: Buffer.from('nope') })).rejects.toMatchObject({
        reason: DocumentExtractionFailureEnum.INVALID,
      })
    })
  })
})
