import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import { Prisma } from '@prisma/client'
import { auth } from '../../../../auth'
import { buildInquiryOwnershipWhere, getInquiryOwnershipScopeForRoute } from '@/lib/access/inquiryOwnership'

function normalizeMobile(value: string | null | undefined) {
  const digits = (value ?? '').replace(/\D/g, '')
  if (!digits) return ''
  return digits.length > 10 ? digits.slice(-10) : digits
}

export async function GET(req: NextRequest) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const route = req.nextUrl.searchParams.get('route') === '/followup' ? '/followup' : '/inquiry'
  const ownershipScope = await getInquiryOwnershipScopeForRoute(route)
  if (!ownershipScope.userId) return NextResponse.json({ error: 'You do not have access to inquiries.' }, { status: 403 })

  const mobile = req.nextUrl.searchParams.get('mobile')?.trim() ?? ''
  const customerId = Number(req.nextUrl.searchParams.get('customerId'))
  const excludeInquiryId = Number(req.nextUrl.searchParams.get('excludeInquiryId'))
  const variantIds = (req.nextUrl.searchParams.get('variantIds') ?? '').split(',').map(Number).filter(Number.isFinite)
  const normalizedMobile = normalizeMobile(mobile)

  if (!normalizedMobile && !customerId) return NextResponse.json({ inquiries: [], hasRestrictedMatch: false })

  const whereClauses: Prisma.Sql[] = []
  if (normalizedMobile) {
    whereClauses.push(
      Prisma.sql`(RIGHT(regexp_replace(COALESCE(i.mobileno, ''), '\\D', '', 'g'), 10) = ${normalizedMobile}
        OR RIGHT(regexp_replace(COALESCE(c.cust_mobile, ''), '\\D', '', 'g'), 10) = ${normalizedMobile})`,
    )
  }
  if (customerId) {
    whereClauses.push(Prisma.sql`i.customer_id = ${customerId}`)
  }

  const matchWhere = Prisma.sql`(${Prisma.join(whereClauses, ' OR ')})
    ${excludeInquiryId ? Prisma.sql`AND i.inquiry_id <> ${excludeInquiryId}` : Prisma.empty}`

  // Records outside the assistant's access disclose existence only.
  const restrictedMatches = ownershipScope.restrictToUserId
    ? await prisma.$queryRaw<Array<{ exists: boolean }>>(Prisma.sql`
        SELECT EXISTS (
          SELECT 1 FROM inquiry i
          LEFT JOIN customer c ON c.cust_id = i.customer_id
          WHERE ${matchWhere}
            AND i.assigned_to IS DISTINCT FROM ${ownershipScope.restrictToUserId}
        ) AS "exists"
      `)
    : []
  const hasRestrictedMatch = restrictedMatches[0]?.exists === true

  const rawMatches = await prisma.$queryRaw<Array<{ inquiry_id: number }>>(Prisma.sql`
    SELECT i.inquiry_id
    FROM inquiry i
    LEFT JOIN customer c ON c.cust_id = i.customer_id
    WHERE ${matchWhere}
      ${ownershipScope.restrictToUserId ? Prisma.sql`AND i.assigned_to = ${ownershipScope.restrictToUserId}` : Prisma.empty}
    ORDER BY i.inquiry_id DESC
    LIMIT 20
  `)

  if (rawMatches.length === 0) return NextResponse.json({ inquiries: [], hasRestrictedMatch })

  const rows = await prisma.inquiry.findMany({
    where: {
      AND: [
        { inquiryId: { in: rawMatches.map(row => row.inquiry_id) } },
        ...(ownershipScope.restrictToUserId
          ? [buildInquiryOwnershipWhere(ownershipScope.restrictToUserId, ownershipScope.ownershipMode)]
          : []),
      ],
    },
    include: {
      customer: { select: { custId: true, custName: true, custMobile: true, custEmail: true } },
      assignedToUser: { select: { userName: true, displayName: true } },
      createdByUser: { select: { userName: true, displayName: true } },
      inquiryCarDetails: {
        include: {
          carVariantMaster: { include: { carMakeMaster: true, carModelMaster: true } },
        },
        orderBy: [{ updatedDt: 'desc' }, { inquiryCarDetailsId: 'desc' }],
      },
    },
    orderBy: { inquiryId: 'desc' },
  })

  const enrichedRows = rows.map(row => {
    const matchReasons: string[] = []
    const rowMobile = normalizeMobile(row.customer?.custMobile ?? row.mobileno)
    const hasSameVehicleInterest = variantIds.length > 0
      && row.inquiryCarDetails.some(car => car.fkVariantId && variantIds.includes(car.fkVariantId))

    if (normalizedMobile && rowMobile === normalizedMobile) {
      matchReasons.push('Same mobile')
    }
    if (customerId && row.customer?.custId === customerId) {
      matchReasons.push('Same linked customer')
    }
    if (hasSameVehicleInterest) matchReasons.push('Same vehicle interest')
    if ((row.status ?? '').trim().toLowerCase() !== 'closed') {
      matchReasons.push('Open inquiry')
    }

    return {
      ...row,
      inquiryOwner: row.assignedToUser?.displayName ?? row.assignedToUser?.userName ?? row.createdByUser?.displayName ?? row.createdByUser?.userName ?? 'Unassigned',
      matchReasons,
    }
  })

  return NextResponse.json({ inquiries: enrichedRows, hasRestrictedMatch })
}
