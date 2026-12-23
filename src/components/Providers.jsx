'use client'
import { SessionProvider } from 'next-auth/react'
import SopGate from './SopGate'
import HrdCalendar from './HrdCalendar'

export default function Providers({ children }) {
  return (
    <SessionProvider refetchInterval={0} refetchOnWindowFocus={false}>
      <SopGate />
      <HrdCalendar>{children}</HrdCalendar>
    </SessionProvider>
  )
}
