import { Link, useLocation } from 'react-router-dom'
import { ProfileShell } from '../components/ProfileShell'
import { ContactAndSocialCard } from '../components/ContactAndSocialCard'
import { UserAvatar } from '../components/UserAvatar'
import { FacultyAcademicSections } from '../components/faculty/FacultyAcademicSections'
import {
  ArrowLeftIcon,
  BookOpenIcon,
  BuildingIcon,
  CalendarIcon,
  CheckCircleIcon,
  GraduationCapIcon,
  MailIcon,
  PencilIcon,
  ShieldCheckIcon,
  UsersIcon,
} from '../components/icons'
import { useAuth } from '../context/useAuth'
import { ROLE_DASHBOARD_PATHS, ROLE_LABELS } from '../types/auth'
import { getUserDisplayName, getUserProfilePicture } from '../utils/profile'

interface ProfileLocationState {
  savedMessage?: string
}

export function ProfilePage() {
  const { user } = useAuth()
  const location = useLocation()
  const state = (location.state as ProfileLocationState | null) ?? null

  if (!user) return null

  const displayName = getUserDisplayName(user)
  const avatarUrl = getUserProfilePicture(user)
  const dashboardPath = ROLE_DASHBOARD_PATHS[user.role]

  return (
    <ProfileShell pageTitle="My Profile" breadcrumb="Profile">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={dashboardPath}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 transition hover:text-university-600"
        >
          <ArrowLeftIcon className="h-4 w-4" />
          Back to Dashboard
        </Link>
        <span className="text-xs font-medium tracking-wide text-slate-500 uppercase">
          Read-Only Profile View
        </span>
      </div>

      {state?.savedMessage && (
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 shadow-2xs">
          <CheckCircleIcon className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{state.savedMessage}</span>
        </div>
      )}

      {/* Hero Profile Header */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="h-24 bg-linear-to-r from-navy-950 via-navy-900 to-university-700 sm:h-28" />
        <div className="px-6 pb-6 sm:px-8">
          <div className="-mt-12 flex flex-col gap-5 sm:-mt-14 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
              <UserAvatar
                src={avatarUrl}
                firstName={user.first_name}
                lastName={user.last_name}
                email={user.email}
                size="2xl"
                shape="rounded"
                tone="navy"
                className="border-4 border-white shadow-md"
              />
              <div className="space-y-1.5 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center rounded-full bg-university-50 px-2.5 py-0.5 text-xs font-semibold text-university-700 ring-1 ring-university-100">
                    {ROLE_LABELS[user.role]}
                  </span>
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      user.is_active
                        ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                        : 'bg-slate-100 text-slate-600 ring-1 ring-slate-200'
                    }`}
                  >
                    {user.is_active ? 'Active Account' : 'Inactive Account'}
                  </span>
                </div>
                <h1 className="text-2xl font-bold tracking-tight text-charcoal sm:text-3xl">
                  {displayName}
                </h1>
                <p className="inline-flex items-center gap-1.5 text-sm text-slate-600">
                  <MailIcon className="h-4 w-4 text-slate-400" />
                  {user.email}
                </p>
              </div>
            </div>

            <Link
              to="/profile/edit"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-university-600 px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-university-700"
            >
              <PencilIcon className="h-4 w-4" />
              Edit Profile
            </Link>
          </div>
        </div>
      </section>

      {/* Role-specific profile details */}
      {user.role === 'STUDENT' && user.student_profile && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-university-50 text-university-600">
                <GraduationCapIcon className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-charcoal">
                  Academic Profile
                </h2>
                <p className="text-xs text-slate-500">
                  Student enrollment details registered in TPMS
                </p>
              </div>
            </div>
            <span className="text-xs text-slate-500">
              Updated {new Date(user.student_profile.updated_at).toLocaleDateString()}
            </span>
          </div>

          <dl className="mt-5 grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
              <dt className="text-xs font-medium tracking-wide text-slate-500 uppercase">
                Student ID
              </dt>
              <dd className="mt-1.5 text-base font-semibold text-charcoal">
                {user.student_profile.student_id}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
              <dt className="text-xs font-medium tracking-wide text-slate-500 uppercase">
                Department
              </dt>
              <dd className="mt-1.5 flex items-center gap-1.5 text-base font-semibold text-charcoal">
                <BuildingIcon className="h-4 w-4 shrink-0 text-university-600" />
                <span>{user.student_profile.department}</span>
              </dd>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
              <dt className="text-xs font-medium tracking-wide text-slate-500 uppercase">
                Batch / Semester
              </dt>
              <dd className="mt-1.5 flex items-center gap-1.5 text-base font-semibold text-charcoal">
                <CalendarIcon className="h-4 w-4 shrink-0 text-university-600" />
                <span>{user.student_profile.batch_or_semester}</span>
              </dd>
            </div>
          </dl>

          {/* Student Research / Project Interests (Top-Down Boxed List) */}
          <div className="mt-6 border-t border-slate-100 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                Research &amp; Project Interests
              </h3>
              <Link
                to="/profile/edit"
                className="inline-flex items-center gap-1 text-xs font-semibold text-university-600 hover:underline"
              >
                <PencilIcon className="h-3.5 w-3.5" />
                Edit Interests &amp; Links
              </Link>
            </div>
            {user.student_profile.research_interests?.length ? (
              <ul className="mt-3 space-y-2">
                {user.student_profile.research_interests.map((interest, idx) => (
                  <li
                    key={`${interest}-${idx}`}
                    className="info-box-3d flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-cool-grey/60 px-4 py-2.5"
                  >
                    <div className="flex items-center gap-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-university-600 text-[11px] font-bold text-white tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="text-sm font-semibold text-charcoal">
                        {interest}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 rounded-xl border border-dashed border-slate-200 bg-cool-grey/50 px-4 py-3 text-xs text-slate-500">
                No research interests added yet. Add interests so faculty and peers can discover you in Browse Students.
              </p>
            )}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-5">
            <Link
              to="/faculty"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-university-600 hover:text-university-700"
            >
              <UsersIcon className="h-4 w-4 text-university-600" />
              Browse Faculty Directory
            </Link>
            <Link
              to="/students"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-university-600 hover:text-university-700"
            >
              <GraduationCapIcon className="h-4 w-4 text-university-600" />
              Browse Student Directory
            </Link>
            <Link
              to="/opportunities"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-university-600 hover:text-university-700"
            >
              <BookOpenIcon className="h-4 w-4 text-university-600" />
              Explore Research Opportunities
            </Link>
          </div>
        </section>
      )}

      {(user.role === 'STUDENT' && user.student_profile) && (
        <ContactAndSocialCard
          email={user.email}
          whatsappNumber={user.student_profile.whatsapp_number}
          socialLinks={user.student_profile.social_links}
          editHref="/profile/edit"
        />
      )}

      {user.role === 'FACULTY' && user.faculty_profile && (
        <section className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-university-50 text-university-600">
                <BookOpenIcon className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-charcoal">
                  Academic &amp; Research Profile
                </h2>
                <p className="text-xs text-slate-500">
                  Information displayed to students in the Faculty Directory
                </p>
              </div>
            </div>
            <span className="text-xs text-slate-500">
              Updated {new Date(user.faculty_profile.updated_at).toLocaleDateString()}
            </span>
          </div>

          <dl className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
              <dt className="text-xs font-medium tracking-wide text-slate-500 uppercase">
                Designation
              </dt>
              <dd className="mt-1.5 text-base font-semibold text-charcoal">
                {user.faculty_profile.designation || 'Not specified'}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
              <dt className="text-xs font-medium tracking-wide text-slate-500 uppercase">
                Department
              </dt>
              <dd className="mt-1.5 text-base font-semibold text-charcoal">
                {user.faculty_profile.department || 'Not specified'}
              </dd>
            </div>
          </dl>

          <div>
            <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Biography
            </h3>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
              {user.faculty_profile.biography ||
                'No biography added yet. Click Edit Profile to share your academic background and advising focus.'}
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="info-box-3d rounded-xl border border-slate-200/80 bg-cool-grey/60 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Completed Theses / Projects
              </p>
              <p className="mt-1 text-2xl font-bold text-charcoal tabular-nums">
                {user.faculty_profile.completed_theses_count ?? 0}
              </p>
            </div>
            <div className="info-box-3d rounded-xl border border-slate-200/80 bg-cool-grey/60 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Students Supervised
              </p>
              <p className="mt-1 text-2xl font-bold text-university-700 tabular-nums">
                {user.faculty_profile.supervised_students_count ?? 0}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-5">
            <Link
              to="/profile/edit"
              className="inline-flex items-center gap-2 rounded-lg bg-university-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-university-700"
            >
              <PencilIcon className="h-4 w-4" />
              Edit Research, Education &amp; Credentials
            </Link>
            <Link
              to="/faculty/opportunities"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-university-600 hover:text-university-700"
            >
              <BookOpenIcon className="h-4 w-4 text-university-600" />
              Manage My Research Opportunities
            </Link>
          </div>
        </section>
      )}

      {user.role === 'FACULTY' && user.faculty_profile && (
        <>
          <ContactAndSocialCard
            email={user.email}
            whatsappNumber={user.faculty_profile.whatsapp_number}
            socialLinks={user.faculty_profile.social_links}
            editHref="/profile/edit"
          />
          <FacultyAcademicSections
            researchInterests={user.faculty_profile.research_interests ?? []}
            achievements={user.faculty_profile.achievements ?? []}
            education={user.faculty_profile.education ?? []}
            verifiedCertificates={user.faculty_profile.verified_certificates ?? []}
            editHref="/profile/edit"
          />
        </>
      )}

      {/* Account Overview */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-navy-900">
            <ShieldCheckIcon className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-charcoal">
              Account Summary
            </h2>
            <p className="text-xs text-slate-500">
              Roles and institutional access permissions are managed by administrators
            </p>
          </div>
        </div>

        <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-xs font-medium text-slate-500">Email Address</dt>
            <dd className="mt-1 break-all font-medium text-charcoal">{user.email}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Recovery Email (Gmail)</dt>
            <dd className="mt-1 break-all font-medium text-charcoal">
              {user.recovery_email || (
                <span className="font-normal text-slate-500">
                  Not set (uses login email)
                </span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Assigned Role</dt>
            <dd className="mt-1 font-medium text-charcoal">
              {ROLE_LABELS[user.role]}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Member Since</dt>
            <dd className="mt-1 font-medium text-charcoal">
              {new Date(user.date_joined).toLocaleDateString()}
            </dd>
          </div>
        </dl>
      </section>
    </ProfileShell>
  )
}
