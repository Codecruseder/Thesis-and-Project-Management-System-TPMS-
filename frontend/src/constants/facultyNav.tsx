import type { DashboardNavItem } from '../components/DashboardLayout'
import {
  BookOpenIcon,
  CalendarIcon,
  ClipboardCheckIcon,
  GraduationCapIcon,
  HomeIcon,
  LayoutDashboardIcon,
  TrendingUpIcon,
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
    id: 'running-projects',
    label: 'Running Projects',
    to: '/faculty/projects',
    icon: <ClipboardCheckIcon className="h-4 w-4" />,
  },
  {
    id: 'defense-schedule',
    label: 'Defense Schedule',
    to: '/faculty/defenses',
    icon: <CalendarIcon className="h-4 w-4" />,
  },
  {
    id: 'faculty',
    label: 'Browse Faculty',
    to: '/faculty',
    icon: <BookOpenIcon className="h-4 w-4" />,
  },
  {
    id: 'students',
    label: 'Browse Students',
    to: '/students',
    icon: <GraduationCapIcon className="h-4 w-4" />,
  },
  {
    id: 'opportunities',
    label: 'Research Opportunities',
    to: '/opportunities',
    icon: <TrendingUpIcon className="h-4 w-4" />,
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

export function getFacultyNavItems(runningCount?: number): DashboardNavItem[] {
  if (runningCount == null || runningCount <= 0) {
    return FACULTY_NAV_ITEMS
  }
  return FACULTY_NAV_ITEMS.map((item) =>
    item.id === 'running-projects'
      ? { ...item, badge: String(runningCount) }
      : item,
  )
}
