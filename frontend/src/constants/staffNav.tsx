import type { DashboardNavItem } from '../components/DashboardLayout'
import {
  HomeIcon,
  LayoutDashboardIcon,
  UserIcon,
  UsersIcon,
} from '../components/icons'

export function getStaffNavItems(role: 'ADMIN' | 'COORDINATOR'): DashboardNavItem[] {
  const dashboardPath =
    role === 'ADMIN' ? '/dashboard/admin' : '/dashboard/coordinator'

  return [
    {
      id: 'overview',
      label: 'Overview',
      to: dashboardPath,
      icon: <LayoutDashboardIcon className="h-4 w-4" />,
    },
    {
      id: 'faculty-management',
      label: 'Faculty Management',
      to: '/faculty-management',
      icon: <UsersIcon className="h-4 w-4" />,
    },
    {
      id: 'profile',
      label: 'My Profile',
      to: '/profile',
      icon: <UserIcon className="h-4 w-4" />,
    },
    {
      id: 'home',
      label: 'Platform Home',
      to: '/',
      icon: <HomeIcon className="h-4 w-4" />,
    },
  ]
}
