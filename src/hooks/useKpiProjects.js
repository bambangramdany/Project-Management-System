import { useCallback, useEffect, useState } from 'react'

/** Project per fase untuk satu periode KPI. `state`: loading | ready | error. */
export function useKpiProjects(period, enabled = true) {
  const [result, setResult] = useState({ state: 'loading', data: null })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!enabled || !period) return
    let active = true
    setResult({ state: 'loading', data: null })
    fetch(`/api/kpi/projects?period=${period}`)
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() })
      .then(data => { if (active) setResult({ state: 'ready', data }) })
      .catch(() => { if (active) setResult({ state: 'error', data: null }) })
    return () => { active = false }
  }, [period, enabled, attempt])

  const retry = useCallback(() => setAttempt(n => n + 1), [])
  return { ...result, retry }
}
