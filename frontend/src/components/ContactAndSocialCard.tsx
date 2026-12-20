import { Link } from 'react-router-dom'
import { ExternalLinkIcon, MailIcon, MessageSquareIcon, PencilIcon } from './icons'
import type { SocialLinks } from '../types/auth'
import { buildWhatsAppUrl, safeExternalUrl } from '../utils/profile'

interface ContactAndSocialCardProps {
  email?: string | null
  whatsappNumber?: string | null
  socialLinks?: SocialLinks | null
  editHref?: string
  compact?: boolean
}

const SOCIAL_PLATFORMS: {
  key: keyof SocialLinks
  label: string
  badgeClass: string
  short: string
}[] = [
  {
    key: 'linkedin',
    label: 'LinkedIn',
    short: 'in',
    badgeClass: 'bg-sky-50 text-sky-700 ring-sky-200 hover:bg-sky-100',
  },
  {
    key: 'github',
    label: 'GitHub',
    short: 'GH',
    badgeClass: 'bg-slate-100 text-slate-800 ring-slate-300 hover:bg-slate-200/70',
  },
  {
    key: 'facebook',
    label: 'Facebook',
    short: 'fb',
    badgeClass: 'bg-blue-50 text-blue-700 ring-blue-200 hover:bg-blue-100',
  },
  {
    key: 'instagram',
    label: 'Instagram',
    short: 'IG',
    badgeClass: 'bg-pink-50 text-pink-700 ring-pink-200 hover:bg-pink-100',
  },
  {
    key: 'youtube',
    label: 'YouTube',
    short: 'YT',
    badgeClass: 'bg-red-50 text-red-700 ring-red-200 hover:bg-red-100',
  },
]

export function ContactAndSocialCard({
  email,
  whatsappNumber,
  socialLinks,
  editHref,
  compact = false,
}: ContactAndSocialCardProps) {
  const waHref = buildWhatsAppUrl(whatsappNumber)
  const activeSocials = SOCIAL_PLATFORMS.map((p) => ({
    ...p,
    href: safeExternalUrl(socialLinks?.[p.key]),
  })).filter((p): p is (typeof SOCIAL_PLATFORMS)[number] & { href: string } =>
    Boolean(p.href),
  )

  return (
    <section
      className={`dashboard-card-surface overflow-hidden rounded-2xl border border-university-200/75 shadow-2xs ${
        compact ? 'p-5' : 'p-6'
      }`}
    >
      <div
        className={`flex flex-wrap items-center justify-between gap-3 border-b border-university-100/90 bg-gradient-to-r from-[#e7effd] via-[#f3f7ff] to-white ${
          compact ? '-mx-5 -mt-5 mb-4 px-5 py-3.5' : '-mx-6 -mt-6 mb-4 px-6 py-4'
        }`}
      >
        <div>
          <h3 className="text-base font-bold text-navy-950">
            Direct Contact &amp; Social Profiles
          </h3>
          <p className="text-xs text-slate-600">
            WhatsApp messaging and verified external developer &amp; academic profiles
          </p>
        </div>
        {editHref && (
          <Link
            to={editHref}
            className="inline-flex items-center gap-1.5 rounded-lg border border-university-200 bg-white px-2.5 py-1 text-xs font-semibold text-university-700 transition hover:border-university-300 hover:bg-university-50"
          >
            <PencilIcon className="h-3.5 w-3.5" />
            Edit Links
          </Link>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {/* WhatsApp Contact Box */}
        <div className="info-box-3d flex items-center justify-between gap-3 rounded-xl border border-slate-200/85 bg-white/95 p-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              WhatsApp Number
            </p>
            <p className="mt-1 truncate text-sm font-bold text-charcoal tabular-nums">
              {whatsappNumber?.trim() || 'Not provided'}
            </p>
          </div>
          {waHref ? (
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
            >
              <MessageSquareIcon className="h-3.5 w-3.5" />
              Message
            </a>
          ) : (
            <span className="shrink-0 rounded-md bg-slate-200/70 px-2.5 py-1 text-[11px] font-medium text-slate-500">
              Unavailable
            </span>
          )}
        </div>

        {/* Email Contact Box */}
        <div className="info-box-3d flex items-center justify-between gap-3 rounded-xl border border-slate-200/85 bg-white/95 p-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Academic Email
            </p>
            <p className="mt-1 truncate text-sm font-bold text-charcoal">
              {email || 'Not provided'}
            </p>
          </div>
          {email && (
            <a
              href={`mailto:${email}`}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-university-200 bg-university-50/70 px-3 py-1.5 text-xs font-semibold text-university-700 transition hover:bg-university-100"
            >
              <MailIcon className="h-3.5 w-3.5" />
              Email
            </a>
          )}
        </div>
      </div>

      {/* Social Links */}
      <div className="mt-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Social &amp; Research Profiles
        </p>
        {activeSocials.length > 0 ? (
          <div className="mt-2.5 flex flex-wrap gap-2.5">
            {activeSocials.map((item) => (
              <a
                key={item.key}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold ring-1 transition ${item.badgeClass}`}
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-md bg-white/80 text-[10px] font-extrabold">
                  {item.short}
                </span>
                <span>{item.label}</span>
                <ExternalLinkIcon className="h-3 w-3 opacity-75" />
              </a>
            ))}
          </div>
        ) : (
          <p className="mt-2 rounded-xl border border-dashed border-university-200/80 bg-white/75 px-4 py-3 text-xs text-slate-500">
            No LinkedIn, GitHub, Facebook, Instagram, or YouTube links added yet.
          </p>
        )}
      </div>
    </section>
  )
}
