import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { statsDivision } from '@/lib/rbac'

export const dynamic = 'force-dynamic'

const ACTIVE_STATUSES = ['HOLD', 'PITCHING', 'WAITING_PITCH_RESULT', 'PREPARATION', 'EVENT_DAY', 'POST_PRODUCTION', 'REPORTING', 'INVOICING']
const PIPELINE_STAGES = ['HOLD', 'PITCHING', 'WAITING_PITCH_RESULT', 'PREPARATION', 'EVENT_DAY', 'POST_PRODUCTION', 'REPORTING', 'INVOICING']

export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session) return Response.json({ error: 'Unauthorized' }, { status: 401 })

  const allProjects = await prisma.project.findMany({
    select: {
      id: true,
      status: true,
      division: true,
      pitchResult: true,
      startDate: true,
      createdAt: true,
    },
  })

  // Hanya project tahun berjalan (waktu Jakarta): tanggal mulai acara, atau tanggal dibuat bila kosong.
  // Aturan yang sama dipakai halaman Projects untuk filter ?year=.
  const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000
  const jakartaYear = date => new Date(new Date(date).getTime() + JAKARTA_OFFSET_MS).getUTCFullYear()
  const year = jakartaYear(Date.now())
  const projects = allProjects.filter(p => {
    const d = p.startDate || p.createdAt
    return d && jakartaYear(d) === year
  })

  function stats(list) {
    const active = list.filter(p => ACTIVE_STATUSES.includes(p.status))
    const won    = list.filter(p => p.pitchResult === 'WIN')
    const lost   = list.filter(p => p.pitchResult === 'LOSE')
    const pitched = won.length + lost.length
    const pipeline = {}
    for (const s of PIPELINE_STAGES) pipeline[s] = list.filter(p => p.status === s).length
    return {
      total:    list.length,
      active:   active.length,
      done:     list.filter(p => p.status === 'DONE').length,
      won:      won.length,
      pitched,
      winRate:  pitched > 0 ? Math.round((won.length / pitched) * 100) : null,
      pipeline,
    }
  }

  const eo = projects.filter(p => (p.division || 'EVENT') !== 'PH')
  const ph = projects.filter(p => p.division === 'PH')

  // PM/Producer: angka divisi lain tidak ikut dikirim.
  const scope = statsDivision(session.user)
  if (scope) return Response.json({ year, scope, all: stats(scope === 'PH' ? ph : eo) })

  return Response.json({
    year,
    scope: null,
    all: stats(projects),
    eo:  stats(eo),
    ph:  stats(ph),
  })
}
