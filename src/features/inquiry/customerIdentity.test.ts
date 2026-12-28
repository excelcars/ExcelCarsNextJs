import test from 'node:test'
import assert from 'node:assert/strict'
import { customerNamesMatch, inquiryCustomerForEdit } from './customerIdentity.ts'

test('automatic linking requires the same name, allowing case and spacing differences', () => {
  assert.equal(customerNamesMatch(' Sabir  Rehman ', 'SABIR REHMAN'), true)
  assert.equal(customerNamesMatch('Sabir Rehman', 'Radhika Rapale'), false)
  assert.equal(customerNamesMatch('', ''), false)
  assert.equal(customerNamesMatch(null, 'Sabir'), false)
})

test('editing an older portal lead keeps a conflicting customer from replacing submitted details', () => {
  const customer = { custId: 3, custName: 'Radhika Rapale', custMobile: '9000000000' }
  const inquiry = { sourceDetail: 'Partner lead ID: jd-1', customerNameLegacy: 'Sabir Rehman', customer }
  assert.equal(inquiryCustomerForEdit(inquiry), null)
  assert.equal(inquiryCustomerForEdit({ ...inquiry, customerNameLegacy: ' radhika   rapale ' }), customer)
  assert.equal(inquiryCustomerForEdit({ ...inquiry, customerNameLegacy: null }), customer)
  assert.equal(inquiryCustomerForEdit({ ...inquiry, sourceDetail: 'Manually selected customer' }), customer)
  assert.equal(inquiryCustomerForEdit({ ...inquiry, customer: null }), null)
})
