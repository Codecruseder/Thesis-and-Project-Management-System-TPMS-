import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  removeFacultyProfilePicture,
  removeStudentProfilePicture,
  updateCurrentProfile,
  updateFacultyProfile,
  uploadFacultyProfilePicture,
  uploadStudentProfilePicture,
} from '../api/auth'
import { ApiError } from '../api/client'
import { ProfilePictureField } from '../components/ProfilePictureField'
import { ProfileShell } from '../components/ProfileShell'
import { ContactAndSocialEditor } from '../components/ContactAndSocialEditor'
import { EmailChangeCard } from '../components/EmailChangeCard'
import { ResearchInterestsEditor } from '../components/ResearchInterestsEditor'
import { FacultyProfileFieldsEditor } from '../components/faculty/FacultyProfileFieldsEditor'
import { ArrowLeftIcon } from '../components/icons'
import { useAuth } from '../context/useAuth'
import {
  ROLE_LABELS,
  type FacultyAchievement,
  type FacultyCertificate,
  type FacultyEducation,
  type SocialLinks,
} from '../types/auth'
import { getUserProfilePicture, validateGmailAddress } from '../utils/profile'

export function ProfileEditPage() {
  const { user, setUser, refreshUser } = useAuth()
  const navigate = useNavigate()

  const [firstName, setFirstName] = useState(user?.first_name ?? '')
  const [lastName, setLastName] = useState(user?.last_name ?? '')
  const [recoveryEmail, setRecoveryEmail] = useState(user?.recovery_email ?? '')
  const [studentDept, setStudentDept] = useState(
    user?.student_profile?.department ?? '',
  )
  const [batchOrSemester, setBatchOrSemester] = useState(
    user?.student_profile?.batch_or_semester ?? '',
  )
  const [studentInterests, setStudentInterests] = useState<string[]>(
    user?.student_profile?.research_interests ?? [],
  )
  const [whatsappNumber, setWhatsappNumber] = useState(
    user?.role === 'FACULTY'
      ? user?.faculty_profile?.whatsapp_number ?? ''
      : user?.student_profile?.whatsapp_number ?? '',
  )
  const [socialLinks, setSocialLinks] = useState<SocialLinks>(
    user?.role === 'FACULTY'
      ? user?.faculty_profile?.social_links ?? {}
      : user?.student_profile?.social_links ?? {},
  )

  const [facultyDept, setFacultyDept] = useState(
    user?.faculty_profile?.department ?? '',
  )
  const [designation, setDesignation] = useState(
    user?.faculty_profile?.designation ?? '',
  )
  const [biography, setBiography] = useState(
    user?.faculty_profile?.biography ?? '',
  )
  const [researchInterests, setResearchInterests] = useState<string[]>(
    user?.faculty_profile?.research_interests ?? [],
  )
  const [education, setEducation] = useState<FacultyEducation[]>(
    user?.faculty_profile?.education ?? [],
  )
  const [achievements, setAchievements] = useState<FacultyAchievement[]>(
    user?.faculty_profile?.achievements ?? [],
  )
  const [verifiedCertificates, setVerifiedCertificates] = useState<
    FacultyCertificate[]
  >(user?.faculty_profile?.verified_certificates ?? [])

  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const previewUrlRef = useRef<string | null>(null)

  const [saving, setSaving] = useState(false)
  const [uploadingPicture, setUploadingPicture] = useState(false)
  const [removingPicture, setRemovingPicture] = useState(false)
  const [pictureNotice, setPictureNotice] = useState<string | null>(null)
  const [pictureError, setPictureError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current)
      }
    }
  }, [])

  if (!user) return null

  const supportsPicture = user.role === 'STUDENT' || user.role === 'FACULTY'
  const currentPictureUrl = getUserProfilePicture(user)
  const anyBusy = saving || uploadingPicture || removingPicture

  const clearPreviewState = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }
    setPreviewUrl(null)
    setSelectedFile(null)
  }

  const handleSelectFile = (file: File | null, validationError: string | null) => {
    setPictureNotice(null)
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }

    if (validationError) {
      setSelectedFile(null)
      setPreviewUrl(null)
      setPictureError(validationError)
      return
    }

    if (!file) {
      setSelectedFile(null)
      setPreviewUrl(null)
      setPictureError(null)
      return
    }

    const nextUrl = URL.createObjectURL(file)
    previewUrlRef.current = nextUrl
    setPreviewUrl(nextUrl)
    setSelectedFile(file)
    setPictureError(null)
  }

  const performPictureUpload = async (file: File) => {
    if (user.role === 'STUDENT') {
      return uploadStudentProfilePicture(file)
    }
    return uploadFacultyProfilePicture(file)
  }

  const handleUploadNow = async () => {
    if (!selectedFile) return
    setUploadingPicture(true)
    setPictureError(null)
    setPictureNotice(null)

    try {
      const updatedUser = await performPictureUpload(selectedFile)
      setUser(updatedUser)
      clearPreviewState()
      setPictureNotice('Profile picture updated.')
    } catch (err) {
      if (err instanceof ApiError) {
        setPictureError(err.message)
      } else {
        setPictureError('Unable to upload profile picture. Please try again.')
      }
    } finally {
      setUploadingPicture(false)
    }
  }

  const handleRemovePicture = async () => {
    setRemovingPicture(true)
    setPictureError(null)
    setPictureNotice(null)

    try {
      const updatedUser =
        user.role === 'STUDENT'
          ? await removeStudentProfilePicture()
          : await removeFacultyProfilePicture()
      setUser(updatedUser)
      clearPreviewState()
      setPictureNotice('Profile picture removed.')
    } catch (err) {
      if (err instanceof ApiError) {
        setPictureError(err.message)
      } else {
        setPictureError('Unable to remove profile picture. Please try again.')
      }
    } finally {
      setRemovingPicture(false)
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setPictureError(null)

    if (recoveryEmail.trim()) {
      const recoveryErr = validateGmailAddress(recoveryEmail, 'Recovery Gmail')
      if (recoveryErr) {
        setError(recoveryErr)
        return
      }
    }

    setSaving(true)

    try {
      let cleanedFacultyPayload:
        | {
            research_interests: string[]
            education: FacultyEducation[]
            achievements: FacultyAchievement[]
            verified_certificates: FacultyCertificate[]
          }
        | null = null

      if (user.role === 'FACULTY') {
        const cleanedInterests: string[] = []
        const seenInterests = new Set<string>()
        for (const rawItem of researchInterests) {
          const trimmed = rawItem.trim()
          if (trimmed && !seenInterests.has(trimmed.toLowerCase())) {
            seenInterests.add(trimmed.toLowerCase())
            cleanedInterests.push(trimmed)
          }
        }

        const cleanedEducation: FacultyEducation[] = []
        for (const rawEdu of education) {
          const degree = rawEdu.degree.trim()
          const institution = rawEdu.institution.trim()
          const field_of_study = rawEdu.field_of_study.trim()
          const start_year = rawEdu.start_year.trim()
          const end_year = rawEdu.end_year.trim()
          if (!degree && !institution && !field_of_study && !start_year && !end_year) {
            continue
          }
          if (!degree || !institution) {
            setError('Each education entry must include both a Degree Title and a University / Institute.')
            return
          }
          cleanedEducation.push({
            degree,
            institution,
            field_of_study,
            start_year,
            end_year,
          })
        }

        const cleanedAchievements: FacultyAchievement[] = []
        for (const rawAch of achievements) {
          const title = rawAch.title.trim()
          const issuer = rawAch.issuer.trim()
          const year = rawAch.year.trim()
          const description = rawAch.description.trim()
          if (!title && !issuer && !year && !description) {
            continue
          }
          if (!title) {
            setError('Each achievement entry must include an Achievement Title.')
            return
          }
          cleanedAchievements.push({ title, issuer, year, description })
        }

        const cleanedCertificates: FacultyCertificate[] = []
        for (const rawCert of verifiedCertificates) {
          const name = rawCert.name.trim()
          const issuer = rawCert.issuer.trim()
          const issue_date = rawCert.issue_date.trim()
          const credential_id = rawCert.credential_id.trim()
          const credential_url = rawCert.credential_url.trim()
          if (!name && !issuer && !issue_date && !credential_id && !credential_url) {
            continue
          }
          if (!name || !issuer) {
            setError('Each certificate entry must include both a Certificate Name and Issuing Organization.')
            return
          }
          if (
            credential_url &&
            !credential_url.startsWith('http://') &&
            !credential_url.startsWith('https://')
          ) {
            setError('Certificate verification URL must start with http:// or https://.')
            return
          }
          cleanedCertificates.push({
            name,
            issuer,
            issue_date,
            credential_id,
            credential_url,
            is_verified: rawCert.is_verified,
          })
        }

        cleanedFacultyPayload = {
          research_interests: cleanedInterests,
          education: cleanedEducation,
          achievements: cleanedAchievements,
          verified_certificates: cleanedCertificates,
        }
      }

      let latestUser = user
      if (supportsPicture && selectedFile) {
        latestUser = await performPictureUpload(selectedFile)
        setUser(latestUser)
        clearPreviewState()
      }

      const cleanedStudentInterests = studentInterests
        .map((item) => item.trim())
        .filter(Boolean)

      const updatedUser = await updateCurrentProfile({
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        recovery_email: recoveryEmail.trim(),
        ...(user.role === 'STUDENT'
          ? {
              department: studentDept.trim(),
              batch_or_semester: batchOrSemester.trim(),
              research_interests: cleanedStudentInterests,
              whatsapp_number: whatsappNumber.trim(),
              social_links: socialLinks,
            }
          : {}),
      })

      if (user.role === 'FACULTY' && cleanedFacultyPayload) {
        await updateFacultyProfile({
          department: facultyDept.trim(),
          designation: designation.trim(),
          biography: biography.trim(),
          whatsapp_number: whatsappNumber.trim(),
          social_links: socialLinks,
          ...cleanedFacultyPayload,
        })
        await refreshUser()
      } else {
        setUser(updatedUser)
      }

      navigate('/profile', {
        replace: true,
        state: { savedMessage: 'Your profile changes have been saved.' },
      })
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
      } else {
        setError('Unable to save profile changes. Please try again.')
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <ProfileShell pageTitle="Edit Profile" breadcrumb="Profile / Edit">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/profile"
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 transition hover:text-university-600"
        >
          <ArrowLeftIcon className="h-4 w-4" />
          Back to Profile
        </Link>
        <span className="rounded-full bg-university-50 px-3 py-1 text-xs font-semibold text-university-700 ring-1 ring-university-100">
          {ROLE_LABELS[user.role]}
        </span>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="border-b border-slate-100 pb-5">
          <h1 className="text-2xl font-bold tracking-tight text-charcoal">
            Edit Profile
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Update your profile details and photo. Read-only account identifiers are
            managed by administrators.
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-6">
          {supportsPicture && (
            <ProfilePictureField
              currentPictureUrl={currentPictureUrl}
              previewUrl={previewUrl}
              selectedFile={selectedFile}
              firstName={firstName || user.first_name}
              lastName={lastName || user.last_name}
              email={user.email}
              busy={anyBusy}
              uploading={uploadingPicture}
              removing={removingPicture}
              error={pictureError}
              notice={pictureNotice}
              onSelectFile={handleSelectFile}
              onUploadNow={() => void handleUploadNow()}
              onRemovePicture={() => void handleRemovePicture()}
            />
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              {error}
            </div>
          )}

          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-charcoal">
              Personal Information
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="profile-first-name"
                  className="block text-sm font-medium text-slate-700"
                >
                  First Name
                </label>
                <input
                  id="profile-first-name"
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="profile-last-name"
                  className="block text-sm font-medium text-slate-700"
                >
                  Last Name
                </label>
                <input
                  id="profile-last-name"
                  type="text"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="profile-login-email-readonly"
                  className="block text-sm font-medium text-slate-700"
                >
                  Login Email (Gmail)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const target = document.getElementById('change-login-email')
                    target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                    window.setTimeout(() => {
                      document.getElementById('new-login-email')?.focus()
                    }, 350)
                  }}
                  className="cursor-pointer text-xs font-semibold text-university-600 hover:underline"
                >
                  Change Login Email (Verify Required) &darr;
                </button>
              </div>
              <input
                id="profile-login-email-readonly"
                type="email"
                disabled
                value={user.email}
                className="mt-1 w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-600"
              />
              <p className="mt-1 text-xs text-slate-500">
                Mistyped or want to switch your login Gmail? Use{' '}
                <strong className="text-charcoal">Login Email Address</strong>{' '}
                below — we will send a verification code and link before changing it.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="profile-recovery-email"
                  className="block text-sm font-medium text-slate-700"
                >
                  Recovery Email (Gmail)
                </label>
                <span className="text-xs text-slate-400">Optional</span>
              </div>
              <input
                id="profile-recovery-email"
                type="email"
                value={recoveryEmail}
                onChange={(e) => {
                  setRecoveryEmail(e.target.value)
                  if (error) setError(null)
                }}
                placeholder="yourname@gmail.com"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
              />
              <p className="mt-1 text-xs text-slate-500">
                Must be a valid <strong className="font-mono">@gmail.com</strong> address. Used to receive password reset links if you forget your password; leave blank to fall back to your login email ({user.email}).
              </p>
            </div>
          </div>

          {user.role === 'STUDENT' && user.student_profile && (
            <div className="space-y-4 border-t border-slate-100 pt-5">
              <h2 className="text-sm font-semibold text-charcoal">
                Student Academic Details
              </h2>
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Student ID
                  </label>
                  <input
                    type="text"
                    disabled
                    value={user.student_profile.student_id}
                    className="mt-1 w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="student-dept"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Department
                  </label>
                  <input
                    id="student-dept"
                    type="text"
                    required
                    value={studentDept}
                    onChange={(e) => setStudentDept(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="student-batch"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Batch / Semester
                  </label>
                  <input
                    id="student-batch"
                    type="text"
                    required
                    value={batchOrSemester}
                    onChange={(e) => setBatchOrSemester(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
                  />
                </div>
              </div>

              <ResearchInterestsEditor
                title="Research & Project Interests"
                subtitle="Displayed on your profile and used when classmates or faculty search Browse Students"
                interests={studentInterests}
                onChangeInterests={setStudentInterests}
              />

              <ContactAndSocialEditor
                whatsappNumber={whatsappNumber}
                onChangeWhatsappNumber={setWhatsappNumber}
                socialLinks={socialLinks}
                onChangeSocialLinks={setSocialLinks}
              />
            </div>
          )}

          {user.role === 'FACULTY' && (
            <div className="space-y-4 border-t border-slate-100 pt-5">
              <h2 className="text-sm font-semibold text-charcoal">
                Faculty Profile &amp; Research Interests
              </h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="faculty-dept"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Department
                  </label>
                  <input
                    id="faculty-dept"
                    type="text"
                    value={facultyDept}
                    onChange={(e) => setFacultyDept(e.target.value)}
                    placeholder="e.g. Computer Science"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="faculty-designation"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Designation
                  </label>
                  <input
                    id="faculty-designation"
                    type="text"
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    placeholder="e.g. Associate Professor"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="faculty-bio"
                  className="block text-sm font-medium text-slate-700"
                >
                  Biography
                </label>
                <textarea
                  id="faculty-bio"
                  rows={4}
                  value={biography}
                  onChange={(e) => setBiography(e.target.value)}
                  placeholder="Share your research focus and advising preferences..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
                />
              </div>

              <FacultyProfileFieldsEditor
                researchInterests={researchInterests}
                onChangeResearchInterests={setResearchInterests}
                education={education}
                onChangeEducation={setEducation}
                achievements={achievements}
                onChangeAchievements={setAchievements}
                verifiedCertificates={verifiedCertificates}
                onChangeVerifiedCertificates={setVerifiedCertificates}
              />

              <ContactAndSocialEditor
                whatsappNumber={whatsappNumber}
                onChangeWhatsappNumber={setWhatsappNumber}
                socialLinks={socialLinks}
                onChangeSocialLinks={setSocialLinks}
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 pt-5">
            <Link
              to="/profile"
              className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={anyBusy}
              className="cursor-pointer rounded-xl bg-university-600 px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-university-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? 'Saving Changes...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </section>

      <EmailChangeCard />
    </ProfileShell>
  )
}
