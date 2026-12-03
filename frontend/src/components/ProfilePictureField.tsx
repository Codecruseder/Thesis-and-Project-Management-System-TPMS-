import { useRef, type ChangeEvent } from 'react'
import { validateProfilePictureFile } from '../utils/profile'
import { UserAvatar } from './UserAvatar'
import { CameraIcon, TrashIcon, UploadIcon } from './icons'

interface ProfilePictureFieldProps {
  currentPictureUrl: string | null
  previewUrl: string | null
  selectedFile: File | null
  firstName: string
  lastName: string
  email: string
  busy: boolean
  uploading: boolean
  removing: boolean
  error: string | null
  notice: string | null
  onSelectFile: (file: File | null, errorMessage: string | null) => void
  onUploadNow: () => void
  onRemovePicture: () => void
}

export function ProfilePictureField({
  currentPictureUrl,
  previewUrl,
  selectedFile,
  firstName,
  lastName,
  email,
  busy,
  uploading,
  removing,
  error,
  notice,
  onSelectFile,
  onUploadNow,
  onRemovePicture,
}: ProfilePictureFieldProps) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const displayedPicture = previewUrl ?? currentPictureUrl

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null
    if (!file) {
      onSelectFile(null, null)
      return
    }
    const validationError = validateProfilePictureFile(file)
    if (validationError) {
      if (inputRef.current) {
        inputRef.current.value = ''
      }
      onSelectFile(null, validationError)
      return
    }
    onSelectFile(file, null)
  }

  const clearSelection = () => {
    if (inputRef.current) {
      inputRef.current.value = ''
    }
    onSelectFile(null, null)
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <UserAvatar
            src={displayedPicture}
            firstName={firstName}
            lastName={lastName}
            email={email}
            size="xl"
            shape="rounded"
            tone="navy"
          />
          <div>
            <h2 className="text-sm font-semibold text-charcoal">Profile Picture</h2>
            <p className="mt-1 text-xs text-slate-600">
              Upload a JPG, JPEG, PNG, or WebP photo up to 2 MB.
            </p>
            {selectedFile && (
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-university-50 px-2.5 py-0.5 text-xs font-medium text-university-700 ring-1 ring-university-100">
                Preview ready: {selectedFile.name} (
                {Math.max(1, Math.round(selectedFile.size / 1024))} KB)
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={inputRef}
            id="profile-picture-input"
            type="file"
            accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            disabled={busy}
            className="sr-only"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-university-600 hover:text-university-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <CameraIcon className="h-4 w-4" />
            {currentPictureUrl || selectedFile ? 'Change Picture' : 'Upload Picture'}
          </button>

          {selectedFile && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={onUploadNow}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-university-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-university-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <UploadIcon className="h-3.5 w-3.5" />
                {uploading ? 'Uploading...' : 'Save Photo Now'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={clearSelection}
                className="cursor-pointer rounded-lg px-2.5 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-200/60 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Cancel
              </button>
            </>
          )}

          {currentPictureUrl && !selectedFile && (
            <button
              type="button"
              disabled={busy}
              onClick={onRemovePicture}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <TrashIcon className="h-3.5 w-3.5" />
              {removing ? 'Removing...' : 'Remove Picture'}
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
          {notice}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
        >
          {error}
        </div>
      )}
    </div>
  )
}
