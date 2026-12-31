import type { User } from '../types/auth'

export const MAX_PROFILE_PICTURE_BYTES = 2 * 1024 * 1024

export const ALLOWED_PROFILE_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
]

export const ALLOWED_PROFILE_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp']

export function getUserProfilePicture(user: User | null | undefined): string | null {
  if (!user) return null
  if (user.role === 'STUDENT') {
    return user.student_profile?.profile_picture ?? null
  }
  if (user.role === 'FACULTY') {
    return user.faculty_profile?.profile_picture ?? null
  }
  return null
}

export function getUserDisplayName(user: User | null | undefined): string {
  if (!user) return ''
  const combined = `${user.first_name} ${user.last_name}`.trim()
  return combined || user.email
}

export function getInitials(options: {
  firstName?: string | null
  lastName?: string | null
  fullName?: string | null
  email?: string | null
}): string {
  const first = options.firstName?.trim() ?? ''
  const last = options.lastName?.trim() ?? ''
  if (first || last) {
    return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase()
  }

  const full = options.fullName?.trim() ?? ''
  if (full) {
    const parts = full.split(/\s+/).filter(Boolean)
    if (parts.length >= 2) {
      return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase()
    }
    return parts[0].slice(0, 2).toUpperCase()
  }

  const email = options.email?.trim() ?? ''
  if (email) {
    return email.slice(0, 2).toUpperCase()
  }

  return 'TP'
}

export function validateProfilePictureFile(file: File): string | null {
  if (file.size <= 0) {
    return 'Selected file is empty. Choose a valid JPG, JPEG, PNG, or WebP image.'
  }
  if (file.size > MAX_PROFILE_PICTURE_BYTES) {
    return 'Profile picture must be 2 MB or smaller.'
  }

  const lowerName = file.name.toLowerCase()
  const hasAllowedExtension = ALLOWED_PROFILE_IMAGE_EXTENSIONS.some((ext) =>
    lowerName.endsWith(ext),
  )
  const hasAllowedMime =
    !file.type || ALLOWED_PROFILE_IMAGE_MIME_TYPES.includes(file.type.toLowerCase())

  if (!hasAllowedExtension || !hasAllowedMime) {
    return 'Only JPG, JPEG, PNG, and WebP images are supported.'
  }

  return null
}

export const MIN_THESIS_SEMESTER = 9

export function extractSemesterNumber(
  batchOrSemester: string | null | undefined,
): number | null {
  const raw = (batchOrSemester ?? '').trim()
  if (!raw) return null
  const matches = raw.match(/\b\d{1,4}(?=(?:st|nd|rd|th)?\b)/gi)
  if (!matches) return null
  for (const token of matches) {
    const num = Number(token)
    if (Number.isInteger(num) && num >= 1 && num <= 20) {
      return num
    }
  }
  return null
}

export function isEligibleForThesis(
  batchOrSemester: string | null | undefined,
): boolean {
  const sem = extractSemesterNumber(batchOrSemester)
  return sem !== null && sem >= MIN_THESIS_SEMESTER
}

export function buildWhatsAppUrl(phone: string | null | undefined): string | null {
  const digits = (phone ?? '').replace(/\D/g, '')
  if (digits.length < 7 || digits.length > 15) return null
  return `https://wa.me/${digits}`
}

export function safeExternalUrl(rawUrl: string | null | undefined): string | null {
  const trimmed = (rawUrl ?? '').trim()
  if (!trimmed) return null
  try {
    const candidate =
      trimmed.startsWith('http://') || trimmed.startsWith('https://')
        ? trimmed
        : `https://${trimmed}`
    const parsed = new URL(candidate)
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.hostname.includes('.')
    ) {
      return parsed.toString()
    }
    return null
  } catch {
    return null
  }
}

const UPPERCASE_DEPT_TOKENS = new Set([
  'cse',
  'eee',
  'ece',
  'bba',
  'mba',
  'me',
  'ce',
  'te',
  'it',
  'ai',
])

export function formatDepartmentLabel(raw: string | null | undefined): string {
  const cleaned = (raw ?? '').trim()
  if (!cleaned) return ''
  const lower = cleaned.toLowerCase()
  if (UPPERCASE_DEPT_TOKENS.has(lower)) {
    return lower.toUpperCase()
  }
  if (cleaned === lower && cleaned.length <= 18) {
    return cleaned.replace(/\b\w/g, (ch) => ch.toUpperCase())
  }
  return cleaned
}

export function formatTitleCase(raw: string | null | undefined): string {
  const cleaned = (raw ?? '').trim()
  if (!cleaned) return ''
  if (cleaned === cleaned.toLowerCase()) {
    return cleaned.replace(/\b\w/g, (ch) => ch.toUpperCase())
  }
  return cleaned
}

const GMAIL_LOCAL_RE = /^[a-z0-9](?:[a-z0-9.]*[a-z0-9])?$/

export function validateGmailAddress(
  raw: string,
  fieldLabel = 'Gmail address',
): string | null {
  const cleaned = raw.trim().toLowerCase()
  if (!cleaned) return `${fieldLabel} is required.`
  const parts = cleaned.split('@')
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return `Enter a valid @gmail.com address for ${fieldLabel.toLowerCase()}.`
  }
  const [localPart, domain] = parts
  if (domain !== 'gmail.com') {
    return `Only valid @gmail.com addresses are allowed for ${fieldLabel.toLowerCase()} (e.g. yourname@gmail.com).`
  }
  const baseLocal = localPart.split('+', 1)[0]
  if (baseLocal.includes('..') || !GMAIL_LOCAL_RE.test(baseLocal)) {
    return `Enter a valid Gmail username for ${fieldLabel.toLowerCase()} (letters, numbers, and single dots only).`
  }
  const dotlessLength = baseLocal.replace(/\./g, '').length
  if (dotlessLength < 6 || dotlessLength > 30) {
    return `Gmail username must be between 6 and 30 characters for ${fieldLabel.toLowerCase()}.`
  }
  return null
}
