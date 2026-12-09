import ExcelJS from 'exceljs'

const workbookMimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

const importHeaderAliases = {
  code: ['ma_vat_tu', 'code'],
  name: ['ten_vat_tu', 'name'],
  manufacturerId: ['id_nha_san_xuat', 'manufacturer_id', 'manufacturerid'],
  manufacturerCode: ['ma_nha_san_xuat', 'manufacturer_code', 'manufacturercode'],
  manufacturerName: ['ten_nha_san_xuat', 'nha_san_xuat', 'manufacturer_name', 'manufacturername'],
  supplierId: ['id_nha_cung_cap', 'supplier_id', 'supplierid'],
  supplierCode: ['ma_nha_cung_cap', 'supplier_code', 'suppliercode'],
  supplierName: ['ten_nha_cung_cap', 'nha_cung_cap', 'supplier_name', 'suppliername'],
  unit: ['don_vi_tinh', 'unit'],
  minimum: ['ton_toi_thieu', 'minimum', 'minimum_stock'],
  description: ['mo_ta', 'description'],
}

function normalizeHeader(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
}

function cellText(row, columnIndex) {
  let value = row.getCell(columnIndex).value
  if (value && typeof value === 'object') {
    if ('result' in value) value = value.result
    else if ('text' in value) value = value.text
    else if ('richText' in value) value = value.richText.map((part) => part.text).join('')
    else value = ''
  }
  return String(value ?? '').trim()
}

function saveWorkbook(workbook, fileName) {
  return workbook.xlsx.writeBuffer().then((content) => {
    const blob = new Blob([content], { type: workbookMimeType })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  })
}

export async function downloadInventoryTemplate() {
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('VatTu')
  sheet.columns = [
    { header: 'Mã vật tư', key: 'code', width: 20 },
    { header: 'Tên vật tư', key: 'name', width: 30 },
    { header: 'Mã nhà sản xuất', key: 'manufacturerCode', width: 20 },
    { header: 'Nhà sản xuất', key: 'manufacturerName', width: 28 },
    { header: 'Mã nhà cung cấp', key: 'supplierCode', width: 20 },
    { header: 'Nhà cung cấp', key: 'supplierName', width: 28 },
    { header: 'Đơn vị tính', key: 'unit', width: 18 },
    { header: 'Tồn tối thiểu', key: 'minimum', width: 18 },
    { header: 'Mô tả', key: 'description', width: 36 },
  ]
  sheet.getRow(1).font = { bold: true }
  sheet.views = [{ state: 'frozen', ySplit: 1 }]

  const instructions = workbook.addWorksheet('HuongDan')
  instructions.addRows([
    ['Hướng dẫn nhập vật tư'],
    ['Nhập dữ liệu ở sheet VatTu, bắt đầu từ dòng 2. Không sửa tên các cột.'],
    ['Các trường bắt buộc: Mã vật tư, Tên vật tư, Tên nhà sản xuất, Tên nhà cung cấp, Đơn vị tính, Tồn tối thiểu.'],
    ['Có thể điền thêm mã nhà sản xuất và mã nhà cung cấp để chọn đúng thông tin.'],
    ['Tồn kho không nhập từ file; số lượng tồn được cập nhật theo các phiếu nhập/xuất hiện có.'],
  ])
  instructions.getColumn(1).width = 110
  instructions.getRow(1).font = { bold: true, size: 14 }

  await saveWorkbook(workbook, 'mau-nhap-vat-tu.xlsx')
}

export async function downloadInventoryExport(items) {
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('VatTu')
  sheet.columns = [
    { header: 'Mã vật tư', key: 'code', width: 20 },
    { header: 'Tên vật tư', key: 'name', width: 30 },
    { header: 'Mã nhà sản xuất', key: 'manufacturerCode', width: 20 },
    { header: 'Nhà sản xuất', key: 'manufacturer', width: 28 },
    { header: 'Mã nhà cung cấp', key: 'supplierCode', width: 20 },
    { header: 'Nhà cung cấp', key: 'supplier', width: 28 },
    { header: 'Đơn vị tính', key: 'unit', width: 18 },
    { header: 'Tồn kho', key: 'stock', width: 14 },
    { header: 'Tồn tối thiểu', key: 'minimum', width: 18 },
    { header: 'Tình trạng', key: 'status', width: 16 },
    { header: 'Mô tả', key: 'description', width: 36 },
  ]
  sheet.getRow(1).font = { bold: true }
  sheet.views = [{ state: 'frozen', ySplit: 1 }]
  items.forEach((item) => sheet.addRow({
    code: item.code,
    name: item.name ?? '',
    manufacturerCode: item.manufacturer?.code ?? '',
    manufacturer: item.manufacturer?.name ?? '',
    supplierCode: item.supplier?.code ?? '',
    supplier: item.supplier?.name ?? '',
    unit: item.unit ?? '',
    stock: item.stock ?? 0,
    minimum: item.minimum,
    status: item.isLow ? 'Sắp hết' : 'Đủ hàng',
    description: item.description ?? '',
  }))

  await saveWorkbook(workbook, 'danh-sach-vat-tu.xlsx')
}

function resolveSourceId(sources, code, name, legacyId) {
  const parsedLegacyId = Number(legacyId)
  if (Number.isInteger(parsedLegacyId) && parsedLegacyId > 0) return parsedLegacyId
  const normalizedCode = String(code ?? '').trim().toLocaleLowerCase('vi')
  const normalizedName = String(name ?? '').trim().toLocaleLowerCase('vi')
  if (!normalizedCode && !normalizedName) return null
  const matches = sources.filter((source) => (
    (!normalizedCode || String(source.code ?? '').trim().toLocaleLowerCase('vi') === normalizedCode)
    && (!normalizedName || String(source.name ?? '').trim().toLocaleLowerCase('vi') === normalizedName)
  ))
  return matches.length === 1 ? Number(matches[0].id) : null
}

export async function readInventoryImport(file, sourceData = {}) {
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(await file.arrayBuffer())
  const sheet = workbook.getWorksheet('VatTu') ?? workbook.worksheets[0]
  if (!sheet) throw new Error('File Excel không có trang tính để đọc.')

  const columnIndexes = {}
  sheet.getRow(1).eachCell((cell, columnIndex) => {
    const normalized = normalizeHeader(cell.value)
    Object.entries(importHeaderAliases).forEach(([field, aliases]) => {
      if (aliases.includes(normalized)) columnIndexes[field] = columnIndex
    })
  })

  const hasManufacturerColumn = ['manufacturerId', 'manufacturerCode', 'manufacturerName'].some((field) => columnIndexes[field])
  const hasSupplierColumn = ['supplierId', 'supplierCode', 'supplierName'].some((field) => columnIndexes[field])
  const requiredFields = ['code', 'name', 'unit', 'minimum']
  if (requiredFields.some((field) => !columnIndexes[field]) || !hasManufacturerColumn || !hasSupplierColumn) {
    throw new Error('File thiếu cột bắt buộc. Hãy tải và sử dụng file mẫu nhập vật tư.')
  }

  const rows = []
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return
    const values = Object.fromEntries(
      Object.entries(columnIndexes).map(([field, columnIndex]) => [field, cellText(row, columnIndex)]),
    )
    if (Object.values(values).every((value) => !value)) return

    const manufacturerId = resolveSourceId(sourceData.manufacturers ?? [], values.manufacturerCode, values.manufacturerName, values.manufacturerId)
    const supplierId = resolveSourceId(sourceData.suppliers ?? [], values.supplierCode, values.supplierName, values.supplierId)
    const minimum = Number(values.minimum)
    const errors = []
    if (!values.code) errors.push('thiếu mã vật tư')
    if (!values.name) errors.push('thiếu tên vật tư')
    if (!manufacturerId) errors.push('không tìm thấy nhà sản xuất phù hợp')
    if (!supplierId) errors.push('không tìm thấy nhà cung cấp phù hợp')
    if (!values.unit) errors.push('thiếu đơn vị tính')
    if (!Number.isInteger(minimum) || minimum < 1) errors.push('tồn tối thiểu phải là số nguyên dương')

    rows.push({
      rowNumber,
      errors,
      payload: {
        manufacturerId,
        supplierId,
        name: values.name,
        code: values.code,
        unit: values.unit,
        description: values.description ?? '',
        minimum,
      },
    })
  })

  if (!rows.length) throw new Error('File không có dòng vật tư nào để nhập.')
  return rows
}
