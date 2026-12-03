import type { DashboardNavItem } from '../components/DashboardLayout'
import {
  CalendarIcon,
  GraduationCapIcon,
  HomeIcon,
  LayoutDashboardIcon,
  ShieldCheckIcon,
  TrendingUpIcon,
  UserIcon,
  UsersIcon,
} from '../components/icons'

export function getStaffNavItems(role: 'ADMIN' | 'COORDINATOR'): DashboardNavItem[] {
  if (role === 'ADMIN') {
    return [
      {
        id: 'overview',
        label: 'Overview',
        to: '/dashboard/admin',
        icon: <LayoutDashboardIcon className="h-4 w-4" />,
      },
      {
        id: 'faculty-management',
        label: 'Faculty Management',
        to: '/faculty-management',
        icon: <UsersIcon className="h-4 w-4" />,
      },
      {
        id: 'student-management',
        label: 'Student Management',
        to: '/student-management',
        icon: <GraduationCapIcon className="h-4 w-4" />,
      },
      {
        id: 'admin-management',
        label: 'Admin Management',
        to: '/admin-management',
        icon: <ShieldCheckIcon className="h-4 w-4" />,
      },
      {
        id: 'defense-schedule',
        label: 'Defense Schedule',
        to: '/admin/defenses',
        icon: <CalendarIcon className="h-4 w-4" />,
      },
      {
        id: 'opportunities',
        label: 'Research Opportunities',
        to: '/opportunities',
        icon: <TrendingUpIcon className="h-4 w-4" />,
      },
      {
        id: 'students',
        label: 'Browse Students',
        to: '/students',
        icon: <GraduationCapIcon className="h-4 w-4" />,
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

  return [
    {
      id: 'overview',
      label: 'Overview',
      to: '/dashboard/coordinator',
      icon: <LayoutDashboardIcon className="h-4 w-4" />,
    },
    {
      id: 'faculty-management',
      label: 'Faculty Management',
      to: '/faculty-management',
      icon: <UsersIcon className="h-4 w-4" />,
    },
    {
      id: 'defense-schedule',
      label: 'Defense Schedule',
      to: '/coordinator/defenses',
      icon: <CalendarIcon className="h-4 w-4" />,
    },
    {
      id: 'opportunities',
      label: 'Research Opportunities',
      to: '/opportunities',
      icon: <TrendingUpIcon className="h-4 w-4" />,
    },
    {
      id: 'students',
      label: 'Browse Students',
      to: '/students',
      icon: <GraduationCapIcon className="h-4 w-4" />,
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
