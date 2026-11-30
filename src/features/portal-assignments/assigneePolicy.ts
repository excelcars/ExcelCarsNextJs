// Use the same eligibility rule when listing, saving, and routing portal leads.
export const PORTAL_ASSIGNEE_WHERE = {
  status: 'Active',
  roleName: { in: ['InquiryAssistant', 'SystemAdmin', 'SuperAdmin'] },
}
