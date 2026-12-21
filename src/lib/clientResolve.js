import { prisma } from '@/lib/prisma'
import { logAudit } from '@/lib/audit'
import { projectLabel } from '@/lib/projectLabel'

/**
 * Nama klien piutang diambil dari master Klien (bukan ketikan bebas) supaya tidak ada penulisan ganda.
 * - clientId → nama resmi dari tabel Client.
 * - Bila project belum punya klien, klien yang dipilih dipasang juga ke project tersebut.
 * Mengembalikan { client, linkedProject } atau { error, status }.
 */
export async function resolveClientForReceivable({ clientId, projectId, user }) {
  if (!clientId) return { error: 'Pilih klien dari daftar', status: 400 }
  const client = await prisma.client.findUnique({ where: { id: String(clientId) }, select: { id: true, name: true } })
  if (!client) return { error: 'Klien tidak ditemukan — pilih dari daftar', status: 400 }
  let linkedProject = false
  if (projectId) {
    const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true, name: true, clientId: true } })
    if (project && !project.clientId) {
      // updateMany + syarat clientId null: aman bila dua orang menyimpan bersamaan
      const r = await prisma.project.updateMany({ where: { id: project.id, clientId: null }, data: { clientId: client.id } })
      linkedProject = r.count > 0
      if (linkedProject && user) {
        await logAudit({
          userId: user.id, action: 'PROJECT_UPDATE', entity: 'Project', entityId: project.id,
          summary: `${user.name} memasang klien ${client.name} ke project ${projectLabel(project, client.name)} (saat mencatat invoice)`,
        })
      }
    }
  }
  return { client, linkedProject }
}
