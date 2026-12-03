import { useState } from 'react'
import {
  BadgeCheckIcon,
  BookOpenIcon,
  GraduationCapIcon,
  PlusIcon,
  TrashIcon,
  TrophyIcon,
} from '../icons'
import type {
  FacultyAchievement,
  FacultyCertificate,
  FacultyEducation,
} from '../../types/auth'

interface FacultyProfileFieldsEditorProps {
  researchInterests: string[]
  onChangeResearchInterests: (items: string[]) => void
  education: FacultyEducation[]
  onChangeEducation: (items: FacultyEducation[]) => void
  achievements: FacultyAchievement[]
  onChangeAchievements: (items: FacultyAchievement[]) => void
  verifiedCertificates: FacultyCertificate[]
  onChangeVerifiedCertificates: (items: FacultyCertificate[]) => void
}

const INPUT_CLASS =
  'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none'

export function FacultyProfileFieldsEditor({
  researchInterests,
  onChangeResearchInterests,
  education,
  onChangeEducation,
  achievements,
  onChangeAchievements,
  verifiedCertificates,
  onChangeVerifiedCertificates,
}: FacultyProfileFieldsEditorProps) {
  const [newInterest, setNewInterest] = useState('')

  const handleAddInterest = () => {
    const trimmed = newInterest.trim()
    if (!trimmed) return
    const exists = researchInterests.some(
      (item) => item.toLowerCase() === trimmed.toLowerCase(),
    )
    if (!exists) {
      onChangeResearchInterests([...researchInterests, trimmed])
    }
    setNewInterest('')
  }

  const handleUpdateInterest = (index: number, value: string) => {
    const next = [...researchInterests]
    next[index] = value
    onChangeResearchInterests(next)
  }

  const handleRemoveInterest = (index: number) => {
    onChangeResearchInterests(researchInterests.filter((_, i) => i !== index))
  }

  const handleAddEducation = () => {
    onChangeEducation([
      ...education,
      {
        degree: '',
        institution: '',
        field_of_study: '',
        start_year: '',
        end_year: '',
      },
    ])
  }

  const handleUpdateEducation = (
    index: number,
    patch: Partial<FacultyEducation>,
  ) => {
    onChangeEducation(
      education.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    )
  }

  const handleRemoveEducation = (index: number) => {
    onChangeEducation(education.filter((_, i) => i !== index))
  }

  const handleAddAchievement = () => {
    onChangeAchievements([
      ...achievements,
      { title: '', issuer: '', year: '', description: '' },
    ])
  }

  const handleUpdateAchievement = (
    index: number,
    patch: Partial<FacultyAchievement>,
  ) => {
    onChangeAchievements(
      achievements.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    )
  }

  const handleRemoveAchievement = (index: number) => {
    onChangeAchievements(achievements.filter((_, i) => i !== index))
  }

  const handleAddCertificate = () => {
    onChangeVerifiedCertificates([
      ...verifiedCertificates,
      {
        name: '',
        issuer: '',
        issue_date: '',
        credential_id: '',
        credential_url: '',
        is_verified: true,
      },
    ])
  }

  const handleUpdateCertificate = (
    index: number,
    patch: Partial<FacultyCertificate>,
  ) => {
    onChangeVerifiedCertificates(
      verifiedCertificates.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    )
  }

  const handleRemoveCertificate = (index: number) => {
    onChangeVerifiedCertificates(
      verifiedCertificates.filter((_, i) => i !== index),
    )
  }

  return (
    <div className="space-y-6">
      {/* 1. Research Interests — Top-Down Standard Boxed List */}
      <div className="rounded-xl border border-slate-200 bg-cool-grey/50 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3">
          <div className="flex items-center gap-2">
            <BookOpenIcon className="h-4.5 w-4.5 text-university-600" />
            <div>
              <h4 className="text-sm font-bold text-charcoal">
                Research Interests
              </h4>
              <p className="text-xs text-slate-500">
                Displayed in top-down standard boxed list order on your faculty profile
              </p>
            </div>
          </div>
          <span className="rounded-full bg-university-50 px-2.5 py-0.5 text-xs font-semibold text-university-700">
            {researchInterests.filter((i) => i.trim()).length} Topics
          </span>
        </div>

        <ul className="mt-4 space-y-2.5">
          {researchInterests.map((interest, idx) => (
            <li
              key={`interest-${idx}`}
              className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-2.5 shadow-2xs"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-university-600 text-xs font-bold text-white tabular-nums">
                {String(idx + 1).padStart(2, '0')}
              </span>
              <input
                type="text"
                aria-label={`Research interest ${idx + 1}`}
                value={interest}
                onChange={(e) => handleUpdateInterest(idx, e.target.value)}
                placeholder="e.g., Distributed Consensus & Cloud Security"
                className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm text-charcoal focus:border-university-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleRemoveInterest(idx)}
                aria-label={`Remove research interest ${idx + 1}`}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 transition hover:bg-red-100"
              >
                <TrashIcon className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>

        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={newInterest}
            onChange={(e) => setNewInterest(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                handleAddInterest()
              }
            }}
            placeholder="Add a research topic (e.g., Retrieval-Augmented Generation)..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
          />
          <button
            type="button"
            onClick={handleAddInterest}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-university-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-university-700"
          >
            <PlusIcon className="h-4 w-4" />
            Add Topic
          </button>
        </div>
      </div>

      {/* 2. Education & Degrees */}
      <div className="rounded-xl border border-slate-200 bg-cool-grey/50 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3">
          <div className="flex items-center gap-2">
            <GraduationCapIcon className="h-4.5 w-4.5 text-university-600" />
            <div>
              <h4 className="text-sm font-bold text-charcoal">
                Education &amp; Degrees
              </h4>
              <p className="text-xs text-slate-500">
                Degrees earned and academic institute details
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleAddEducation}
            className="inline-flex items-center gap-1.5 rounded-lg border border-university-200 bg-white px-3 py-1.5 text-xs font-semibold text-university-700 transition hover:bg-university-50"
          >
            <PlusIcon className="h-3.5 w-3.5" />
            Add Degree
          </button>
        </div>

        {education.length === 0 ? (
          <p className="mt-4 rounded-lg border border-dashed border-slate-300 bg-white/80 p-4 text-center text-xs text-slate-500">
            No education entries yet. Click &ldquo;Add Degree&rdquo; to add your university credentials.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {education.map((edu, idx) => (
              <div
                key={`edu-${idx}`}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs"
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wide text-university-700">
                    Degree #{idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveEducation(idx)}
                    className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-600 transition hover:bg-red-100"
                  >
                    <TrashIcon className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Degree Title *
                    </label>
                    <input
                      type="text"
                      value={edu.degree}
                      onChange={(e) =>
                        handleUpdateEducation(idx, { degree: e.target.value })
                      }
                      placeholder="Ph.D. in Computer Science"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      University / Institute *
                    </label>
                    <input
                      type="text"
                      value={edu.institution}
                      onChange={(e) =>
                        handleUpdateEducation(idx, {
                          institution: e.target.value,
                        })
                      }
                      placeholder="ETH Zurich"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700">
                      Field of Study
                    </label>
                    <input
                      type="text"
                      value={edu.field_of_study}
                      onChange={(e) =>
                        handleUpdateEducation(idx, {
                          field_of_study: e.target.value,
                        })
                      }
                      placeholder="Distributed Systems & Formal Verification"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Start Year
                    </label>
                    <input
                      type="text"
                      value={edu.start_year}
                      onChange={(e) =>
                        handleUpdateEducation(idx, {
                          start_year: e.target.value,
                        })
                      }
                      placeholder="2016"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      End Year (or Present)
                    </label>
                    <input
                      type="text"
                      value={edu.end_year}
                      onChange={(e) =>
                        handleUpdateEducation(idx, { end_year: e.target.value })
                      }
                      placeholder="2020"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Academic Achievements & Honors */}
      <div className="rounded-xl border border-slate-200 bg-cool-grey/50 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3">
          <div className="flex items-center gap-2">
            <TrophyIcon className="h-4.5 w-4.5 text-amber-600" />
            <div>
              <h4 className="text-sm font-bold text-charcoal">
                Achievements &amp; Honors
              </h4>
              <p className="text-xs text-slate-500">
                Awards, grants, best paper honors, and academic recognitions
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleAddAchievement}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-xs font-semibold text-amber-700 transition hover:bg-amber-50"
          >
            <PlusIcon className="h-3.5 w-3.5" />
            Add Achievement
          </button>
        </div>

        {achievements.length === 0 ? (
          <p className="mt-4 rounded-lg border border-dashed border-slate-300 bg-white/80 p-4 text-center text-xs text-slate-500">
            No achievements listed yet. Click &ldquo;Add Achievement&rdquo; to showcase your honors and awards.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {achievements.map((item, idx) => (
              <div
                key={`achievement-${idx}`}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs"
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wide text-amber-700">
                    Achievement #{idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveAchievement(idx)}
                    className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-600 transition hover:bg-red-100"
                  >
                    <TrashIcon className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </div>

                <div className="grid gap-3 sm:grid-cols-6">
                  <div className="sm:col-span-4">
                    <label className="block text-xs font-medium text-slate-700">
                      Achievement Title *
                    </label>
                    <input
                      type="text"
                      value={item.title}
                      onChange={(e) =>
                        handleUpdateAchievement(idx, { title: e.target.value })
                      }
                      placeholder="Best Paper Award — IEEE CloudNet"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700">
                      Year
                    </label>
                    <input
                      type="text"
                      value={item.year}
                      onChange={(e) =>
                        handleUpdateAchievement(idx, { year: e.target.value })
                      }
                      placeholder="2025"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="sm:col-span-6">
                    <label className="block text-xs font-medium text-slate-700">
                      Awarding Organization / Conference
                    </label>
                    <input
                      type="text"
                      value={item.issuer}
                      onChange={(e) =>
                        handleUpdateAchievement(idx, { issuer: e.target.value })
                      }
                      placeholder="IEEE Communications Society"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="sm:col-span-6">
                    <label className="block text-xs font-medium text-slate-700">
                      Summary / Description
                    </label>
                    <textarea
                      rows={2}
                      value={item.description}
                      onChange={(e) =>
                        handleUpdateAchievement(idx, {
                          description: e.target.value,
                        })
                      }
                      placeholder="Brief details of the grant, paper, or recognition..."
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 4. Verified Certificates */}
      <div className="rounded-xl border border-slate-200 bg-cool-grey/50 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3">
          <div className="flex items-center gap-2">
            <BadgeCheckIcon className="h-4.5 w-4.5 text-emerald-600" />
            <div>
              <h4 className="text-sm font-bold text-charcoal">
                Verified Certificates
              </h4>
              <p className="text-xs text-slate-500">
                Accredited certifications with credential IDs and verification links
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleAddCertificate}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50"
          >
            <PlusIcon className="h-3.5 w-3.5" />
            Add Certificate
          </button>
        </div>

        {verifiedCertificates.length === 0 ? (
          <p className="mt-4 rounded-lg border border-dashed border-slate-300 bg-white/80 p-4 text-center text-xs text-slate-500">
            No verified certificates added yet. Click &ldquo;Add Certificate&rdquo; to attach accredited credentials.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {verifiedCertificates.map((cert, idx) => (
              <div
                key={`cert-${idx}`}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs"
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wide text-emerald-700">
                    Certificate #{idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveCertificate(idx)}
                    className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-600 transition hover:bg-red-100"
                  >
                    <TrashIcon className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Certificate Name *
                    </label>
                    <input
                      type="text"
                      value={cert.name}
                      onChange={(e) =>
                        handleUpdateCertificate(idx, { name: e.target.value })
                      }
                      placeholder="AWS Certified Solutions Architect"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Issuing Organization *
                    </label>
                    <input
                      type="text"
                      value={cert.issuer}
                      onChange={(e) =>
                        handleUpdateCertificate(idx, { issuer: e.target.value })
                      }
                      placeholder="Amazon Web Services"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Issue Date
                    </label>
                    <input
                      type="text"
                      value={cert.issue_date}
                      onChange={(e) =>
                        handleUpdateCertificate(idx, {
                          issue_date: e.target.value,
                        })
                      }
                      placeholder="2024-10"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Credential ID
                    </label>
                    <input
                      type="text"
                      value={cert.credential_id}
                      onChange={(e) =>
                        handleUpdateCertificate(idx, {
                          credential_id: e.target.value,
                        })
                      }
                      placeholder="AWS-PSA-2024-8841"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700">
                      Credential Verification URL (http:// or https://)
                    </label>
                    <input
                      type="url"
                      value={cert.credential_url}
                      onChange={(e) =>
                        handleUpdateCertificate(idx, {
                          credential_url: e.target.value,
                        })
                      }
                      placeholder="https://www.credly.com/badges/..."
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={cert.is_verified}
                        onChange={(e) =>
                          handleUpdateCertificate(idx, {
                            is_verified: e.target.checked,
                          })
                        }
                        className="h-4 w-4 rounded border-slate-300 text-university-600 focus:ring-university-500"
                      />
                      Mark as verified credential
                    </label>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
