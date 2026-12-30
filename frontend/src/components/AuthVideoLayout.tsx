import type { ReactNode } from 'react'

interface AuthVideoLayoutProps {
  children: ReactNode
  maxWidthClass?: string
}

export function AuthVideoLayout({
  children,
  maxWidthClass = 'max-w-md',
}: AuthVideoLayoutProps) {
  return (
    <main className="relative flex min-h-[calc(100svh-4rem)] w-full items-center justify-center overflow-hidden bg-navy-950 px-4 py-8 sm:px-6 sm:py-12">
      {/* Static poster fallback (always visible before video loads and under prefers-reduced-motion) */}
      <img
        src="/auth-bg-poster.jpg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center"
      />

      {/* Silent looping background video (audio track stripped from source file) */}
      <video
        aria-hidden="true"
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        poster="/auth-bg-poster.jpg"
        className="pointer-events-none absolute inset-0 h-full w-full transform-gpu object-cover object-center motion-reduce:hidden"
      >
        <source src="/auth-bg.mp4?v=2" type="video/mp4" />
      </video>

      {/* Subtle navy gradient vignette to keep the card crisp without hiding the scene */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-navy-950/55 via-navy-950/30 to-navy-950/60"
      />

      <div className={`relative z-10 w-full ${maxWidthClass}`}>{children}</div>
    </main>
  )
}
