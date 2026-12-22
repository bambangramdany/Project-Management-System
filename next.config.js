/** @type {import('next').NextConfig} */
const nextConfig = {
  // Fitur buat quotation dihentikan: bookmark/URL lama dialihkan
  async redirects() {
    return [
      { source: '/quotation', destination: '/dashboard', permanent: false },
      { source: '/quotation/new', destination: '/projects', permanent: false },
      { source: '/quotation/import', destination: '/dashboard', permanent: false },
    ]
  },
}
module.exports = nextConfig
