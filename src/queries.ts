import { useEffect, useState } from 'react'
import { QueryClient, useQuery } from '@tanstack/react-query'
import { initialCatalog, canSearchRemote, mergeSearch, type Tool } from '../catalog'
import { fetchTools } from './api'
import { read, write } from './platform'
import { usePocket } from './pocket'

export const client = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 120000, networkMode: 'always', refetchOnWindowFocus: false },
  },
})
const key = 'tools-v1.json'
function cached() {
  return initialCatalog(() => read(key), require('../assets/catalog.json'))
}
export function useCatalog() {
  const query = useQuery({
    queryKey: ['catalog'],
    initialData: cached,
    initialDataUpdatedAt: 0,
    queryFn: async ({ signal }) => {
      const data = await fetchTools('', signal)
      if (!signal.aborted) {
        try {
          write(key, JSON.stringify(data))
        } catch {
          console.warn('目录缓存写入失败')
        }
      }
      return data
    },
  })
  useEffect(() => {
    if (query.data?.length) usePocket.getState().sync(query.data)
  }, [query.data])
  return query
}
export type Catalog = ReturnType<typeof useCatalog>
export function useSearch(query: string, list: Tool[], remote: boolean) {
  const text = query.trim()
  const online = remote && canSearchRemote(text)
  const [term, setTerm] = useState('')
  useEffect(() => {
    if (!online) {
      setTerm('')
      return
    }
    const timer = setTimeout(() => setTerm(text), 300)
    return () => clearTimeout(timer)
  }, [online, text])
  const enabled = online && term === text
  const result = useQuery({
    queryKey: ['search', term],
    enabled,
    retry: false,
    queryFn: ({ signal }) => fetchTools(term, signal),
  })
  return {
    list: mergeSearch(list, text, enabled ? (result.data ?? []) : []),
    pending: online && (!enabled || result.isFetching),
    failed: enabled && result.isError,
    retry: result.refetch,
  }
}
