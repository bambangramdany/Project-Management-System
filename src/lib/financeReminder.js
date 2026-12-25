import { prisma } from '@/lib/prisma'
import { notifyUser } from '@/lib/notify'
import { projectLabel } from '@/lib/projectLabel'
import { addedUsers } from '@/lib/teamDigest'
import { waAllowed } from '@/lib/waPersonalDefs'

// Ingatkan PM/Producer yang punya project aktif belum isi Finance
// (projectValue & estimasiBudget masih null) setelah grace period 3 hari.
// Satu notif rangkuman per orang per hari. Jam, penerima, dan teks: halaman Notifikasi WA.

// Harus nilai enum ProjectStatus yang valid — nilai lama ('WAITING_RESULT', 'PROJECT_DAY') membuat
// query ditolak Prisma sehingga pengingat ini tidak pernah terkirim.
const ACTIVE_STATUSES = ['HOLD', 'PITCHING', 'WAITING_PITCH_RESULT', 'PREPARATION', 'EVENT_DAY', 'POST_PRODUCTION', 'REPORTING', 'INVOICING']
const GRACE_DAYS = 3
const PM_ROLES = ['PROJECT_MANAGER', 'PRODUCER', 'OWNER', 'DIRECTOR']

/** `list`: label project. `text`: { text } dari pengaturan, memuat {project}. */
export function financeReminderMessage(list, { text }) {
  const extra = list.length > 3 ? ` (+${list.length - 3} lainnya)` : ''
  return {
    type: 'FINANCE_REMINDER',
    title: `💰 ${list.length} project belum diisi data Finance`,
    message: text.replaceAll('{project}', () => `${list.slice(0, 3).join(', ')}${extra}`),
    link: '/projects',
  }
}

export async function sendFinanceReminders(cfg) {
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - GRACE_DAYS)

  // Ambil semua project aktif yang belum ada finance data, sudah melewati grace period
  const projects = await prisma.project.findMany({
    where: {
      status: { in: ACTIVE_STATUSES },
      createdAt: { lte: cutoff },
      projectValue: null,
      estimasiBudget: null,
    },
    select: {
      id: true,
      name: true,
      client: { select: { name: true } },
      picId: true,
      pic: { select: { id: true, name: true, role: true } },
      members: { select: { user: { select: { id: true, name: true, role: true } } } },
    },
  })

  if (projects.length === 0) {
    return { notified: 0, projects: 0 }
  }

  // Kumpulkan project per user yang perlu diingatkan (PIC + member PM/Producer)
  const userProjects = new Map() // userId → { name, projects: [projectName,...] }

  for (const p of projects) {
    const recipients = new Set()

    // PIC selalu diingatkan (apapun rolenya)
    if (p.picId) recipients.add(JSON.stringify({ id: p.picId, name: p.pic?.name || '' }))

    // Member dengan role PM/Producer
    for (const m of p.members) {
      if (PM_ROLES.includes(m.user.role)) {
        recipients.add(JSON.stringify({ id: m.user.id, name: m.user.name }))
      }
    }

    for (const raw of recipients) {
      const user = JSON.parse(raw)
      if (!userProjects.has(user.id)) {
        userProjects.set(user.id, { name: user.name, projects: [] })
      }
      userProjects.get(user.id).projects.push(projectLabel(p))
    }
  }

  // Penerima tambahan mendapat semua project
  for (const u of await addedUsers(cfg.groups.all.add)) userProjects.set(u.id, { name: u.name, projects: projects.map(p => projectLabel(p)) })

  let notified = 0
  for (const [userId, { projects: list }] of userProjects) {
    await notifyUser({ userId, whatsapp: waAllowed(cfg, 'all', userId), ...financeReminderMessage(list, cfg.text) })
    notified++
  }
  return { notified, projects: projects.length }
}
