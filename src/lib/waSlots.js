// Pilihan jam pengingat sendiri ke grup WA. Mengikuti cron yang sudah ada di vercel.json
// (setiap jam di sini harus punya route cron yang memanggil runCustomReminders).
export const CUSTOM_SLOTS = ['08.00', '09.00', '13.00', '17.00', '20.00', '21.00']
export const CUSTOM_DAYS = [[1, 'Senin'], [2, 'Selasa'], [3, 'Rabu'], [4, 'Kamis'], [5, 'Jumat']]
export const MAX_CUSTOM = 10
export const MAX_TEXT = 1000
export const MAX_NAME = 80
