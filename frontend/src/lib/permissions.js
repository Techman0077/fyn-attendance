export const PERMISSION_GROUPS = [
  {
    module: 'Dashboard',
    items: [{ key: 'dashboard.view', label: 'View Dashboard' }],
  },
  {
    module: 'Employees',
    items: [
      { key: 'employees.view', label: 'View Employees' },
      { key: 'employees.add', label: 'Add Employees' },
      { key: 'employees.edit', label: 'Edit Employees' },
      { key: 'employees.delete', label: 'Delete Employees' },
    ],
  },
  {
    module: 'Attendance',
    items: [
      { key: 'attendance.view', label: 'View Attendance' },
      { key: 'attendance.add', label: 'Add Attendance' },
      { key: 'attendance.edit', label: 'Edit Attendance' },
      { key: 'attendance.delete', label: 'Delete Attendance' },
      { key: 'attendance.previous_date', label: 'Previous Date Attendance Access' },
      { key: 'holidays.view', label: 'View Government Holidays' },
      { key: 'holidays.manage', label: 'Manage Government Holidays' },
    ],
  },
  {
    module: 'Calendar',
    items: [{ key: 'calendar.view', label: 'View Calendar' }],
  },
  {
    module: 'Reports',
    items: [
      { key: 'reports.view', label: 'View Reports' },
      { key: 'reports.pdf', label: 'Download PDF' },
      { key: 'reports.excel', label: 'Download Excel' },
    ],
  },
  {
    module: 'ID Cards',
    items: [
      { key: 'idcards.view', label: 'View ID Cards' },
      { key: 'idcards.download', label: 'Download ID Card PDF' },
      { key: 'idcards.print', label: 'Print ID Cards' },
    ],
  },
  {
    module: 'Customer Details',
    items: [
      { key: 'company.view', label: 'View Customer Details' },
      { key: 'company.edit', label: 'Edit Customer Details' },
    ],
  },
  {
    module: 'Super Admin Panel',
    items: [
      { key: 'superadmin.access', label: 'Super Admin Panel & Audit Logs' },
      { key: 'users.view', label: 'User Management: View' },
      { key: 'users.create', label: 'User Management: Create' },
      { key: 'users.edit', label: 'User Management: Edit & Reset Password' },
      { key: 'users.delete', label: 'User Management: Delete' },
      { key: 'roles.view', label: 'Roles & Permissions: View' },
      { key: 'roles.manage', label: 'Roles & Permissions: Manage' },
      { key: 'customization.access', label: 'Website & Login Customization' },
      { key: 'themes.access', label: 'Theme Management' },
      { key: 'settings.access', label: 'Menu & System Settings' },
    ],
  },
];

export function hasPerm(access, permKey) {
  if (!access) return false;
  if (access.is_super_admin) return true;
  if (!permKey) return true;
  return Array.isArray(access.permissions) && access.permissions.includes(permKey);
}
