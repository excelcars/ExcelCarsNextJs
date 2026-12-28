export function customerNamesMatch(left: string | null | undefined, right: string | null | undefined) {
  const normalize = (value: string | null | undefined) => value?.trim().replace(/\s+/g, ' ').toLowerCase() || ''
  const name = normalize(left)
  return Boolean(name && name === normalize(right))
}

// Older portal leads were linked by mobile alone. Keep their submitted contact
// details available for correction instead of replacing them with another name.
export function inquiryCustomerForEdit<T extends { custName: string }>(inquiry: {
  sourceDetail: string | null
  customerNameLegacy: string | null
  customer: T | null
}) {
  if (inquiry.sourceDetail?.startsWith('Partner lead ID:')
    && inquiry.customerNameLegacy?.trim()
    && inquiry.customer
    && !customerNamesMatch(inquiry.customerNameLegacy, inquiry.customer.custName)) return null
  return inquiry.customer
}
