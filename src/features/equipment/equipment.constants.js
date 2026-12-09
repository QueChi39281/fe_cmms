export const equipmentStates = {
  available: 'Sẵn sàng',
  in_use: 'Đang sử dụng',
  broken: 'Bị hỏng',
  under_maintenance: 'Đang bảo trì',
  awaiting_parts: 'Chờ linh kiện',
  testing: 'Đang kiểm tra',
  awaiting_disposed: 'Chờ thanh lý',
  disposed: 'Đã thanh lý',
}

export const equipmentStateOrder = Object.keys(equipmentStates)

export function equipmentStateSortValue(state) {
  const index = equipmentStateOrder.indexOf(state)
  return index < 0 ? equipmentStateOrder.length : index
}

export const stateTransitions = {
  available: ['in_use', 'broken', 'under_maintenance', 'awaiting_disposed', 'disposed'],
  in_use: ['available', 'broken', 'under_maintenance', 'awaiting_disposed'],
  broken: ['under_maintenance', 'awaiting_disposed'],
  under_maintenance: ['awaiting_parts', 'testing', 'awaiting_disposed', 'disposed'],
  awaiting_parts: ['under_maintenance', 'disposed'],
  testing: ['available', 'in_use', 'broken', 'awaiting_disposed', 'disposed'],
  awaiting_disposed: ['disposed'],
  disposed: [],
}
