import ExcelJS from 'exceljs'

const workbookMimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const allowedRoles = ['ADMIN', 'MANAGER', 'EMPLOYEE', 'TECHNICIAN']
const roleLabels = {
  ADMIN: 'Quản trị viên',
  MANAGER: 'Quản lý',
  EMPLOYEE: 'Người dùng thiết bị',
  TECHNICIAN: 'Kỹ thuật viên',
}

const importHeaderAliases = {
  username: ['ma_nhan_vien', 'employee_code', 'employeecode', 'ten_dang_nhap', 'username'],
  email: ['email'],
  roleCode: ['vai_tro', 'role', 'ma_vai_tro', 'role_code', 'rolecode'],
  fullname: ['ho_va_ten', 'fullname'],
  dob: ['ngay_sinh', 'dob'],
  phone: ['so_dien_thoai', 'phone'],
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
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10)
  if (value && typeof value === 'object') {
    if ('result' in value) value = value.result
    else if ('text' in value) value = value.text
    else if ('richText' in value) value = value.richText.map((part) => part.text).join('')
    else value = ''
  }
  return String(value ?? '').trim()
}

function importRoleCode(value) {
  const normalized = normalizeHeader(value)
  return allowedRoles.find((code) => code.toLowerCase() === normalized)
    ?? Object.entries(roleLabels).find(([, label]) => normalizeHeader(label) === normalized)?.[0]
    ?? ''
}

function normalizeImportDate(value) {
  const dateParts = String(value ?? '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (!dateParts) return String(value ?? '').trim()
  return `${dateParts[3]}-${dateParts[2].padStart(2, '0')}-${dateParts[1].padStart(2, '0')}`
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

export async function downloadUserTemplate() {
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('NguoiDung')
  sheet.columns = [
    { header: 'Mã nhân viên', key: 'username', width: 24 },
    { header: 'Email', key: 'email', width: 32 },
    { header: 'Vai trò', key: 'roleCode', width: 28 },
    { header: 'Họ và tên', key: 'fullname', width: 28 },
    { header: 'Ngày sinh', key: 'dob', width: 18 },
    { header: 'Số điện thoại', key: 'phone', width: 20 },
  ]
  sheet.getColumn('dob').numFmt = 'dd/mm/yyyy'
  sheet.dataValidations.add('C2:C1048576', {
    type: 'list',
    allowBlank: false,
    formulae: [`"${Object.values(roleLabels).join(',')}"`],
    showErrorMessage: true,
    errorTitle: 'Vai trò không hợp lệ',
    error: 'Hãy chọn một vai trò trong danh sách.',
  })
  styleHeader(sheet)

  const instructions = workbook.addWorksheet('HuongDan')
  instructions.addRows([
    ['Hướng dẫn nhập người dùng'],
    ['Nhập dữ liệu ở sheet NguoiDung, bắt đầu từ dòng 2. Không sửa tên các cột.'],
    ['Tất cả cột trong sheet NguoiDung đều bắt buộc. Hệ thống tự gán mật khẩu mặc định cho người dùng mới.'],
    ['Mã nhân viên dài 3-32 ký tự, chỉ gồm chữ, số, dấu gạch dưới và dấu chấm.'],
    ['Chọn vai trò trong danh sách thả xuống của cột Vai trò.'],
    ['Ngày sinh nhập theo định dạng ngày/tháng/năm (dd/mm/yyyy).'],
  ])
  instructions.getColumn(1).width = 110
  instructions.getRow(1).font = { bold: true, size: 14 }

  await saveWorkbook(workbook, 'mau-nhap-nguoi-dung.xlsx')
}

export async function downloadUserExport(users, roleLabels) {
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('NguoiDung')
  sheet.columns = [
    { header: 'Mã nhân viên', key: 'username', width: 24 },
    { header: 'Họ và tên', key: 'fullname', width: 28 },
    { header: 'Email', key: 'email', width: 32 },
    { header: 'Mã vai trò', key: 'roleCode', width: 18 },
    { header: 'Vai trò', key: 'roleName', width: 24 },
    { header: 'Ngày sinh', key: 'dob', width: 18 },
    { header: 'Số điện thoại', key: 'phone', width: 20 },
    { header: 'Trạng thái', key: 'status', width: 20 },
    { header: 'Ngày tạo', key: 'createdAt', width: 28 },
    { header: 'Cập nhật lần cuối', key: 'updatedAt', width: 28 },
  ]
  styleHeader(sheet)
  users.forEach((user) => sheet.addRow({
    username: user.username,
    fullname: user.fullname,
    email: user.email,
    roleCode: user.role?.code ?? '',
    roleName: roleLabels[user.role?.code] ?? user.role?.name ?? '',
    dob: user.dob ?? '',
    phone: user.phone ?? '',
    status: user.isActive ? 'Đang hoạt động' : 'Đã vô hiệu hóa',
    createdAt: user.createdAt ?? '',
    updatedAt: user.updatedAt ?? '',
  }))
  await saveWorkbook(workbook, 'danh-sach-nguoi-dung.xlsx')
}

export async function readUserImport(file) {
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(await file.arrayBuffer())
  const sheet = workbook.getWorksheet('NguoiDung') ?? workbook.worksheets[0]
  if (!sheet) throw new Error('File Excel không có trang tính để đọc.')

  const columnIndexes = {}
  sheet.getRow(1).eachCell((cell, columnIndex) => {
    const normalized = normalizeHeader(cell.value)
    Object.entries(importHeaderAliases).forEach(([field, aliases]) => {
      if (aliases.includes(normalized)) columnIndexes[field] = columnIndex
    })
  })

  const requiredFields = Object.keys(importHeaderAliases)
  if (requiredFields.some((field) => !columnIndexes[field])) {
    throw new Error('File thiếu cột bắt buộc. Hãy tải và sử dụng file mẫu người dùng.')
  }

  const rows = []
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return
    const values = Object.fromEntries(
      Object.entries(columnIndexes).map(([field, columnIndex]) => [field, cellText(row, columnIndex)]),
    )
    values.dob = normalizeImportDate(values.dob)
    const roleCode = importRoleCode(values.roleCode)
    if (Object.values(values).every((value) => !value)) return

    const errors = []
    if (!/^[a-zA-Z0-9_.]{3,32}$/.test(values.username)) errors.push('mã nhân viên phải dài 3-32 ký tự và chỉ gồm chữ, số, dấu _ hoặc .')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) errors.push('email không hợp lệ')
    if (!roleCode) errors.push('vai trò không hợp lệ')
    if (!values.fullname) errors.push('thiếu họ và tên')
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(values.dob)
      && !Number.isNaN(new Date(`${values.dob}T00:00:00.000Z`).getTime())
      && new Date(`${values.dob}T00:00:00.000Z`).toISOString().slice(0, 10) === values.dob
    if (!validDate) errors.push('ngày sinh phải có định dạng YYYY-MM-DD')
    if (!values.phone) errors.push('thiếu số điện thoại')

    rows.push({
      rowNumber,
      employeeCode: values.username,
      errors,
      payload: {
        username: values.username,
        email: values.email,
        roleCode,
        fullname: values.fullname,
        dob: values.dob,
        phone: values.phone,
      },
    })
  })

  if (!rows.length) throw new Error('File không có dòng người dùng nào để nhập.')
  return rows
}
