import { useCallback, useEffect, useState } from 'react'
import { apiRequest } from '../services/api/client.js'
import { notifyRequestError } from '../services/feedback/toast.js'

const EMPTY_OPTIONS = {}

export function useApi(path, options = EMPTY_OPTIONS) {
  const [state, setState] = useState({ path: null, data: null, loading: true, error: null })
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    apiRequest(path, options)
      .then((data) => active && setState({ path, data, loading: false, error: null }))
      .catch((error) => {
        if (!active) return
        notifyRequestError(error)
        setState({ path, data: null, loading: false, error })
      })
    return () => { active = false }
  }, [path, options, reloadKey])

  const reload = useCallback(() => {
    setState((current) => ({ ...current, loading: true, error: null }))
    setReloadKey((key) => key + 1)
  }, [])
  return { ...(state.path === path ? state : { data: null, loading: true, error: null }), reload }
}
