import type { DashboardNavItem } from '../components/DashboardLayout'
import {
  HomeIcon,
  LayoutDashboardIcon,
  TrendingUpIcon,
  UserIcon,
} from '../components/icons'
import { FACULTY_NAV_ITEMS } from './facultyNav'
import { getStaffNavItems } from './staffNav'
import { STUDENT_NAV_ITEMS } from './studentNav'
import type { UserRole } from '../types/auth'

export function getNavItemsForRole(role: UserRole | undefined): DashboardNavItem[] {
  if (role === 'FACULTY') return FACULTY_NAV_ITEMS
  if (role === 'ADMIN' || role === 'COORDINATOR') return getStaffNavItems(role)
  if (role === 'DEFENSE_PANEL') {
    return [
      {
        id: 'overview',
        label: 'Overview',
        to: '/dashboard/defense-panel',
        icon: <LayoutDashboardIcon className="h-4 w-4" />,
      },
      {
        id: 'opportunities',
        label: 'Research Opportunities',
        to: '/opportunities',
        icon: <TrendingUpIcon className="h-4 w-4" />,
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
  return STUDENT_NAV_ITEMS
}
