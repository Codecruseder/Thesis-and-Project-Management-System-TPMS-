import type { DashboardNavItem } from '../components/DashboardLayout'
import {
  BookOpenIcon,
  CalendarIcon,
  FileTextIcon,
  GraduationCapIcon,
  HomeIcon,
  LayoutDashboardIcon,
  TrendingUpIcon,
  UserIcon,
  UsersIcon,
} from '../components/icons'

export const STUDENT_NAV_ITEMS: DashboardNavItem[] = [
  {
    id: 'overview',
    label: 'Overview',
    to: '/dashboard/student',
    icon: <LayoutDashboardIcon className="h-4 w-4" />,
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
    id: 'profile',
    label: 'My Profile',
    to: '/profile',
    icon: <UserIcon className="h-4 w-4" />,
  },
  {
    id: 'team',
    label: 'My Team',
    to: '/team',
    icon: <UsersIcon className="h-4 w-4" />,
  },
  {
    id: 'submissions',
    label: 'Submissions',
    to: '/submissions',
    icon: <FileTextIcon className="h-4 w-4" />,
  },
  {
    id: 'defense',
    label: 'Defense Schedule',
    to: '/defense-schedule',
    icon: <CalendarIcon className="h-4 w-4" />,
  },
  {
    id: 'home',
    label: 'Platform Home',
    to: '/',
    icon: <HomeIcon className="h-4 w-4" />,
  },
]
