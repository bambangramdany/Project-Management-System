import { prisma } from '@/lib/prisma'
import { canEditProject } from '@/lib/rbac'
import { isLimitedProjectViewer, seesAllProjects, involvementWhere } from '@/lib/projectAccess'

/**
 * Boleh melihat project ini? Akses penuh & Finance Staff: ya.
 * Akses terbatas: hanya jika terlibat (PIC / anggota / task / tugas personal terkait).
 * @returns {Promise<{ ok: boolean, status?: number, error?: string }>}
 */
export async function checkProjectRead(user, projectId) {
  if (!user) return { ok: false, status: 401, error: 'Unauthorized' }
  if (seesAllProjects(user)) return { ok: true }
  const n = await prisma.project.count({ where: { id: projectId, ...involvementWhere(user.id) } })
  return n > 0 ? { ok: true } : { ok: false, status: 403, error: 'Kamu tidak terlibat di project ini' }
}

/** Boleh mengubah data project (brief, milestone, dokumen, dsb.)? */
export async function checkProjectEdit(user, projectId) {
  if (!user) return { ok: false, status: 401, error: 'Unauthorized' }
  if (isLimitedProjectViewer(user)) return { ok: false, status: 403, error: 'Akses lihat saja' }
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true, division: true, picId: true } })
  if (!project) return { ok: false, status: 404, error: 'Tidak ditemukan' }
  return canEditProject(user, project) ? { ok: true } : { ok: false, status: 403, error: 'Forbidden' }
}
