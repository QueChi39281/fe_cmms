import ExcelJS from 'exceljs'

const workbookMimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

const importHeaderAliases = {
  code: ['ma_thiet_bi', 'code'],
  categoryId: ['id_danh_muc', 'category_id', 'categoryid'],
  manufacturerId: ['id_nha_san_xuat', 'manufacturer_id', 'manufacturerid'],
  supplierId: ['id_nha_cung_cap', 'supplier_id', 'supplierid'],
  model: ['model'],
  serialNumber: ['so_serial', 'serial_number', 'serialnumber'],
  manufactureDate: ['ngay_san_xuat', 'manufacture_date', 'manufacturedate'],
  purchaseDate: ['ngay_mua', 'purchase_date', 'purchasedate'],
  purchasePrice: ['gia_mua', 'purchase_price', 'purchaseprice'],
  originalCost: ['nguyen_gia', 'original_cost', 'originalcost'],
  installLocation: ['vi_tri_lap_dat', 'install_location', 'installlocation'],
  specifications: ['thong_so_ky_thuat_json', 'specifications_json', 'specifications'],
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
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10)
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

function styleHeader(sheet) {
  sheet.getRow(1).font = { bold: true }
  sheet.views = [{ state: 'frozen', ySplit: 1 }]
}

function addInstructions(workbook) {
  const sheet = workbook.addWorksheet('HuongDan')
  sheet.addRows([
    ['Hướng dẫn nhập thiết bị'],
    ['Nhập dữ liệu ở sheet ThietBi, bắt đầu từ dòng 2. Không sửa tên các cột.'],
    ['Các trường bắt buộc: Mã thiết bị, ID danh mục, ID nhà sản xuất, ID nhà cung cấp.'],
    ['Các ID phải tồn tại. Ngày nhập theo định dạng YYYY-MM-DD; giá không âm, tối đa 2 chữ số thập phân.'],
    ['Thông số kỹ thuật nhập dưới dạng JSON object, ví dụ: {"ram":"16GB"}.'],
    ['Trạng thái và các trường hệ thống không được nhập; trạng thái thiết bị thay đổi bằng chức năng trên giao diện.'],
  ])
  sheet.getColumn(1).width = 110
  sheet.getRow(1).font = { bold: true, size: 14 }
}

export async function downloadEquipmentTemplate() {
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('ThietBi')
  sheet.columns = [
    { header: 'Mã thiết bị', key: 'code', width: 20 },
    { header: 'ID danh mục', key: 'categoryId', width: 16 },
    { header: 'ID nhà sản xuất', key: 'manufacturerId', width: 20 },
    { header: 'ID nhà cung cấp', key: 'supplierId', width: 20 },
    { header: 'Model', key: 'model', width: 24 },
    { header: 'Số serial', key: 'serialNumber', width: 24 },
    { header: 'Ngày sản xuất', key: 'manufactureDate', width: 18 },
    { header: 'Ngày mua', key: 'purchaseDate', width: 18 },
    { header: 'Giá mua', key: 'purchasePrice', width: 16 },
    { header: 'Nguyên giá', key: 'originalCost', width: 16 },
    { header: 'Vị trí lắp đặt', key: 'installLocation', width: 28 },
    { header: 'Thông số kỹ thuật JSON', key: 'specifications', width: 32 },
  ]
  styleHeader(sheet)
  addInstructions(workbook)
  await saveWorkbook(workbook, 'mau-nhap-thiet-bi.xlsx')
}

export async function downloadEquipmentExport(devices, stateLabels) {
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('ThietBi')
  sheet.columns = [
    { header: 'ID thiết bị', key: 'id', width: 14 },
    { header: 'Mã thiết bị', key: 'code', width: 20 },
    { header: 'ID danh mục', key: 'categoryId', width: 16 },
    { header: 'Danh mục', key: 'category', width: 24 },
    { header: 'ID nhà sản xuất', key: 'manufacturerId', width: 20 },
    { header: 'Nhà sản xuất', key: 'manufacturer', width: 24 },
    { header: 'ID nhà cung cấp', key: 'supplierId', width: 20 },
    { header: 'Nhà cung cấp', key: 'supplier', width: 24 },
    { header: 'Model', key: 'model', width: 24 },
    { header: 'Số serial', key: 'serialNumber', width: 24 },
    { header: 'Ngày sản xuất', key: 'manufactureDate', width: 18 },
    { header: 'Ngày mua', key: 'purchaseDate', width: 18 },
    { header: 'Giá mua', key: 'purchasePrice', width: 16 },
    { header: 'Nguyên giá', key: 'originalCost', width: 16 },
    { header: 'Vị trí lắp đặt', key: 'installLocation', width: 28 },
    { header: 'Trạng thái', key: 'state', width: 20 },
    { header: 'Thông số kỹ thuật JSON', key: 'specifications', width: 36 },
    { header: 'Bảo trì gần nhất', key: 'lastMaintenanceAt', width: 20 },
    { header: 'Ngày tạo', key: 'createdAt', width: 26 },
  ]
  styleHeader(sheet)
  devices.forEach((device) => sheet.addRow({
    id: device.id,
    code: device.code,
    categoryId: device.category?.id ?? '',
    category: device.category?.name ?? '',
    manufacturerId: device.manufacturer?.id ?? '',
    manufacturer: device.manufacturer?.name ?? '',
    supplierId: device.supplier?.id ?? '',
    supplier: device.supplier?.name ?? '',
    model: device.model ?? '',
    serialNumber: device.serialNumber ?? '',
    manufactureDate: device.manufactureDate ?? '',
    purchaseDate: device.purchaseDate ?? '',
    purchasePrice: device.purchasePrice ?? '',
    originalCost: device.originalCost ?? '',
    installLocation: device.installLocation ?? '',
    state: stateLabels[device.state] ?? device.state,
    specifications: device.specifications ? JSON.stringify(device.specifications) : '',
    lastMaintenanceAt: device.lastMaintenanceAt ?? '',
    createdAt: device.createdAt ?? '',
  }))
  await saveWorkbook(workbook, 'danh-sach-thiet-bi.xlsx')
}

export async function readEquipmentImport(file) {
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(await file.arrayBuffer())
  const sheet = workbook.getWorksheet('ThietBi') ?? workbook.worksheets[0]
  if (!sheet) throw new Error('File Excel không có trang tính để đọc.')

  const columnIndexes = {}
  sheet.getRow(1).eachCell((cell, columnIndex) => {
    const normalized = normalizeHeader(cell.value)
    Object.entries(importHeaderAliases).forEach(([field, aliases]) => {
      if (aliases.includes(normalized)) columnIndexes[field] = columnIndex
    })
  })

  const requiredFields = ['code', 'categoryId', 'manufacturerId', 'supplierId']
  if (requiredFields.some((field) => !columnIndexes[field])) {
    throw new Error('File thiếu cột bắt buộc. Hãy tải và sử dụng file mẫu nhập thiết bị.')
  }

  const rows = []
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return
    const values = Object.fromEntries(
      Object.entries(columnIndexes).map(([field, columnIndex]) => [field, cellText(row, columnIndex)]),
    )
    if (Object.values(values).every((value) => !value)) return

    const categoryId = Number(values.categoryId)
    const manufacturerId = Number(values.manufacturerId)
    const supplierId = Number(values.supplierId)
    const errors = []
    if (!values.code) errors.push('thiếu mã thiết bị')
    if (!Number.isInteger(categoryId) || categoryId < 1) errors.push('ID danh mục phải là số nguyên dương')
    if (!Number.isInteger(manufacturerId) || manufacturerId < 1) errors.push('ID nhà sản xuất phải là số nguyên dương')
    if (!Number.isInteger(supplierId) || supplierId < 1) errors.push('ID nhà cung cấp phải là số nguyên dương')

    const payload = { categoryId, manufacturerId, supplierId, code: values.code }
    for (const field of ['model', 'serialNumber', 'installLocation']) {
      if (values[field]) payload[field] = values[field]
    }

    for (const field of ['manufactureDate', 'purchaseDate']) {
      if (!values[field]) continue
      const validDate = /^\d{4}-\d{2}-\d{2}$/.test(values[field])
        && !Number.isNaN(new Date(`${values[field]}T00:00:00.000Z`).getTime())
        && new Date(`${values[field]}T00:00:00.000Z`).toISOString().slice(0, 10) === values[field]
      if (!validDate) errors.push(`${field === 'manufactureDate' ? 'ngày sản xuất' : 'ngày mua'} phải có định dạng YYYY-MM-DD`)
      else payload[field] = values[field]
    }

    for (const field of ['purchasePrice', 'originalCost']) {
      if (!values[field]) continue
      if (!/^\d{1,16}(?:\.\d{1,2})?$/.test(values[field])) {
        errors.push(`${field === 'purchasePrice' ? 'giá mua' : 'nguyên giá'} phải không âm, tối đa 2 chữ số thập phân`)
      } else {
        payload[field] = values[field]
      }
    }

    if (values.specifications) {
      try {
        const specifications = JSON.parse(values.specifications)
        if (!specifications || Array.isArray(specifications) || typeof specifications !== 'object') {
          errors.push('thông số kỹ thuật phải là JSON object')
        } else {
          payload.specifications = specifications
        }
      } catch {
        errors.push('thông số kỹ thuật phải là JSON hợp lệ')
      }
    }

    rows.push({ rowNumber, errors, payload })
  })

  if (!rows.length) throw new Error('File không có dòng thiết bị nào để nhập.')
  return rows
}
