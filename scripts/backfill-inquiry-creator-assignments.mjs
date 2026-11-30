import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { resolve, dirname } from 'node:path'
import { PrismaClient } from '@prisma/client'

const envFile = process.argv.find(value => value.startsWith('--env-file='))?.slice(11)
const backupFile = process.argv.find(value => value.startsWith('--backup='))?.slice(9)
const apply = process.argv.includes('--apply')
if (!envFile) throw new Error('Specify --env-file explicitly.')
const selectedEnv = parseEnv(readFileSync(envFile, 'utf8'))
if (!selectedEnv.DATABASE_URL) throw new Error('Selected environment has no DATABASE_URL.')
// Explicit selection must override any inherited local connection.
process.env.DATABASE_URL = selectedEnv.DATABASE_URL
if (apply && !backupFile) throw new Error('--apply requires --backup=<new file>.')

const prisma = new PrismaClient()
try {
  const result = await prisma.$transaction(async tx => {
    // Serialize this repair with inquiry writes so the backup and verification
    // describe exactly the rows changed. The lock is released at commit/rollback.
    if (apply) await tx.$executeRaw`LOCK TABLE inquiry IN SHARE ROW EXCLUSIVE MODE`
    const candidates = await tx.inquiry.findMany({
      where: { assignedTo: null, createdBy: { not: null }, createdByUser: { isNot: null } },
      select: { inquiryId: true, createdBy: true, assignedTo: true },
      orderBy: { inquiryId: 'asc' },
    })
    const existing = await tx.inquiry.findMany({
      where: { assignedTo: { not: null } },
      select: { inquiryId: true, assignedTo: true },
      orderBy: { inquiryId: 'asc' },
    })
    const byCreator = {}
    for (const row of candidates) byCreator[row.createdBy] = (byCreator[row.createdBy] ?? 0) + 1
    if (!apply) return { mode: 'preview', eligible: candidates.length, byCreator, existingAssignments: existing.length }

    const backupPath = resolve(backupFile)
    mkdirSync(dirname(backupPath), { recursive: true })
    writeFileSync(backupPath, JSON.stringify({
      timestamp: new Date().toISOString(), environmentFile: envFile,
      candidates, existingAssignments: existing,
    }, null, 2), { flag: 'wx' })

    const updated = await tx.$executeRaw`
      UPDATE inquiry AS i SET assigned_to = i.created_by
      FROM user_table AS u
      WHERE i.assigned_to IS NULL AND i.created_by = u.user_id
    `
    if (updated !== candidates.length) throw new Error('Update count mismatch; rolling back.')
    const afterExisting = await tx.inquiry.findMany({
      where: { inquiryId: { in: existing.map(row => row.inquiryId) } },
      select: { inquiryId: true, assignedTo: true }, orderBy: { inquiryId: 'asc' },
    })
    if (JSON.stringify(existing) !== JSON.stringify(afterExisting)) throw new Error('Existing assignments changed; rolling back.')
    const remainingEligible = await tx.inquiry.count({
      where: { assignedTo: null, createdBy: { not: null }, createdByUser: { isNot: null } },
    })
    if (remainingEligible) throw new Error('Eligible unassigned leads remain; rolling back.')
    return { mode: 'applied', updated, byCreator, preservedAssignments: existing.length,
      remainingUnassigned: await tx.inquiry.count({ where: { assignedTo: null } }), backupPath }
  }, { timeout: 120000, maxWait: 15000 })
  console.log(JSON.stringify(result, null, 2))
} finally {
  await prisma.$disconnect()
}
