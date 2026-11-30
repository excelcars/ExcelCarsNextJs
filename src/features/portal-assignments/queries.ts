import { prisma } from '@/lib/db/prisma'
import { PORTAL_ASSIGNEE_WHERE } from './assigneePolicy'

export async function getPortalAssignmentSettings() {
  const [sources, users] = await Promise.all([
    prisma.inquirySourceMaster.findMany({
      where: { isActive: true, category: { in: ['Portal', 'Marketplace', 'Directory', 'Owned Website'] } },
      orderBy: [{ reportingSort: 'asc' }, { displayName: 'asc' }],
      select: {
        sourceId: true,
        code: true,
        displayName: true,
        category: true,
        portalAssignment: {
          select: {
            assignedToUserId: true,
            isActive: true,
            updatedAt: true,
          },
        },
      },
    }),
    prisma.userTable.findMany({
      where: PORTAL_ASSIGNEE_WHERE,
      orderBy: [{ displayName: 'asc' }, { userName: 'asc' }, { userId: 'asc' }],
      select: { userId: true, displayName: true, userName: true },
    }),
  ])

  return { sources, users }
}
