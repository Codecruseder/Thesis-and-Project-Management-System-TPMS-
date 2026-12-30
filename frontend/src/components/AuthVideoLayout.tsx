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
    <main className="relative flex min-h-[calc(100svh-4rem)] w-full items-center justify-center overflow-hidden bg-navy-950 px-5 py-6 sm:px-6 sm:py-8">
      {/* Static poster fallback (always visible before video loads and under prefers-reduced-motion) */}
      <img
        src="/auth-bg-poster.jpg"
        alt=""
        aria-hidden="true"
        fetchPriority="high"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center brightness-[1.03] contrast-[1.08] saturate-[1.35]"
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
        className="pointer-events-none absolute inset-0 h-full w-full transform-gpu object-cover object-center brightness-[1.03] contrast-[1.08] saturate-[1.35] motion-reduce:hidden"
      >
        <source src="/auth-bg.mp4?v=2" type="video/mp4" />
      </video>

      {/* Light navy edge vignette so colors stay rich while the card remains crisp */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-navy-950/30 via-transparent to-navy-950/40"
      />

      <div className={`relative z-10 w-full ${maxWidthClass}`}>{children}</div>
    </main>
  )
}
