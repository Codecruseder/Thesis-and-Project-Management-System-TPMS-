import type { ReactNode } from 'react'
import { FACULTY_NAV_ITEMS } from '../constants/facultyNav'
import { getStaffNavItems } from '../constants/staffNav'
import { STUDENT_NAV_ITEMS } from '../constants/studentNav'
import { useAuth } from '../context/useAuth'
import { DashboardLayout } from './DashboardLayout'
import { Footer } from './Footer'
import { Navbar } from './Navbar'

interface ProfileShellProps {
  pageTitle: string
  breadcrumb: string
  children: ReactNode
}

export function ProfileShell({
  pageTitle,
  breadcrumb,
  children,
}: ProfileShellProps) {
  const { user } = useAuth()

  if (!user) return null

  if (user.role === 'STUDENT') {
    return (
      <DashboardLayout
        pageTitle={pageTitle}
        breadcrumb={breadcrumb}
        navItems={STUDENT_NAV_ITEMS}
      >
        <div className="mx-auto max-w-4xl space-y-6">{children}</div>
      </DashboardLayout>
    )
  }

  if (user.role === 'FACULTY') {
    return (
      <DashboardLayout
        pageTitle={pageTitle}
        breadcrumb={breadcrumb}
        navItems={FACULTY_NAV_ITEMS}
      >
        <div className="mx-auto max-w-4xl space-y-6">{children}</div>
      </DashboardLayout>
    )
  }

  if (user.role === 'ADMIN' || user.role === 'COORDINATOR') {
    return (
      <DashboardLayout
        pageTitle={pageTitle}
        breadcrumb={breadcrumb}
        navItems={getStaffNavItems(user.role)}
      >
        <div className="mx-auto max-w-4xl space-y-6">{children}</div>
      </DashboardLayout>
    )
  }

  return (
    <div className="flex min-h-screen flex-col bg-cool-grey text-charcoal">
      <Navbar />
      <main className="flex-1">
        <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6 lg:py-10">
          {children}
        </div>
      </main>
      <Footer />
    </div>
  )
}
