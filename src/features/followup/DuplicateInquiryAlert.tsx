'use client'

import { useEffect, useState } from 'react'

type Match = {
  inquiryId: number
  inquiryNo?: string | null
  inquiryOwner?: string | null
  status?: string | null
}
type Result = { inquiries: Match[]; hasRestrictedMatch: boolean; error?: string }

export function DuplicateInquiryAlert({ inquiryId, mobile, customerId }: {
  inquiryId: number
  mobile: string | null | undefined
  customerId?: number | null
}) {
  const [result, setResult] = useState<Result | null>(null)
  // Associate results with their input so changing a number never shows a stale warning.
  const query = new URLSearchParams({ route: '/followup', excludeInquiryId: String(inquiryId) })
  const digits = (mobile ?? '').replace(/\D/g, '').slice(-10)
  if (digits.length === 10) query.set('mobile', digits)
  if (customerId) query.set('customerId', String(customerId))
  const lookup = digits.length === 10 || customerId ? query.toString() : ''
  const [resultLookup, setResultLookup] = useState('')

  useEffect(() => {
    if (!lookup) return
    let cancelled = false
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/inquiry/previous?${lookup}`, { signal: controller.signal })
        const payload = await response.json()
        if (cancelled) return
        setResult(response.ok
          ? { inquiries: Array.isArray(payload.inquiries) ? payload.inquiries : [], hasRestrictedMatch: payload.hasRestrictedMatch === true }
          : { inquiries: [], hasRestrictedMatch: false, error: payload.error || 'Could not check existing inquiries. Please try again.' })
      } catch {
        if (cancelled) return
        setResult({ inquiries: [], hasRestrictedMatch: false, error: 'Could not check existing inquiries. Please try again.' })
      }
      if (!cancelled) setResultLookup(lookup)
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
      controller.abort()
    }
  }, [lookup])

  if (!lookup) return null
  if (resultLookup !== lookup || !result) return <div role="status" className="text-sm text-amber-800">Checking existing inquiries for this customer...</div>
  if (result.error) return <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{result.error}</div>
  if (!result.inquiries.length && !result.hasRestrictedMatch) return null

  return (
    <section role="alert" className="min-w-0 rounded-lg border-2 border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 [overflow-wrap:anywhere]">
      <p className="font-bold">An inquiry with this customer or mobile number already exists in the CRM.</p>
      {result.hasRestrictedMatch ? <p className="mt-1">Details of inquiries outside your access are private. Contact your manager for assistance.</p> : null}
      <p className="mt-1">Check the existing inquiry before continuing. You can still save this follow-up.</p>
      {result.inquiries.slice(0, 3).map(match => (
        <p key={match.inquiryId} className="mt-2 rounded border border-amber-200 bg-white p-2">
          {match.inquiryNo || `Inquiry #${match.inquiryId}`} · {match.status || '—'} · Owner: {match.inquiryOwner || 'Unassigned'}
        </p>
      ))}
      {result.inquiries.length > 3 ? <p className="mt-2">+ {result.inquiries.length - 3} more existing inquiries</p> : null}
    </section>
  )
}
