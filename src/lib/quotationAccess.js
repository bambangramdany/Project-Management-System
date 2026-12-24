/** Siapa yang boleh mencatat quotation dari PDF (dasar invoice). Sama dengan halaman /quotation/from-file. */
export function canRecordQuotation(user) {
  return ['OWNER', 'FINANCE', 'FINANCE_STAFF'].includes(user?.role)
    || (user?.role === 'DIRECTOR' && user?.divisi === 'FINANCE_HRGA')
}
