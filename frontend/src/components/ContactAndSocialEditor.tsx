import type { SocialLinks } from '../types/auth'

interface ContactAndSocialEditorProps {
  whatsappNumber: string
  onChangeWhatsappNumber: (value: string) => void
  socialLinks: SocialLinks
  onChangeSocialLinks: (value: SocialLinks) => void
}

const INPUT_CLASS =
  'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none'

const SOCIAL_FIELDS: {
  key: keyof SocialLinks
  label: string
  placeholder: string
}[] = [
  {
    key: 'linkedin',
    label: 'LinkedIn Profile URL',
    placeholder: 'https://www.linkedin.com/in/username',
  },
  {
    key: 'github',
    label: 'GitHub Profile URL',
    placeholder: 'https://github.com/username',
  },
  {
    key: 'facebook',
    label: 'Facebook URL',
    placeholder: 'https://www.facebook.com/username',
  },
  {
    key: 'instagram',
    label: 'Instagram URL',
    placeholder: 'https://www.instagram.com/username',
  },
  {
    key: 'youtube',
    label: 'YouTube Channel URL',
    placeholder: 'https://www.youtube.com/@handle',
  },
]

export function ContactAndSocialEditor({
  whatsappNumber,
  onChangeWhatsappNumber,
  socialLinks,
  onChangeSocialLinks,
}: ContactAndSocialEditorProps) {
  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-cool-grey/50 p-4 sm:p-5">
      <div className="border-b border-slate-200/80 pb-3">
        <h3 className="text-sm font-bold text-charcoal">
          WhatsApp Contact &amp; Social Profiles
        </h3>
        <p className="text-xs text-slate-500">
          Allow students and faculty advisors to reach you via WhatsApp or review
          your public portfolios
        </p>
      </div>

      <div>
        <label
          htmlFor="profile-whatsapp"
          className="block text-xs font-semibold text-slate-700"
        >
          WhatsApp Number (with country code, e.g. +8801711000000)
        </label>
        <input
          id="profile-whatsapp"
          type="tel"
          value={whatsappNumber}
          onChange={(e) => onChangeWhatsappNumber(e.target.value)}
          placeholder="+8801711000000"
          className={INPUT_CLASS}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {SOCIAL_FIELDS.map((field) => (
          <div key={field.key} className={field.key === 'youtube' ? 'sm:col-span-2' : ''}>
            <label
              htmlFor={`social-${field.key}`}
              className="block text-xs font-semibold text-slate-700"
            >
              {field.label}
            </label>
            <input
              id={`social-${field.key}`}
              type="url"
              value={socialLinks[field.key] ?? ''}
              onChange={(e) =>
                onChangeSocialLinks({
                  ...socialLinks,
                  [field.key]: e.target.value,
                })
              }
              placeholder={field.placeholder}
              className={INPUT_CLASS}
            />
          </div>
        ))}
      </div>
    </div>
  )
}
