// Link notifikasi komentar. Bentuknya ?komentar=<kind>-<id>&c=<id komentar> supaya
// halaman tujuan bisa membuka panel komentar dan menggulir ke komentarnya.
// Aman dipakai di server dan browser.

/** Tugas Saya hanya memuat tugas milik sendiri yang belum selesai; selain itu buka di halaman project. */
export function taskCommentLink({ task, userId, commentId }) {
  const query = `komentar=task-${task.id}${commentId ? `&c=${commentId}` : ''}`
  const inMyTasks = userId === task.assigneeId && task.status !== 'DONE'
  return inMyTasks ? `/my-tasks?${query}` : `/projects/${task.projectId}?${query}`
}

export function personalCommentLink(id, commentId) {
  return `/my-tasks?komentar=personal-${id}${commentId ? `&c=${commentId}` : ''}`
}
