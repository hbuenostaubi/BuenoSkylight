import React from 'react'
import ReactDOM from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import App from './App'
import { createQueryClient } from './api/queryClient'
import './styles/global.css'

export const queryClient = createQueryClient()

// Diagnostics for the kiosk log: Chromium's view of connectivity on the device.
console.info(`[osl] renderer start, navigator.onLine=${navigator.onLine}`)
window.addEventListener('online', () => console.info('[osl] browser online'))
window.addEventListener('offline', () => console.info('[osl] browser offline'))

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </React.StrictMode>
)
