import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { resolveCommentLink } from '@/lib/commentLinkServer'

// Tujuan klik sebuah notifikasi komentar
export async function GET(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const notif = await prisma.notification.findUnique({ where: { id: params.id } })
  if (!notif || notif.userId !== session.user.id) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  let link = notif.link
  try {
    link = await resolveCommentLink(notif)
  } catch (e) {
    console.error('[notifikasi] gagal mencari komentar', e?.message || e)
  }
  return NextResponse.json({ link })
}

export async function PATCH(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const notif = await prisma.notification.findUnique({ where: { id: params.id } })
  if (!notif || notif.userId !== session.user.id) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const updated = await prisma.notification.update({
    where: { id: params.id },
    data: { read: true },
  })

  return NextResponse.json(updated)
}
