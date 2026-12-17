import { Navigate, Route, Routes } from 'react-router-dom'
import HomePage from '../features/auth/pages/HomePage.jsx'
import AppLayout from '../components/layout/AppLayout.jsx'
import DashboardPage from '../features/dashboard/DashboardPage.jsx'
import EquipmentListPage from '../features/equipment/pages/EquipmentListPage.jsx'
import EquipmentDetailPage from '../features/equipment/pages/EquipmentDetailPage.jsx'
import DeviceOperationsPage from '../features/device-operations/pages/DeviceOperationsPage.jsx'
import InventoryPage from '../features/inventory/pages/InventoryPage.jsx'
import InventoryDetailPage from '../features/inventory/pages/InventoryDetailPage.jsx'
import AuditLogsPage from '../features/audit/pages/AuditLogsPage.jsx'
import MaintenanceRequestsPage from '../features/requests/pages/MaintenanceRequestsPage.jsx'
import AiKnowledgePage from '../features/ai/pages/AiKnowledgePage.jsx'
import WorkforcePage from '../features/workforce/pages/WorkforcePage.jsx'
import EmployeeDetailPage from '../features/workforce/pages/EmployeeDetailPage.jsx'
import WorkOrdersPage from '../features/work-orders/pages/WorkOrdersPage.jsx'
import WorkOrderDetailPage from '../features/work-orders/pages/WorkOrderDetailPage.jsx'
import UsersPage from '../features/users/pages/UsersPage.jsx'
import UserDetailPage from '../features/users/pages/UserDetailPage.jsx'
import ReportsPage from '../features/reports/pages/ReportsPage.jsx'
import SettingsPage from '../features/settings/pages/SettingsPage.jsx'
import { navigationByRole, roles } from '../config/navigation.js'
import { useAuth } from '../hooks/useAuth.js'

const roleIdByCode = {
  ADMIN: 'admin',
  MANAGER: 'manager',
  EMPLOYEE: 'equipment-user',
  TECHNICIAN: 'technician',
}

const pageByPath = {
  equipment: EquipmentListPage,
  'device-operations': DeviceOperationsPage,
  inventory: InventoryPage,
  'ai-knowledge': AiKnowledgePage,
  requests: MaintenanceRequestsPage,
  'work-orders': WorkOrdersPage,
  workforce: WorkforcePage,
  users: UsersPage,
  reports: ReportsPage,
  audits: AuditLogsPage,
  settings: SettingsPage,
}

function ProtectedLayout({ role }) {
  const { user, isAuthenticated } = useAuth()
  if (!isAuthenticated) return <Navigate to="/" replace />

  const actualRoleId = roleIdByCode[user?.role?.code]
  if (!actualRoleId) return <Navigate to="/" replace />
  if (actualRoleId !== role.id) return <Navigate to={`/${actualRoleId}/dashboard`} replace />

  return <AppLayout role={role} />
}

function HomeRoute() {
  const { user, isAuthenticated } = useAuth()
  const roleId = roleIdByCode[user?.role?.code]
  return isAuthenticated && roleId
    ? <Navigate to={`/${roleId}/dashboard`} replace />
    : <HomePage />
}

function RoleRoutes() {
  return roles.map((role) => (
    <Route key={role.id} path={`/${role.id}`} element={<ProtectedLayout role={role} />}>
      <Route index element={<Navigate to="dashboard" replace />} />
      <Route path="dashboard" element={<DashboardPage role={role} />} />
      <Route path="equipment/:deviceId" element={<EquipmentDetailPage role={role} />} />
      <Route path="inventory/:itemId" element={<InventoryDetailPage role={role} />} />
      <Route path="work-orders/:taskId" element={<WorkOrderDetailPage role={role} />} />
      <Route path="users/:userId" element={<UserDetailPage role={role} />} />
      {role.id === 'admin' && <Route path="workforce/employees/:employeeId" element={<EmployeeDetailPage role={role} />} />}
      {navigationByRole[role.id]
        .filter((item) => item.path !== 'dashboard')
        .map((item) => {
          const Page = pageByPath[item.path]
          return <Route key={item.path} path={item.path} element={<Page role={role} />} />
        })}
    </Route>
  ))
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomeRoute />} />
      {RoleRoutes()}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
