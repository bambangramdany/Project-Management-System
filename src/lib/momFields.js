// Konstanta & helper MoM. Aman dipakai di server dan browser.
export const MOM_WRITE_ROLES = ['OWNER', 'DIRECTOR', 'PROJECT_MANAGER', 'PRODUCER', 'PROJECT_OFFICER']

export const MOM_FILE_BUCKET = 'mom-files'
export const MOM_FILE_MAX_BYTES = 20 * 1024 * 1024
export const MOM_FILE_MAX_COUNT = 10
export const MOM_FILE_MIME = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}
// Dipakai untuk atribut accept pada input file
export const MOM_FILE_ACCEPT = '.pdf,.doc,.docx'

export const momFileExt = name => String(name || '').split('.').pop().toLowerCase()

/** Teks pekerjaan dari satu talking point: tindak lanjut, atau judulnya bila kosong. */
export const actionText = item => (item?.followUp || '').trim() || (item?.description || '').trim()

/** Baris talking point → kolom database. */
export function talkingPointData(item) {
  return {
    description: String(item.description || '').trim(),
    detail: String(item.detail || '').trim() || null,
    followUp: String(item.followUp || '').trim() || null,
    assigneeId: item.assigneeId || null,
    picName: item.assigneeId ? null : String(item.picName || '').trim() || null,
    dueDate: item.dueDate ? new Date(item.dueDate) : null,
  }
}
