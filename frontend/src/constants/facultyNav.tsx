import type { DashboardNavItem } from '../components/DashboardLayout'
import {
  BookOpenIcon,
  HomeIcon,
  LayoutDashboardIcon,
  UserIcon,
} from '../components/icons'

export const FACULTY_NAV_ITEMS: DashboardNavItem[] = [
  {
    id: 'overview',
    label: 'Overview',
    to: '/dashboard/faculty',
    icon: <LayoutDashboardIcon className="h-4 w-4" />,
  },
  {
    id: 'my-opportunities',
    label: 'My Opportunities',
    to: '/faculty/opportunities',
    icon: <BookOpenIcon className="h-4 w-4" />,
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
