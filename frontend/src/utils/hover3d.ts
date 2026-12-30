import { useEffect } from 'react'

const CARD_SELECTOR = [
  '.info-box-3d',
  '.card-3d',
  'section.rounded-2xl',
  'section.rounded-xl',
  'article.rounded-2xl',
  'article.rounded-xl',
  'a.rounded-2xl.border',
  'a.rounded-xl.border',
  'button.rounded-2xl.border',
  'button.rounded-xl.border',
  'div.rounded-2xl.border:not([role="menu"]):not([role="dialog"]):not([role="alert"]):not([role="status"]):not(.fixed):not(.absolute)',
  'div.rounded-xl.border:not([role="menu"]):not([role="dialog"]):not([role="alert"]):not([role="status"]):not(.fixed):not(.absolute)',
  'p.rounded-xl.border-dashed',
].join(', ')

const CHILD_CARD_CHECK_SELECTOR = [
  '.info-box-3d',
  '.card-3d',
  'article.rounded-2xl',
  'article.rounded-xl',
  'section.rounded-2xl',
  'section.rounded-xl',
  'a.rounded-2xl.border',
  'a.rounded-xl.border',
  'button.rounded-2xl.border',
  'button.rounded-xl.border',
  'div.rounded-2xl.border:not([data-plain-box]):not([role="alert"]):not([role="status"])',
  'div.rounded-xl.border:not([data-plain-box]):not([role="alert"]):not([role="status"])',
  'p.rounded-xl.border-dashed',
].join(', ')

const CONTROL_SELECTOR = [
  'button:not(:disabled)',
  'a[href]',
  '[role="button"]:not([aria-disabled="true"])',
  '[role="tab"]:not(:disabled)',
].join(', ')

function isFloatingOrFixedShell(el: HTMLElement): boolean {
  return Boolean(
    el.classList.contains('animate-pulse') ||
      el.classList.contains('hero-banner-cobalt') ||
      el.closest('[role="dialog"]') ||
      el.closest('[role="menu"]') ||
      el.closest('aside[aria-label]') ||
      el.closest('header') ||
      el.closest('[data-no-3d]'),
  )
}

function isTier2ParentCard(el: HTMLElement): boolean {
  if (el.dataset.cardTier === 'parent') return true
  if (el.dataset.cardTier === 'leaf') return false
  // Only classify as a parent wrapper if it genuinely contains nested card elements.
  // Plain text, badges, lists of bullets, inputs, buttons, or <dl> stay crisp Tier 1.
  const nested = el.querySelector<HTMLElement>(CHILD_CARD_CHECK_SELECTOR)
  return Boolean(nested && nested !== el)
}

function classifyCardNode(el: HTMLElement): void {
  if (isFloatingOrFixedShell(el)) return
  if (el.dataset.cardTier === 'leaf' || el.dataset.cardTier === 'parent') return
  el.setAttribute('data-card-tier', isTier2ParentCard(el) ? 'parent' : 'leaf')
}

export function useGlobal3DHover(): void {
  useEffect(() => {
    if (typeof window === 'undefined') return
    const reducedMotionQuery = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    )
    // Skip DOM observer and pointer tilt entirely on touch-only mobile devices.
    if (window.matchMedia('(hover: none) and (pointer: coarse)').matches) {
      return
    }

    let activeLeafCard: HTMLElement | null = null
    let activeParentCard: HTMLElement | null = null
    let activeControl: HTMLElement | null = null
    let rafId = 0
    let classifyRafId = 0
    let pendingEvent: PointerEvent | null = null

    const classifyAllCards = () => {
      classifyRafId = 0
      document.querySelectorAll<HTMLElement>(CARD_SELECTOR).forEach((el) => {
        if (isFloatingOrFixedShell(el)) return
        // Re-evaluate tier when children load asynchronously
        if (!el.hasAttribute('data-lock-tier')) {
          el.setAttribute(
            'data-card-tier',
            isTier2ParentCard(el) ? 'parent' : 'leaf',
          )
        }
      })
    }

    const scheduleClassify = () => {
      if (!classifyRafId) {
        classifyRafId = window.requestAnimationFrame(classifyAllCards)
      }
    }

    classifyAllCards()

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.addedNodes.length > 0 || m.removedNodes.length > 0) {
          scheduleClassify()
          break
        }
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })

    const resetLeafCard = (el: HTMLElement | null) => {
      if (!el) return
      el.style.removeProperty('--mx')
      el.style.removeProperty('--my')
      el.style.removeProperty('--rx')
      el.style.removeProperty('--ry')
      el.removeAttribute('data-3d-hover')
    }

    const resetParentCard = (el: HTMLElement | null) => {
      if (!el) return
      el.removeAttribute('data-parent-hover')
    }

    const resetControl = (el: HTMLElement | null) => {
      if (!el) return
      el.removeAttribute('data-3d-btn')
    }

    const clearAll = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId)
        rafId = 0
      }
      resetLeafCard(activeLeafCard)
      resetParentCard(activeParentCard)
      resetControl(activeControl)
      activeLeafCard = null
      activeParentCard = null
      activeControl = null
    }

    const updateFromPointer = () => {
      rafId = 0
      const e = pendingEvent
      if (!e || reducedMotionQuery.matches) return
      if (e.pointerType === 'touch') return

      const target = e.target as HTMLElement | null
      if (!target) return

      // 1. Tactile 3D push-depth on buttons, links, and tabs
      const control = target.closest<HTMLElement>(CONTROL_SELECTOR)
      if (
        control &&
        !control.closest('[data-no-3d]') &&
        !control.matches(CARD_SELECTOR)
      ) {
        if (activeControl && activeControl !== control) {
          resetControl(activeControl)
        }
        activeControl = control
        control.setAttribute('data-3d-btn', 'true')
      } else if (activeControl) {
        resetControl(activeControl)
        activeControl = null
      }

      // 2. Walk up to classify Tier 1 (leaf) vs Tier 2 (outer parent) cleanly
      let leafCandidate: HTMLElement | null = null
      let parentCandidate: HTMLElement | null = null

      let cursor: HTMLElement | null = target.closest<HTMLElement>(CARD_SELECTOR)
      while (cursor) {
        if (!isFloatingOrFixedShell(cursor)) {
          classifyCardNode(cursor)
          const tier = isTier2ParentCard(cursor) ? 'parent' : 'leaf'
          if (tier === 'leaf' && !leafCandidate) {
            leafCandidate = cursor
          } else if (tier === 'parent' && !parentCandidate) {
            parentCandidate = cursor
          }
        }
        cursor =
          cursor.parentElement?.closest<HTMLElement>(CARD_SELECTOR) ?? null
      }

      if (leafCandidate) {
        if (activeLeafCard && activeLeafCard !== leafCandidate) {
          resetLeafCard(activeLeafCard)
        }
        activeLeafCard = leafCandidate
        const rect = leafCandidate.getBoundingClientRect()
        if (rect.width > 0 && rect.height > 0) {
          const x = e.clientX - rect.left
          const y = e.clientY - rect.top
          const nx = (x / rect.width - 0.5) * 2 // -1..1
          const ny = (y / rect.height - 0.5) * 2 // -1..1
          const maxTilt = rect.width > 520 || rect.height > 360 ? 1.6 : 2.8
          const rx = (-ny * maxTilt).toFixed(2)
          const ry = (nx * maxTilt).toFixed(2)
          leafCandidate.style.setProperty('--mx', `${Math.round(x)}px`)
          leafCandidate.style.setProperty('--my', `${Math.round(y)}px`)
          leafCandidate.style.setProperty('--rx', `${rx}deg`)
          leafCandidate.style.setProperty('--ry', `${ry}deg`)
          leafCandidate.setAttribute('data-3d-hover', 'true')
        }
      } else if (activeLeafCard) {
        resetLeafCard(activeLeafCard)
        activeLeafCard = null
      }

      if (parentCandidate) {
        if (activeParentCard && activeParentCard !== parentCandidate) {
          resetParentCard(activeParentCard)
        }
        activeParentCard = parentCandidate
        parentCandidate.setAttribute('data-parent-hover', 'true')
      } else if (activeParentCard) {
        resetParentCard(activeParentCard)
        activeParentCard = null
      }
    }

    const handlePointerMove = (e: PointerEvent) => {
      pendingEvent = e
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateFromPointer)
      }
    }

    document.addEventListener('pointermove', handlePointerMove, {
      passive: true,
    })
    document.addEventListener('pointerleave', clearAll)
    window.addEventListener('blur', clearAll)

    return () => {
      observer.disconnect()
      if (classifyRafId) {
        window.cancelAnimationFrame(classifyRafId)
      }
      clearAll()
      document.removeEventListener('pointermove', handlePointerMove)
      document.removeEventListener('pointerleave', clearAll)
      window.removeEventListener('blur', clearAll)
    }
  }, [])
}
