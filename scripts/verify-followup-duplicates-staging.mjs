import assert from 'node:assert/strict'
import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { PrismaClient } from '@prisma/client'

const staging = parseEnv(readFileSync('.env.staging.local', 'utf8'))
const production = parseEnv(readFileSync('.env.production.local', 'utf8'))
const identity = value => { const url = new URL(value); return url.hostname.replace('-pooler.', '.') + url.pathname }
assert.notEqual(identity(staging.DATABASE_URL), identity(production.DATABASE_URL), 'Refusing production database')
const db = new PrismaClient({ datasourceUrl: staging.DATABASE_URL })
const file = 'storage/followup-duplicates-staging-fixtures.json'
try {
  const users = await db.userTable.findMany({
    where: { userName: { in: ['InquiryAssistant', 'SystemAdmin'] }, status: 'Active' },
    select: { userId: true, userName: true, roleName: true, roleId: true },
  })
  const assistant = users.find(user => user.userName === 'InquiryAssistant' && user.roleName === 'InquiryAssistant')
  const admin = users.find(user => user.userName === 'SystemAdmin' && user.roleName === 'SystemAdmin')
  assert.ok(assistant && admin, 'Both staging role accounts must be active')
  const grants = await db.accessFunctionRole.findMany({
    where: { roleId: { in: [assistant.roleId, admin.roleId] } },
    select: { roleId: true, accessFunction: { select: { accessFunctionName: true } } },
  })
  console.log(JSON.stringify({ roleAccess: users.map(user => ({ userName: user.userName, roleId: user.roleId, followupAllowed: grants.some(grant => grant.roleId === user.roleId && grant.accessFunction.accessFunctionName === 'Followup_Management') })) }))
  if (process.argv.includes('--verify-restored')) {
    const original = ['Admin', 'Configuration', 'Customer_Management', 'FollowUp_Management', 'Home', 'Inquiry_Management', 'Report', 'Stock_Report', 'Todays_Inquiry_Followup_Report'].sort()
    const current = grants.filter(grant => grant.roleId === assistant.roleId).map(grant => grant.accessFunction.accessFunctionName).sort()
    assert.deepEqual(current, original, 'Assistant permissions were not fully restored')
    const events = await db.roleAccessAudit.findMany({ where: { roleId: assistant.roleId }, orderBy: { changedAt: 'desc' }, take: 2, select: { changedAt: true, addedFunctionNamesCsv: true, removedFunctionNamesCsv: true } })
    console.log(JSON.stringify({ assistantOriginalPermissionsRestored: true, auditEvents: events }, null, 2))
  }
  if (existsSync(file)) {
    const saved = JSON.parse(readFileSync(file, 'utf8'))
    assert.equal(saved.databaseIdentity, identity(staging.DATABASE_URL), 'Fixture database mismatch')
    const rows = await db.inquiry.findMany({ where: { inquiryId: { in: saved.records.map(row => row.inquiryId) } }, select: { inquiryId: true, inquiryNo: true, customerNameLegacy: true, mobileno: true, assignedTo: true } })
    assert.equal(rows.length, saved.records.length, 'Saved fixtures are incomplete; inspect before rerunning')
    console.log(JSON.stringify({ environment: 'staging', users, records: rows }, null, 2))
  } else {
    const mobile = { duplicate: '0000007311', assistantUnique: '0000007312', adminUnique: '0000007313' }
    const conflicts = await db.$queryRaw`SELECT COUNT(*)::int AS count FROM inquiry i LEFT JOIN customer c ON c.cust_id = i.customer_id WHERE RIGHT(regexp_replace(COALESCE(i.mobileno, ''), '\\D', '', 'g'), 10) IN ('0000007311', '0000007312', '0000007313') OR RIGHT(regexp_replace(COALESCE(c.cust_mobile, ''), '\\D', '', 'g'), 10) IN ('0000007311', '0000007312', '0000007313')`
    assert.equal(conflicts[0].count, 0, 'Fixture mobiles must be unused')
    const tag = `STAGING-DUP-QA-${Date.now()}`
    const cases = [
      ['Assistant duplicate A', mobile.duplicate, assistant.userId],
      ['Assistant duplicate B', mobile.duplicate, assistant.userId],
      ['Admin duplicate private', mobile.duplicate, admin.userId],
      ['Assistant unique', mobile.assistantUnique, assistant.userId],
      ['Admin unique', mobile.adminUnique, admin.userId],
    ]
    const records = await db.$transaction(async tx => {
      const rows = []
      for (const [label, mobileno, userId] of cases) {
        rows.push(await tx.inquiry.create({ data: {
          inquiryNo: `${tag}-${rows.length + 1}`, customerNameLegacy: `STAGING QA ${label}`,
          mobileno, assignedTo: userId, createdBy: userId, dateOfInquiry: new Date(),
          classification: 'Warm', status: 'FollowUp', followUpDate: new Date(),
          createdDt: new Date(), remark: 'Synthetic staging duplicate-alert verification. No customer messages. Do not use as a real lead.',
        }, select: { inquiryId: true, inquiryNo: true, customerNameLegacy: true, mobileno: true, assignedTo: true } }))
      }
      return rows
    })
    mkdirSync('storage', { recursive: true })
    writeFileSync(file, JSON.stringify({ databaseIdentity: identity(staging.DATABASE_URL), createdAt: new Date().toISOString(), records }, null, 2))
    console.log(JSON.stringify({ environment: 'staging', users, records }, null, 2))
  }
} finally {
  await db.$disconnect()
}
