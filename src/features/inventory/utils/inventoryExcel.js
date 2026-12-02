import ExcelJS from 'exceljs'

const workbookMimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

const importHeaderAliases = {
  code: ['ma_vat_tu', 'code'],
  name: ['ten_vat_tu', 'name'],
  manufacturerId: ['id_nha_san_xuat', 'manufacturer_id', 'manufacturerid'],
  supplierId: ['id_nha_cung_cap', 'supplier_id', 'supplierid'],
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
    { header: 'ID nhà sản xuất', key: 'manufacturerId', width: 20 },
    { header: 'ID nhà cung cấp', key: 'supplierId', width: 20 },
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
    ['Các trường bắt buộc: Mã vật tư, Tên vật tư, ID nhà sản xuất, ID nhà cung cấp, Đơn vị tính, Tồn tối thiểu.'],
    ['ID nhà sản xuất và ID nhà cung cấp phải là ID nguồn đã có trong kho.'],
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
    { header: 'ID nhà sản xuất', key: 'manufacturerId', width: 20 },
    { header: 'Nhà sản xuất', key: 'manufacturer', width: 28 },
    { header: 'ID nhà cung cấp', key: 'supplierId', width: 20 },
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
    manufacturerId: item.manufacturer?.id ?? '',
    manufacturer: item.manufacturer?.name ?? '',
    supplierId: item.supplier?.id ?? '',
    supplier: item.supplier?.name ?? '',
    unit: item.unit ?? '',
    stock: item.stock ?? 0,
    minimum: item.minimum,
    status: item.isLow ? 'Sắp hết' : 'Đủ hàng',
    description: item.description ?? '',
  }))

  await saveWorkbook(workbook, 'danh-sach-vat-tu.xlsx')
}

export async function readInventoryImport(file) {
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

  const requiredFields = ['code', 'name', 'manufacturerId', 'supplierId', 'unit', 'minimum']
  const missingFields = requiredFields.filter((field) => !columnIndexes[field])
  if (missingFields.length) {
    throw new Error('File thiếu cột bắt buộc. Hãy tải và sử dụng file mẫu nhập vật tư.')
  }

  const rows = []
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return
    const values = Object.fromEntries(
      Object.entries(columnIndexes).map(([field, columnIndex]) => [field, cellText(row, columnIndex)]),
    )
    if (Object.values(values).every((value) => !value)) return

    const manufacturerId = Number(values.manufacturerId)
    const supplierId = Number(values.supplierId)
    const minimum = Number(values.minimum)
    const errors = []
    if (!values.code) errors.push('thiếu mã vật tư')
    if (!values.name) errors.push('thiếu tên vật tư')
    if (!Number.isInteger(manufacturerId) || manufacturerId < 1) errors.push('ID nhà sản xuất phải là số nguyên dương')
    if (!Number.isInteger(supplierId) || supplierId < 1) errors.push('ID nhà cung cấp phải là số nguyên dương')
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
