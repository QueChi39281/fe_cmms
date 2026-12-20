import {
  BarChart3,
  Bot,
  Boxes,
  ClipboardList,
  Cpu,
  History,
  LayoutDashboard,
  Settings,
  Users,
  Wrench,
  Clock3,
} from 'lucide-react'

export const roles = [
  { id: 'admin', label: 'Quản trị viên', initials: 'AD' },
  { id: 'manager', label: 'Quản lý', initials: 'QL' },
  { id: 'equipment-user', label: 'Người dùng thiết bị', initials: 'ND' },
  { id: 'technician', label: 'Kỹ thuật viên', initials: 'KT' },
]

export const navigationByRole = {
  admin: [
    { label: 'Tổng quan', path: 'dashboard', icon: LayoutDashboard },
    { label: 'Yêu cầu sửa chữa', path: 'requests', icon: Clock3 },
    { label: 'Task', path: 'work-orders', icon: ClipboardList },
    { label: 'Thiết bị', path: 'equipment', icon: Cpu },
    { label: 'Nghiệp vụ thiết bị', path: 'device-operations', icon: Wrench },
    { label: 'Vật tư', path: 'inventory', icon: Boxes },
    { label: 'Nhân sự & tổ chức', path: 'workforce', icon: Users },
    { label: 'Người dùng', path: 'users', icon: Users },
    { label: 'Báo cáo', path: 'reports', icon: BarChart3 },
    { label: 'Kho tri thức AI', path: 'ai-knowledge', icon: Bot },
    { label: 'Lịch sử thao tác', path: 'audits', icon: History },
    { label: 'Cài đặt cá nhân', path: 'settings', icon: Settings },
  ],
  manager: [
    { label: 'Tổng quan', path: 'dashboard', icon: LayoutDashboard },
    { label: 'Yêu cầu sửa chữa', path: 'requests', icon: Clock3 },
    { label: 'Task', path: 'work-orders', icon: ClipboardList },
    { label: 'Thiết bị', path: 'equipment', icon: Cpu },
    { label: 'Nghiệp vụ thiết bị', path: 'device-operations', icon: Wrench },
    { label: 'Vật tư', path: 'inventory', icon: Boxes },
    { label: 'Nhân sự & tổ chức', path: 'workforce', icon: Users },
    { label: 'Báo cáo', path: 'reports', icon: BarChart3 },
    { label: 'Kho tri thức AI', path: 'ai-knowledge', icon: Bot },
    { label: 'Cài đặt cá nhân', path: 'settings', icon: Settings },
  ],
  'equipment-user': [
    { label: 'Tổng quan', path: 'dashboard', icon: LayoutDashboard },
    { label: 'Yêu cầu của tôi', path: 'requests', icon: Clock3 },
    { label: 'Task', path: 'work-orders', icon: ClipboardList },
    { label: 'Nghiệp vụ thiết bị', path: 'device-operations', icon: Wrench },
    { label: 'Thiết bị của tôi', path: 'equipment', icon: Cpu },
    { label: 'Cài đặt cá nhân', path: 'settings', icon: Settings },
  ],
  technician: [
    { label: 'Tổng quan', path: 'dashboard', icon: LayoutDashboard },
    { label: 'Task', path: 'work-orders', icon: ClipboardList },
    { label: 'Nghiệp vụ thiết bị', path: 'device-operations', icon: Wrench },
    { label: 'Thiết bị', path: 'equipment', icon: Cpu },
    { label: 'Báo cáo', path: 'reports', icon: BarChart3 },
    { label: 'Kho tri thức AI', path: 'ai-knowledge', icon: Bot },
    { label: 'Cài đặt cá nhân', path: 'settings', icon: Settings },
  ],
}

export const dashboardData = {
  admin: {
    description: 'Đây là tình hình vận hành thiết bị của toàn hệ thống.',
  },
  manager: {
    description: 'Theo dõi tiến độ bảo trì và phân công công việc trong nhóm.',
  },
  'equipment-user': {
    description: 'Gửi yêu cầu sửa chữa và theo dõi tình trạng thiết bị của bạn.',
  },
  technician: {
    description: 'Danh sách công việc và lịch bảo trì được giao cho bạn.',
  },
}
