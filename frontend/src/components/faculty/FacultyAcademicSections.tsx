import { Link } from 'react-router-dom'
import {
  AwardIcon,
  BadgeCheckIcon,
  BookOpenIcon,
  CalendarIcon,
  ExternalLinkIcon,
  GraduationCapIcon,
  PencilIcon,
  TrophyIcon,
} from '../icons'
import type {
  FacultyAchievement,
  FacultyCertificate,
  FacultyEducation,
} from '../../types/auth'

interface FacultyAcademicSectionsProps {
  researchInterests: string[]
  achievements: FacultyAchievement[]
  education: FacultyEducation[]
  verifiedCertificates: FacultyCertificate[]
  editHref?: string
  emptyActionLabel?: string
}

function safeCredentialHref(rawUrl: string): string | null {
  const trimmed = rawUrl.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString()
    }
    return null
  } catch {
    return null
  }
}

function SectionEditLink({
  href,
  label = 'Edit',
}: {
  href?: string
  label?: string
}) {
  if (!href) return null
  return (
    <Link
      to={href}
      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-university-600 transition hover:border-university-300 hover:bg-university-50"
    >
      <PencilIcon className="h-3.5 w-3.5" />
      {label}
    </Link>
  )
}

export function FacultyAcademicSections({
  researchInterests,
  achievements,
  education,
  verifiedCertificates,
  editHref,
  emptyActionLabel = 'Update details in profile settings',
}: FacultyAcademicSectionsProps) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* 1. Research Interests — Top-Down Standard Boxed List */}
      <section className="dashboard-card-surface overflow-hidden rounded-2xl border border-university-200/75 p-6 shadow-2xs">
        <div className="-mx-6 -mt-6 mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-university-100/90 bg-gradient-to-r from-[#e7effd] via-[#f3f7ff] to-white px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-university-600 to-navy-950 text-white shadow-xs">
              <BookOpenIcon className="h-4.5 w-4.5" />
            </span>
            <div>
              <h3 className="text-base font-bold text-navy-950">
                Research Interests
              </h3>
              <p className="text-xs text-slate-600">
                Core focus areas and thesis advising specializations
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-university-50 px-2.5 py-1 text-xs font-semibold text-university-700 ring-1 ring-university-200/80">
              {researchInterests.length}{' '}
              {researchInterests.length === 1 ? 'Topic' : 'Topics'}
            </span>
            <SectionEditLink href={editHref} />
          </div>
        </div>

        {researchInterests.length > 0 ? (
          <ul className="mt-4 space-y-2.5">
            {researchInterests.map((interest, idx) => (
              <li
                key={`${interest}-${idx}`}
                className="info-box-3d flex items-center justify-between gap-3 rounded-xl border border-slate-200/85 bg-white/95 px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-university-600 text-xs font-bold text-white tabular-nums">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span className="text-sm font-semibold text-charcoal">
                    {interest}
                  </span>
                </div>
                <span className="shrink-0 rounded-md bg-university-50 px-2 py-0.5 text-[11px] font-medium text-university-700">
                  Focus Area
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-4 rounded-xl border border-dashed border-university-200/80 bg-white/75 p-5 text-center">
            <p className="text-sm text-slate-500">
              No research interests listed yet.
            </p>
            {editHref && (
              <Link
                to={editHref}
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-university-600 hover:text-university-700"
              >
                {emptyActionLabel}
              </Link>
            )}
          </div>
        )}
      </section>

      {/* 2. Education & Degrees */}
      <section className="dashboard-card-surface overflow-hidden rounded-2xl border border-university-200/75 p-6 shadow-2xs">
        <div className="-mx-6 -mt-6 mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-university-100/90 bg-gradient-to-r from-[#e7effd] via-[#f3f7ff] to-white px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-600 to-university-700 text-white shadow-xs">
              <GraduationCapIcon className="h-4.5 w-4.5" />
            </span>
            <div>
              <h3 className="text-base font-bold text-navy-950">
                Education &amp; Degrees
              </h3>
              <p className="text-xs text-slate-600">
                Academic qualifications and university institute credentials
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-university-50 px-2.5 py-1 text-xs font-semibold text-university-700 ring-1 ring-university-200/80">
              {education.length}{' '}
              {education.length === 1 ? 'Degree' : 'Degrees'}
            </span>
            <SectionEditLink href={editHref} />
          </div>
        </div>

        {education.length > 0 ? (
          <ul className="mt-4 space-y-3">
            {education.map((edu, idx) => {
              const span = [edu.start_year, edu.end_year]
                .filter(Boolean)
                .join(' – ')
              return (
                <li
                  key={`${edu.degree}-${edu.institution}-${idx}`}
                  className="info-box-3d rounded-xl border border-slate-200/85 bg-white/95 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-charcoal">
                        {edu.degree}
                      </p>
                      <p className="mt-0.5 text-xs font-semibold text-university-700">
                        {edu.institution}
                      </p>
                    </div>
                    {span && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200 tabular-nums">
                        <CalendarIcon className="h-3 w-3 text-slate-400" />
                        {span}
                      </span>
                    )}
                  </div>
                  {edu.field_of_study && (
                    <p className="mt-2 text-xs text-slate-600">
                      Field of Study: <span className="font-medium text-charcoal">{edu.field_of_study}</span>
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        ) : (
          <div className="mt-4 rounded-xl border border-dashed border-university-200/80 bg-white/75 p-5 text-center">
            <p className="text-sm text-slate-500">
              No education or degree records added yet.
            </p>
            {editHref && (
              <Link
                to={editHref}
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-university-600 hover:text-university-700"
              >
                {emptyActionLabel}
              </Link>
            )}
          </div>
        )}
      </section>

      {/* 3. Academic Achievements & Honors */}
      <section className="dashboard-card-surface overflow-hidden rounded-2xl border border-university-200/75 p-6 shadow-2xs">
        <div className="-mx-6 -mt-6 mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-amber-100/90 bg-gradient-to-r from-[#fef6e7] via-[#fffaf0] to-white px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-xs">
              <TrophyIcon className="h-4.5 w-4.5" />
            </span>
            <div>
              <h3 className="text-base font-bold text-navy-950">
                Achievements &amp; Honors
              </h3>
              <p className="text-xs text-slate-600">
                Research awards, grants, best paper honors, and fellowships
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 ring-1 ring-amber-200/80">
              {achievements.length} Listed
            </span>
            <SectionEditLink href={editHref} />
          </div>
        </div>

        {achievements.length > 0 ? (
          <ul className="mt-4 space-y-3">
            {achievements.map((item, idx) => (
              <li
                key={`${item.title}-${idx}`}
                className="info-box-3d rounded-xl border border-slate-200/85 bg-white/95 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                      <AwardIcon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-charcoal">
                        {item.title}
                      </p>
                      {item.issuer && (
                        <p className="mt-0.5 text-xs font-medium text-slate-600">
                          {item.issuer}
                        </p>
                      )}
                    </div>
                  </div>
                  {item.year && (
                    <span className="shrink-0 rounded-md bg-slate-50 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 tabular-nums">
                      {item.year}
                    </span>
                  )}
                </div>
                {item.description && (
                  <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
                    {item.description}
                  </p>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-4 rounded-xl border border-dashed border-university-200/80 bg-white/75 p-5 text-center">
            <p className="text-sm text-slate-500">
              No achievements recorded yet.
            </p>
            {editHref && (
              <Link
                to={editHref}
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-university-600 hover:text-university-700"
              >
                {emptyActionLabel}
              </Link>
            )}
          </div>
        )}
      </section>

      {/* 4. Verified Certificates */}
      <section className="dashboard-card-surface overflow-hidden rounded-2xl border border-university-200/75 p-6 shadow-2xs">
        <div className="-mx-6 -mt-6 mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-emerald-100/90 bg-gradient-to-r from-[#eafaf3] via-[#f3fcf8] to-white px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-xs">
              <BadgeCheckIcon className="h-4.5 w-4.5" />
            </span>
            <div>
              <h3 className="text-base font-bold text-navy-950">
                Verified Certificates
              </h3>
              <p className="text-xs text-slate-600">
                Accredited certifications, specializations, and credential IDs
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200/80">
              {verifiedCertificates.length} Certificates
            </span>
            <SectionEditLink href={editHref} />
          </div>
        </div>

        {verifiedCertificates.length > 0 ? (
          <ul className="mt-4 space-y-3">
            {verifiedCertificates.map((cert, idx) => {
              const safeUrl = safeCredentialHref(cert.credential_url)
              return (
                <li
                  key={`${cert.name}-${cert.credential_id}-${idx}`}
                  className="info-box-3d rounded-xl border border-slate-200/85 bg-white/95 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-charcoal">
                        {cert.name}
                      </p>
                      <p className="mt-0.5 text-xs font-medium text-slate-600">
                        {cert.issuer}
                        {cert.issue_date ? ` · Issued ${cert.issue_date}` : ''}
                      </p>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        cert.is_verified
                          ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                          : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                      }`}
                    >
                      <BadgeCheckIcon className="h-3.5 w-3.5" />
                      {cert.is_verified ? 'Verified' : 'Recorded'}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5 text-xs">
                    <span className="font-mono text-[11px] text-slate-500">
                      {cert.credential_id
                        ? `ID: ${cert.credential_id}`
                        : 'Credential ID not specified'}
                    </span>
                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-university-600 hover:text-university-700"
                      >
                        Verify Credential
                        <ExternalLinkIcon className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-cool-grey/50 p-5 text-center">
            <p className="text-sm text-slate-500">
              No verified certificates added yet.
            </p>
            {editHref && (
              <Link
                to={editHref}
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-university-600 hover:text-university-700"
              >
                {emptyActionLabel}
              </Link>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
