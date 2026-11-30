import { NextRequest, NextResponse } from 'next/server'
import ExcelJS from 'exceljs'
import { auth } from '../../../../../auth'
import { canCurrentUserAccessRoute } from '@/lib/access/accessControl'
import { listStock, normalizeStockFilters } from '@/features/reports/stock/queries'

export async function GET(req: NextRequest) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!(await canCurrentUserAccessRoute('/reports/stock'))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  try {
    const params = req.nextUrl.searchParams
    const filters = normalizeStockFilters({
      search: params.get('search') ?? '',
      status: params.get('status') ?? '',
      make: params.get('make') ?? '',
      model: params.get('model') ?? '',
      variant: params.get('variant') ?? '',
      colour: params.get('colour') ?? '',
      fuelType: params.get('fuelType') ?? '',
      ownerType: params.get('ownerType') ?? '',
      ownerName: params.get('ownerName') ?? '',
      ownerMobile: params.get('ownerMobile') ?? '',
      registrationNo: params.get('registrationNo') ?? '',
    })
    const rows = await listStock(filters)
    const workbook = new ExcelJS.Workbook()
    const sheet = workbook.addWorksheet('Stock Report')
    sheet.mergeCells('A1:R1')
    sheet.getCell('A1').value = 'Stock Report'
    sheet.getCell('A1').font = { bold: true, size: 16, color: { argb: 'FFFFFFFF' } }
    sheet.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B2A6B' } }
    sheet.getCell('A2').value = `Filters: ${Object.entries(filters).filter(([, value]) => value && value !== 'All').map(([key, value]) => `${key}: ${value}`).join(' · ') || 'All records'}`
    const columns = [
      ['SKU', 'sku'], ['Vehicle', 'vehicle'], ['Year / Month', 'yearMonth'], ['Fuel', 'fuelType'],
      ['Color', 'colour'], ['Number of Owner', 'noOfOwners'], ['Registration number', 'registrationNo'],
      ['Tax', 'tax'], ['Kms Driven', 'kmsDriven'], ['Insurance', 'insuranceType'], ['Price', 'price'],
      ['Remarks', 'otherRemarks'], ['Internal remarks', 'internalComments'], ['Status', 'status'],
      ['Owned Type', 'ownedType'], ['Owner Name', 'ownedBy'], ['Owner Number', 'mobileNoOwnedBy'], ['Owner Email', 'emailIdOwnedBy'],
    ]
    sheet.columns = columns.map(([, key]) => ({ key, width: ['vehicle', 'otherRemarks', 'internalComments', 'emailIdOwnedBy'].includes(key) ? 32 : 20 }))
    const headerRow = sheet.getRow(4)
    headerRow.values = columns.map(([header]) => header)
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B2A6B' } }
    rows.forEach(row => sheet.addRow({
      ...row,
      vehicle: [row.carVariantMaster?.carMakeMaster?.make || row.makeLegacy, row.carVariantMaster?.carModelMaster?.model || row.modelLegacy, row.carVariantMaster?.variant || row.variantLegacy].filter(Boolean).join(' '),
      yearMonth: [row.year, row.month].filter(value => value !== null && value !== '').join(' / '),
      kmsDriven: row.kmsDriven ? Number(row.kmsDriven) : null,
      price: row.price ? Number(row.price) : null,
    }))
    sheet.getColumn('kmsDriven').numFmt = '#,##0'
    sheet.getColumn('price').numFmt = '₹#,##0'
    sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber >= 4) row.alignment = { vertical: 'top', wrapText: true }
    })
    sheet.autoFilter = 'A4:R4'
    sheet.views = [{ state: 'frozen', ySplit: 4 }]
    const buffer = await workbook.xlsx.writeBuffer()
    return new NextResponse(buffer, { headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="stock-report.xlsx"',
    } })
  } catch {
    return NextResponse.json({ error: 'Could not export stock report.' }, { status: 500 })
  }
}
