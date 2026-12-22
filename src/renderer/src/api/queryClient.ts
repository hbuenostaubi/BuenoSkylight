import { MutationCache, QueryClient } from '@tanstack/react-query'

/**
 * Every query and mutation in the kiosk goes over IPC to the local main
 * process, never the network. TanStack's default networkMode ('online') pauses
 * them whenever Chromium fires an `offline` event (e.g. the Pi's Wi-Fi drops),
 * so taps like checking off a chore would silently do nothing — no request,
 * no error, no toast — until Chromium reported `online` again.
 *
 * Failed mutations are also logged (the main process forwards `[osl]` console
 * lines to its log), because a toast on the kiosk is easy to miss. Only the
 * error is logged, never the input: inputs can hold secrets (a new PIN, a
 * private ICS URL) and the log is a plain file.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    mutationCache: new MutationCache({
      onError: (err) => {
        console.warn(`[osl] mutation failed: ${String(err)}`)
      }
    }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        retry: 1,
        networkMode: 'always'
      },
      mutations: {
        networkMode: 'always'
      }
    }
  })
}
