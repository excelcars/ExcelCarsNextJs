import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import test from 'node:test'
import ts from 'typescript'
import * as jsxRuntime from 'react/jsx-runtime'
import { Prisma } from '@prisma/client'
import { FOLLOWUP_LEGACY_SUB_STATUS_OPTIONS } from '../src/lib/inquiryFollowupValidation.ts'
import { customerNamesMatch } from '../src/features/inquiry/customerIdentity.ts'

function load(path, imports, globals = {}) {
  const source = ts.transpileModule(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText
  const compiledModule = { exports: {} }
  runInNewContext(source, { ...globals, module: compiledModule, exports: compiledModule.exports, console, process: { env: { NODE_ENV: 'test' } }, require(name) {
    assert.ok(name in imports, `Unexpected import in ${path}: ${name}`)
    return imports[name]
  } })
  return compiledModule.exports
}
const plain = value => JSON.parse(JSON.stringify(value))
const ownershipImports = prisma => ({
  '@/lib/db/prisma': { prisma },
  '@/lib/access/accessControl': { getAuthorizedUserIdForRoute: async () => 7 },
})
const ownership = load('src/lib/access/inquiryOwnership.ts', ownershipImports({}))
const appointments = load('src/lib/inquiryAppointments.ts', {})

function previousInquiryRoute({ restricted = true, hidden = false, rows = [], authorized = true, signedIn = true, allowedRoute } = {}) {
  const queries = [], detailQueries = [], routes = []
  const api = load('app/api/inquiry/previous/route.ts', {
    'next/server': { NextResponse: { json: (body, options) => ({ body: plain(body), status: options?.status ?? 200 }) } },
    '@prisma/client': { Prisma },
    '../../../../auth': { auth: async () => signedIn ? {} : null },
    '@/lib/access/inquiryOwnership': {
      buildInquiryOwnershipWhere: ownership.buildInquiryOwnershipWhere,
      getInquiryOwnershipScopeForRoute: async route => {
        routes.push(route)
        return { userId: authorized && (!allowedRoute || allowedRoute === route) ? 7 : null, restrictToUserId: restricted ? 7 : null, ownershipMode: 'assigned-only' }
      },
    },
    '@/lib/db/prisma': { prisma: {
      $queryRaw: async sql => {
        queries.push(sql)
        return sql.sql.includes('SELECT EXISTS') ? [{ exists: hidden }] : rows.map(row => ({ inquiry_id: row.inquiryId }))
      },
      inquiry: { findMany: async args => { detailQueries.push(args); return rows } },
    } },
  })
  return { get: query => api.GET({ nextUrl: new URL(`https://crm.test/api/inquiry/previous?${query}`) }), queries, detailQueries, routes }
}

test('follow-up duplicate lookup uses its own permission and preserves restricted ownership and self exclusion', async () => {
  const route = previousInquiryRoute({ allowedRoute: '/followup', hidden: true })
  const result = await route.get('route=%2Ffollowup&mobile=9637748994&excludeInquiryId=42')
  assert.equal(result.status, 200)
  assert.deepEqual(result.body, { inquiries: [], hasRestrictedMatch: true })
  assert.deepEqual(route.routes, ['/followup'])
  for (const query of route.queries) {
    assert.match(query.sql, /i\.inquiry_id <> \?/)
    assert.ok(query.values.includes(42))
  }
  assert.match(route.queries[1].sql, /i\.assigned_to = \?/)
  assert.equal((await previousInquiryRoute({ allowedRoute: '/inquiry' }).get('route=%2Ffollowup&mobile=9637748994')).status, 403)
  const invalid = previousInquiryRoute({ allowedRoute: '/followup' })
  assert.equal((await invalid.get('route=%2Frto&mobile=9637748994')).status, 403)
  assert.deepEqual(invalid.routes, ['/inquiry'])
})

function duplicateAlert(fetch) {
  let cursor, effect, cleanup, dependencies, timer
  const states = []
  const react = {
    useState(initial) {
      const slot = cursor++
      if (!(slot in states)) states[slot] = initial
      return [states[slot], value => { states[slot] = value }]
    },
    useEffect(callback, next) {
      if (!dependencies || next.some((value, i) => value !== dependencies[i])) {
        effect = callback
        dependencies = next
      }
    },
  }
  const { DuplicateInquiryAlert } = load('src/features/followup/DuplicateInquiryAlert.tsx', {
    react, 'react/jsx-runtime': jsxRuntime,
  }, {
    URLSearchParams, AbortController, fetch,
    setTimeout: callback => { timer = callback; return 1 },
    clearTimeout: () => { timer = undefined },
  })
  return {
    render(props = { inquiryId: 42, mobile: '+91 96377 48994' }) {
      cursor = 0
      const tree = DuplicateInquiryAlert(props)
      if (effect) {
        cleanup?.()
        const next = effect
        effect = undefined
        cleanup = next()
      }
      return tree
    },
    run: () => { const next = timer; timer = undefined; return next?.() },
    unmount: () => cleanup?.(),
  }
}
function alertText(tree) {
  if (tree == null || typeof tree === 'boolean') return ''
  if (Array.isArray(tree)) return tree.map(alertText).join(' ')
  return typeof tree === 'object' ? alertText(tree.props?.children) : String(tree)
}

test('follow-up alert normalizes mobile, excludes self and displays allowed owner details', async () => {
  let requested
  const ui = duplicateAlert(async url => {
    requested = new URL(url, 'https://crm.test')
    return { ok: true, json: async () => ({ inquiries: [{ inquiryId: 8, inquiryNo: 'INQ/8', inquiryOwner: 'Employee Two', status: 'FollowUp' }] }) }
  })
  assert.equal(ui.render().props.role, 'status')
  await ui.run()
  assert.equal(requested.searchParams.get('mobile'), '9637748994')
  assert.equal(requested.searchParams.get('excludeInquiryId'), '42')
  assert.equal(requested.searchParams.get('route'), '/followup')
  const tree = ui.render()
  assert.equal(tree.props.role, 'alert')
  assert.match(alertText(tree), /INQ\/8.*Employee Two/)
  assert.match(alertText(tree), /You can still save this follow-up/)
  ui.unmount()
})

test('follow-up alert warns about restricted matches without rendering private details', async () => {
  const ui = duplicateAlert(async () => ({ ok: true, json: async () => ({ inquiries: [], hasRestrictedMatch: true }) }))
  ui.render()
  await ui.run()
  assert.match(alertText(ui.render()), /already exists/)
  assert.match(alertText(ui.render()), /outside your access are private/)
  assert.doesNotMatch(alertText(ui.render()), /Owner:/)
  ui.unmount()
})

test('follow-up alert stays absent for no match or incomplete mobile and supports linked customers', async () => {
  const requests = []
  const ui = duplicateAlert(async url => { requests.push(url); return { ok: true, json: async () => ({ inquiries: [], hasRestrictedMatch: false }) } })
  ui.render()
  await ui.run()
  assert.equal(ui.render(), null)
  assert.equal(ui.render({ inquiryId: 42, mobile: '963' }), null)
  await ui.run()
  assert.equal(requests.length, 1)
  const linked = { inquiryId: 42, mobile: '', customerId: 9 }
  ui.render(linked)
  await ui.run()
  assert.equal(new URL(requests[1], 'https://crm.test').searchParams.get('customerId'), '9')
  assert.equal(ui.render(linked), null)
  ui.unmount()
})

test('follow-up alert reports failed checks instead of implying no duplicates', async () => {
  for (const fetch of [async () => { throw new Error('offline') }, async () => ({ ok: false, json: async () => ({ error: 'Access denied' }) })]) {
    const ui = duplicateAlert(fetch)
    ui.render()
    await ui.run()
    assert.equal(ui.render().props.role, 'alert')
    assert.match(alertText(ui.render()), /Could not check|Access denied/)
    ui.unmount()
  }
})

test('changing the mobile hides stale warnings and ignores a late response after cancellation', async () => {
  let resolveFirst, firstSignal, calls = 0
  const ui = duplicateAlert(async (url, options) => {
    if (++calls === 1) {
      firstSignal = options.signal
      return new Promise(resolve => { resolveFirst = resolve })
    }
    return { ok: true, json: async () => ({ inquiries: [], hasRestrictedMatch: false }) }
  })
  ui.render()
  const first = ui.run()
  const changed = { inquiryId: 43, mobile: '9876543210' }
  assert.equal(ui.render(changed).props.role, 'status')
  assert.equal(firstSignal.aborted, true)
  await ui.run()
  resolveFirst({ ok: true, json: async () => ({ inquiries: [], hasRestrictedMatch: true }) })
  await first
  assert.equal(ui.render(changed), null)
  ui.unmount()
})

test('assistant gets existence-only alert for another assignee or unassigned inquiries', async () => {
  const route = previousInquiryRoute({ hidden: true })
  const result = await route.get('mobile=%2B91%209637748994&excludeInquiryId=42')
  assert.deepEqual(result.body, { inquiries: [], hasRestrictedMatch: true })
  assert.equal(route.detailQueries.length, 0)
  const [existence, visible] = route.queries
  assert.match(existence.sql, /SELECT EXISTS/)
  assert.match(existence.sql, /assigned_to IS DISTINCT FROM \?/)
  assert.doesNotMatch(existence.sql, /LIMIT/)
  assert.match(existence.sql, /c\.cust_mobile/)
  assert.match(existence.sql, /'\\D'/)
  assert.ok(existence.values.includes('9637748994'))
  assert.match(existence.sql, /i\.inquiry_id <> \?/)
  assert.ok(existence.values.includes(42))
  assert.match(visible.sql, /i\.assigned_to = \?[\s\S]*LIMIT 20/)
})

test('assistant keeps details for own matches while other matches disclose only existence', async () => {
  const row = { inquiryId: 1, mobileno: '9637748994', customer: null, inquiryCarDetails: [], status: 'Open' }
  const route = previousInquiryRoute({ hidden: true, rows: [row] })
  const result = await route.get('mobile=9637748994')
  assert.equal(result.body.hasRestrictedMatch, true)
  assert.equal(result.body.inquiries[0].inquiryId, 1)
  assert.deepEqual(plain(route.detailQueries[0].where.AND[1]), { assignedTo: 7 })
})

test('no duplicate returns no warning; admin lookup retains unrestricted details', async () => {
  const empty = await previousInquiryRoute().get('mobile=9637748994')
  assert.deepEqual(empty.body, { inquiries: [], hasRestrictedMatch: false })
  const row = { inquiryId: 2, mobileno: '9637748994', customer: null, inquiryCarDetails: [], status: 'Closed' }
  const admin = previousInquiryRoute({ restricted: false, rows: [row] })
  assert.equal((await admin.get('mobile=9637748994')).body.inquiries[0].inquiryId, 2)
  assert.equal(admin.queries.length, 1)
  assert.doesNotMatch(admin.queries[0].sql, /assigned_to/)
  assert.equal(admin.detailQueries[0].where.AND.length, 1)
})

test('previous inquiry lookup still requires authorization and ignores empty input', async () => {
  for (const [options, status] of [[{ signedIn: false }, 401], [{ authorized: false }, 403]]) {
    const route = previousInquiryRoute(options)
    assert.equal((await route.get('mobile=9637748994')).status, status)
    assert.equal(route.queries.length, 0)
  }
  const route = previousInquiryRoute()
  assert.deepEqual((await route.get('')).body, { inquiries: [], hasRestrictedMatch: false })
  assert.equal(route.queries.length, 0)
})

for (const [roleId, roleName, restricted] of [[4, 'InquiryAssistant', true], [1, 'SystemAdmin', false], [2, 'SuperAdmin', false]]) {
  test(`${roleName}: enquiry access follows saved assignment after reassignment`, async () => {
    let where
    const policy = load('src/lib/access/inquiryOwnership.ts', ownershipImports({
      userTable: { findUnique: async () => ({ roleId, roleName }) },
      inquiry: { findFirst: async args => { where = args.where; return null } },
    }))
    const scope = await policy.getInquiryOwnershipScopeForRoute('/inquiry')
    assert.equal(scope.restricted, restricted)
    assert.equal(scope.restrictToUserId, restricted ? 7 : null)
    assert.equal(await policy.canAccessInquiryByOwnership(10, '/inquiry'), !restricted)
    if (restricted) assert.deepEqual(plain(where), { AND: [{ inquiryId: 10 }, { assignedTo: 7 }] })
  })
}

function inquiryQueries(prisma) {
  return load('src/features/inquiry/queries.ts', {
    '@/lib/db/prisma': { prisma }, '@/lib/access/inquiryOwnership': ownership,
    './sourceMaster.server': {}, './locationMaster.server': {},
    '@/lib/inquiryFollowupValidation': { FOLLOWUP_LEGACY_SUB_STATUS_OPTIONS },
  })
}
const inquiryFilters = {
  search: '', status: 'All', classification: 'All', source: 'All', locationId: '', location: '',
  subStatus: 'All', followUpDate: '', inquiryDate: '', visitedDate: '', budgetMin: '', budgetMax: '',
  makeId: '', modelId: '', variantId: '', quickFilter: 'all', page: 1,
}
const followupFilters = {
  search: '', classification: 'All', contactOutcome: '', customerName: '', inquiryDateFrom: '', inquiryDateTo: '',
  followUpDateFrom: '', followUpDateTo: '', visitedDateFrom: '', visitedDateTo: '', budgetFrom: '', budgetTo: '',
  status: 'FollowUp', subStatus: '', website: '', customerMobile: '', userId: '', makeId: '', modelId: '', variantId: '', page: 1,
}

test('enquiry and follow-up suggestions include appointment, legacy, and custom sub-statuses without duplicate labels', async () => {
  const api = inquiryQueries({ inquiry: { findMany: async () => [
    { subStatus: 'appointment fixed' }, { subStatus: 'Visit scheduled' },
    { subStatus: 'Deal done' }, { subStatus: ' Partner checking stock ' },
    { subStatus: 'PARTNER CHECKING STOCK' }, { subStatus: '' }, { subStatus: null },
  ] } })
  const options = await api.getInquirySubStatusSuggestions()
  for (const expected of ['Appointment Fixed', 'Call Later', 'Visited', 'Visit scheduled', 'Already Bought Car', 'Deal Done', 'Partner checking stock']) {
    assert.ok(options.includes(expected), expected)
  }
  assert.equal(new Set(options.map(value => value.toLowerCase())).size, options.length)
  assert.equal(options.filter(value => value.toLowerCase() === 'appointment fixed').length, 1)
  assert.equal(options.filter(value => value.toLowerCase() === 'deal done').length, 1)
})

test('follow-up defaults to my assignments, preserves explicit admin scopes, and enforces assistant restrictions', async () => {
  const { resolveFollowupUserId } = load('src/features/followup/userScope.ts', {})
  const admin = { userId: 7, restrictToUserId: null }
  const assistant = { userId: 7, restrictToUserId: 7 }
  assert.equal(resolveFollowupUserId(undefined, admin), '7')
  assert.equal(resolveFollowupUserId('', admin), '7')
  assert.equal(resolveFollowupUserId('all', admin), 'all')
  assert.equal(resolveFollowupUserId('8', admin), '8')
  assert.equal(resolveFollowupUserId(undefined, admin, '7'), 'all')
  for (const requested of [undefined, 'all', '8']) assert.equal(resolveFollowupUserId(requested, assistant, '7'), '7')

  const api = load('src/features/followup/queries.ts', {
    '@/lib/db/prisma': { prisma: { inquiry: {
      findMany: async args => { calls.push(args.where); return [] }, count: async () => 0,
    } } },
    '@/lib/access/inquiryOwnership': ownership, '@/lib/inquiryAppointments': appointments,
  })
  const calls = []
  for (const userId of ['7', '8', 'all']) {
    for (const classification of ['All', 'Hot', 'Warm', 'Cold']) {
      const filters = { ...followupFilters, userId, classification }
      await api.listFollowupQueue(filters)
      await api.listFollowupsForExport(filters)
      const [listed, exported] = calls.splice(0)
      assert.deepEqual(plain(listed), plain(exported))
      assert.equal(listed.classification, classification === 'All' ? undefined : classification)
      if (userId === 'all') assert.equal(listed.AND, undefined)
      else assert.deepEqual(plain(listed.AND), [{ assignedTo: Number(userId) }])
    }
  }
})

test('new/unattended queue carries old untouched leads forward and shares list, count and export scopes', async () => {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const daysAgo = days => { const date = new Date(today); date.setDate(date.getDate() - days); return date }
  const records = [
    { inquiryId: 1, dateOfInquiry: today, status: 'Open', assignedTo: 7, followupInquiry: [] },
    { inquiryId: 2, dateOfInquiry: daysAgo(1), status: 'Open', assignedTo: 7, followupInquiry: [] },
    { inquiryId: 3, dateOfInquiry: daysAgo(10), status: 'Open', assignedTo: 8, followupInquiry: [] },
    { inquiryId: 4, dateOfInquiry: daysAgo(30), status: 'Open', assignedTo: null, followupInquiry: [] },
    { inquiryId: 5, dateOfInquiry: daysAgo(1), status: 'FollowUp', assignedTo: 7, followupInquiry: [{}] },
    { inquiryId: 6, dateOfInquiry: daysAgo(10), status: 'Open', assignedTo: 7, followupInquiry: [{}] },
    ...['Closed', 'Booked', 'Converted'].map((status, i) => ({ inquiryId: 7 + i, dateOfInquiry: daysAgo(10), status, assignedTo: 7, followupInquiry: [] })),
    { inquiryId: 10, dateOfInquiry: today, status: 'Closed', assignedTo: 7, followupInquiry: [{}] },
    { inquiryId: 11, dateOfInquiry: daysAgo(-1), status: 'Open', assignedTo: 7, followupInquiry: [] },
  ]
  function matches(row, where) {
    return Object.entries(where).every(([key, value]) => {
      if (key === 'AND') return value.every(condition => matches(row, condition))
      if (key === 'OR') return value.some(condition => matches(row, condition))
      if (key === 'followupInquiry') return row.followupInquiry.length === 0
      if (key === 'dateOfInquiry') return (!value.gte || row[key] >= value.gte) && (!value.lt || row[key] < value.lt)
      if (value && typeof value === 'object' && 'not' in value) return row[key] != null && row[key] !== value.not
      return row[key] === value
    })
  }
  let listWhere, countWhere, orderBy
  const api = inquiryQueries({ inquiry: {
    findMany: async args => {
      listWhere = args.where; orderBy = args.orderBy
      return records.filter(row => matches(row, args.where))
    },
    count: async args => { countWhere = args.where; return records.filter(row => matches(row, args.where)).length },
  } })
  for (const [scope, expected] of [
    [{}, [1, 2, 3, 4, 10]], [{ userId: '7' }, [1, 2, 10]],
    [{ excludeUserId: '7' }, [3, 4]], [{ restrictToUserId: 7, userId: '8', excludeUserId: '7' }, [1, 2, 10]],
  ]) {
    const filters = { ...inquiryFilters, quickFilter: 'newUnattended', ...scope }
    const result = await api.listInquiries(filters)
    assert.deepEqual(Array.from(result.rows, row => row.inquiryId), expected)
    assert.equal(result.total, expected.length)
    assert.deepEqual(plain(listWhere), plain(countWhere))
    const exported = await api.listInquiriesForExport(filters)
    assert.deepEqual(Array.from(exported, row => row.inquiryId), expected)
    assert.deepEqual(plain(orderBy), [{ dateOfInquiry: { sort: 'asc', nulls: 'last' } }, { inquiryId: 'asc' }])
  }
})

test('new/unattended dashboard totals and links include old Open leads without follow-up history', async () => {
  let query
  const api = load('src/features/dashboard/queries.ts', {
    '@/lib/db/prisma': { prisma: { $queryRaw: async value => { query = value; return [{ fresh: 5, own_fresh: 3 }] } } },
    '@prisma/client': { Prisma }, '@/lib/inquiryAppointments': appointments,
  })
  const rows = await api.getLegacyLeadDetails({ userId: 7, roleId: 1 })
  const row = rows.find(row => row.label === 'New / Unattended Lead')
  assert.equal(row.total, 5)
  assert.equal(row.own, 3)
  assert.equal(row.other, 2)
  for (const href of [row.href, row.ownHref, row.otherHref]) {
    const params = new URL(href, 'https://example.test').searchParams
    assert.equal(params.get('quickFilter'), 'newUnattended')
    assert.equal(params.has('inquiryDate'), false)
  }
  assert.equal(new URL(row.ownHref, 'https://example.test').searchParams.get('userId'), '7')
  assert.equal(new URL(row.otherHref, 'https://example.test').searchParams.get('excludeUserId'), '7')
  for (const clause of query.sql.split('\n').filter(line => /AS (?:own_)?fresh,/.test(line))) {
    assert.match(clause, /status = 'Open' AND date_of_inquiry < \?/)
    assert.match(clause, /NOT EXISTS \(SELECT 1 FROM followup_inquiry f WHERE f.fk_inquiry_id = inquiry.inquiry_id\)/)
  }
})

for (const kind of ['inquiry', 'followup']) {
  test(`${kind}: list and export use identical ownership filters and cannot override assistant scope`, async () => {
    const queries = []
    const prisma = { inquiry: { findMany: async args => { queries.push(args); return [] }, count: async () => 0 } }
    const api = kind === 'inquiry' ? inquiryQueries(prisma) : load('src/features/followup/queries.ts', {
      '@/lib/db/prisma': { prisma }, '@/lib/access/inquiryOwnership': ownership, '@/lib/inquiryAppointments': appointments,
    })
    const list = kind === 'inquiry' ? api.listInquiries : api.listFollowupQueue
    const exportRows = kind === 'inquiry' ? api.listInquiriesForExport : api.listFollowupsForExport
    const base = kind === 'inquiry' ? inquiryFilters : followupFilters
    for (const filters of [{ userId: '8' }, { excludeUserId: '7' }, { restrictToUserId: 7, userId: '8', excludeUserId: '7' }]) {
      await list({ ...base, ...filters })
      await exportRows({ ...base, ...filters })
      const [rows, exported] = queries.splice(0)
      assert.deepEqual(plain(rows.where), plain(exported.where))
      const expected = filters.restrictToUserId ? { assignedTo: 7 } : filters.userId ? { assignedTo: 8 }
        : { OR: [{ assignedTo: null }, { assignedTo: { not: 7 } }] }
      assert.deepEqual(plain(rows.where.AND), [expected])
      assert.ok(rows.select.assignedToUser.select.employee)
    }
  })
}

test('dropdown includes active users of all roles without requiring employee links', async () => {
  let args
  const rows = [{ userId: 7, empId: null, userName: 'assistant', displayName: null, employee: null }]
  const api = inquiryQueries({ userTable: { findMany: async query => { args = query; return rows } } })
  assert.equal(await api.getInquiryAssistants(), rows)
  assert.deepEqual(plain(args.where), { status: 'Active' })
  assert.ok(args.select.userId && args.select.employee.select.empFirstName)
})

test('due notifications exclude enquiries created by the user but assigned elsewhere and archive stale tasks', async () => {
  let where, archived
  const db = {
    inquiry: { findMany: async args => { where = args.where; return [] } },
    userNotification: { updateMany: async args => { archived = args.where } },
  }
  const api = load('src/features/notifications/service.ts', { '@/lib/db/prisma': { prisma: db } })
  await api.syncFollowupNotificationsForUser(7, db)
  assert.equal(where.assignedTo, 7)
  assert.equal(where.OR, undefined)
  assert.equal(archived.recipientUserId, 7)
  assert.deepEqual(plain(archived.entityId), { notIn: [] })
})

test('today report enforces the same assignment restriction as the follow-up queue', async () => {
  let where
  const contract = load('src/features/reports/today/queryContract.ts', {})
  const dates = load('src/features/reports/today/date.ts', {})
  const api = load('src/features/reports/today/queries.ts', {
    '@/lib/db/prisma': { prisma: { followupInquiry: { findMany: async args => { where = args.where; return [] } } } },
    '@/lib/access/inquiryOwnership': ownership, '@/lib/listFormatters': {}, './date': dates, './queryContract': contract,
  })
  await api.listTodayFollowups({ fromDate: '2026-11-18', toDate: '2026-11-18', userId: 8, restrictToUserId: 7 })
  assert.deepEqual(plain(where.inquiry), { assignedTo: 7 })
})

for (const restrictToUserId of [null, 7]) {
  test(`dashboard: ${restrictToUserId ? 'assistant' : 'admin'} scopes counts, followups, sources and regions consistently`, async () => {
    const calls = []
    const prisma = {
      inquiry: {
        count: async args => { calls.push(args); return 0 },
        findMany: async args => { calls.push(args); return [] },
      },
      inquirySourceMaster: { findMany: async args => { calls.push(args); return [] } },
    }
    const api = load('src/features/dashboard/queries.ts', {
      '@/lib/db/prisma': { prisma }, '@prisma/client': { Prisma }, '@/lib/inquiryAppointments': appointments,
    })
    await api.getDashboardStats({ restrictToUserId, includeInventory: false, includeLoan: false, includeInsurance: false, includeRto: false })
    await api.getPendingFollowups(null, restrictToUserId)
    await api.getLeadSourceBreakdown(restrictToUserId)
    await api.getLeadRegionBreakdowns(restrictToUserId)
    for (const call of calls) {
      const scope = call.where.inquiries?.some ?? call.where
      assert.equal(scope.assignedTo, restrictToUserId ?? undefined)
      if (call.select?._count) assert.deepEqual(plain(call.select._count.select.inquiries.where), restrictToUserId ? { assignedTo: 7 } : {})
    }
  })
}

test('legacy dashboard aggregate counts assignees, restricts assistant SQL, and provides other-record links', async () => {
  let query
  const api = load('src/features/dashboard/queries.ts', {
    '@/lib/db/prisma': { prisma: { $queryRaw: async sql => { query = sql; return [{ all: 3, own_all: 1 }] } } },
    '@prisma/client': { Prisma }, '@/lib/inquiryAppointments': appointments,
  })
  const admin = await api.getLegacyLeadDetails({ userId: 7, roleId: 2 })
  assert.equal(admin[0].other, 2)
  assert.match(admin[0].otherHref, /excludeUserId=7/)
  assert.doesNotMatch(query.sql, /created_by/)
  const own = await api.getLegacyLeadDetails({ userId: 7, roleId: 4 })
  assert.equal(own[0].total, 1)
  assert.equal(own[0].other, 0)
  assert.match(query.sql, /FROM inquiry\s+WHERE assigned_to = \?/)
})

test('creation persists creator assignment; reassignment and clearing survive subsequent reads', async () => {
  let row, savedInquiryData, allowed = true, owned = true
  const revalidated = []
  const db = {
    inquirySourceMaster: { findUnique: async () => ({ sourceId: 1, code: 'WalkIn', displayName: 'Walk In', isActive: true }) },
    customer: { findUnique: async () => ({ custId: 1, custName: 'Customer', custMobile: '9876543210', custEmail: '' }) },
    $queryRaw: async () => [{ max_inquiry_number: 5 }],
    userTable: { findUnique: async ({ where }) => ({ userId: where.userId, status: 'Active', roleName: 'InquiryAssistant' }) },
    inquiry: {
      create: async ({ data }) => { savedInquiryData = data; row = { inquiryId: 10, inquiryNo: data.inquiryNo, assignedTo: data.assignedToUser.connect.userId, createdBy: data.createdByUser.connect.userId }; return row },
      findUnique: async () => row,
      update: async ({ data }) => { row.assignedTo = data.assignedToUser.connect?.userId ?? null; return row },
    },
    $transaction: async callback => callback(db),
  }
  const imports = {
    './customerIdentity': { customerNamesMatch },
    '@/lib/db/prisma': { prisma: db }, '@prisma/client': { Prisma },
    'next/cache': { revalidatePath: path => revalidated.push(path) },
    '@/lib/access/accessControl': { getAuthorizedUserIdForRoute: async () => allowed ? 7 : null },
    '@/lib/access/inquiryOwnership': { canAccessInquiryByOwnership: async () => owned },
    '@/lib/inquiryFollowupValidation': { validateInquiryFormInput: () => ({ error: null }), requiresInquiryFollowupDate: () => false },
    './sourceMaster.server': { ensureInquirySourceMasterSeed: async () => {} },
    './eventLog': { logInquiryEvent: async () => {} },
    '@/features/notifications/service': { createUserNotification: async () => {}, archiveFollowupNotifications: async () => {} },
  }
  for (const name of [
    '@/lib/whatsapp/sendingPolicy.mjs', '../../../auth', '@/lib/email/sendMail', '@/lib/email/templates',
    '@/lib/vehicleEmailLinks', '@/lib/whatsapp/meta', './workflow', './locationMaster.server', './partnerVehicleMapping.server',
  ]) imports[name] = {}
  const api = load('src/features/inquiry/actions.ts', imports)
  const result = await api.createInquiry({
    inquiryNo: '', dateOfInquiry: '2026-11-18', sourceCode: 'WalkIn', sourceDetail: '', locationId: null, location: '',
    customerId: 1, status: 'Open', classification: 'Warm', subStatus: '', remark: '', followUpDate: '',
    inquiryCars: [], visitedDateOfCustomer: '', budgetOfCustomer: null,
  })
  assert.equal(result.success, true, result.error)
  assert.equal((await db.inquiry.findUnique()).assignedTo, 7)
  assert.equal(row.createdBy, 7)
  assert.ok(revalidated.includes('/inquiry') && revalidated.includes('/dashboard'))
  assert.equal((await api.assignInquiry({ inquiryId: 10, assignedToUserId: 8 })).success, true)
  assert.equal((await db.inquiry.findUnique()).assignedTo, 8)
  owned = false
  assert.equal((await api.assignInquiry({ inquiryId: 10, assignedToUserId: 9 })).success, false)
  assert.equal(row.assignedTo, 8)
  owned = true
  assert.equal((await api.assignInquiry({ inquiryId: 10, assignedToUserId: null })).success, true)
  assert.equal((await db.inquiry.findUnique()).assignedTo, null)
  allowed = false
  assert.equal((await api.assignInquiry({ inquiryId: 10, assignedToUserId: 7 })).success, false)

  allowed = true
  db.$queryRaw = async query => query.sql.includes('SELECT cust_id') ? [{ cust_id: 1 }] : [{ max_inquiry_number: 5 }]
  let customerCreates = 0
  db.customer.create = async ({ data }) => { customerCreates++; return { custId: 2, ...data } }
  const contactInput = {
    inquiryNo: '', dateOfInquiry: '2026-11-18', sourceCode: 'WalkIn', sourceDetail: '', locationId: null, location: '',
    customerId: null, customerNameLegacy: 'Sabir Rehman', mobileno: '9876543210', email: 'sabir@example.com',
    status: 'Open', classification: 'Warm', subStatus: '', remark: '', followUpDate: '',
    inquiryCars: [], visitedDateOfCustomer: '', budgetOfCustomer: null,
  }
  const separateContact = await api.createInquiry(contactInput)
  assert.equal(separateContact.success, true, separateContact.error)
  assert.equal(savedInquiryData.customer.connect.custId, 2)
  assert.equal(savedInquiryData.customerNameLegacy, 'Sabir Rehman')
  assert.equal(savedInquiryData.email, 'sabir@example.com')
  assert.equal(customerCreates, 1)

  const matchingContact = await api.createInquiry({ ...contactInput, customerNameLegacy: ' customer ', email: '' })
  assert.equal(matchingContact.success, true, matchingContact.error)
  assert.equal(savedInquiryData.customer.connect.custId, 1)
  assert.equal(customerCreates, 1)
})
