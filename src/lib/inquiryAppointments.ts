// Follow-up editing saves "Visit scheduled"; older inquiries use the other names.
// Keep the dashboard count and its linked appointment queue on the same set.
export const APPOINTMENT_FIXED_SUB_STATUSES = ['Appointment Fixed', 'Appt. Fixed', 'Visit scheduled']

export function isAppointmentFixedSubStatus(value: string) {
  return APPOINTMENT_FIXED_SUB_STATUSES.some(status => status.toLowerCase() === value.trim().toLowerCase())
}
