import { notifyUser } from '@/lib/notify'

// Beri tahu presenter soal jadwalnya (notifikasi di aplikasi saja, tanpa WhatsApp)
export function notifySharingSchedule(session, actorId) {
  if (session.userId === actorId) return
  const date = session.scheduledDate.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  return notifyUser({
    userId: session.userId,
    type: 'SHARING_SESSION',
    title: 'Jadwal sharing session kamu',
    message: `Giliran kamu presentasi pada ${date}. Isi topik di Tugas Saya.`,
    link: '/hr',
    whatsapp: false,
  })
}
