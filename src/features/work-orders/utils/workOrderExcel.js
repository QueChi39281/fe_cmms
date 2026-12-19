import ExcelJS from 'exceljs'

const workbookMimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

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

export async function downloadWorkOrdersExport(tasks) {
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('Task')
  sheet.columns = [
    { header: 'Mã Task', key: 'code', width: 18 },
    { header: 'Trạng thái', key: 'stage', width: 20 },
    { header: 'Tiêu đề', key: 'title', width: 32 },
    { header: 'Người tạo', key: 'creator', width: 28 },
    { header: 'Mã nhân viên người tạo', key: 'creatorCode', width: 24 },
    { header: 'Loại công việc', key: 'tag', width: 22 },
    { header: 'Thiết bị', key: 'device', width: 26 },
    { header: 'ID thiết bị', key: 'deviceId', width: 14 },
    { header: 'Yêu cầu sửa chữa', key: 'ticket', width: 36 },
    { header: 'ID yêu cầu sửa chữa', key: 'ticketId', width: 20 },
    { header: 'Lịch bắt đầu', key: 'scheduledStartAt', width: 22 },
    { header: 'Lịch kết thúc', key: 'scheduledEndAt', width: 22 },
    { header: 'Bắt đầu thực tế', key: 'actualStartAt', width: 22 },
    { header: 'Kết thúc thực tế', key: 'actualEndAt', width: 22 },
    { header: 'Ngày tạo', key: 'createdAt', width: 22 },
    { header: 'Cập nhật lần cuối', key: 'updatedAt', width: 22 },
    { header: 'Nội dung', key: 'content', width: 48 },
  ]
  sheet.getRow(1).font = { bold: true }
  sheet.views = [{ state: 'frozen', ySplit: 1 }]

  tasks.forEach((task) => sheet.addRow({
    ...task,
    scheduledStartAt: task.scheduledStartAt ? new Date(task.scheduledStartAt) : null,
    scheduledEndAt: task.scheduledEndAt ? new Date(task.scheduledEndAt) : null,
    actualStartAt: task.actualStartAt ? new Date(task.actualStartAt) : null,
    actualEndAt: task.actualEndAt ? new Date(task.actualEndAt) : null,
    createdAt: task.createdAt ? new Date(task.createdAt) : null,
    updatedAt: task.updatedAt ? new Date(task.updatedAt) : null,
  }))
  ;[
    'scheduledStartAt',
    'scheduledEndAt',
    'actualStartAt',
    'actualEndAt',
    'createdAt',
    'updatedAt',
  ].forEach((key) => {
    sheet.getColumn(key).numFmt = 'dd/mm/yyyy hh:mm'
  })
  sheet.autoFilter = { from: 'A1', to: `Q${Math.max(1, tasks.length + 1)}` }

  await saveWorkbook(workbook, 'danh-sach-task.xlsx')
}
