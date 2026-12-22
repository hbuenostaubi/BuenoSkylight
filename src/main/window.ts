import { BrowserWindow, shell } from 'electron'
import { join } from 'path'

export function createMainWindow(): BrowserWindow {
  const isDev = !!process.env['ELECTRON_RENDERER_URL']
  // Dev runs windowed by default; production runs kiosk fullscreen.
  // Override with --kiosk (force kiosk in dev) or --windowed (force windowed in prod).
  const windowed = process.argv.includes('--windowed') || (isDev && !process.argv.includes('--kiosk'))

  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    fullscreen: !windowed,
    kiosk: !windowed,
    autoHideMenuBar: true,
    backgroundColor: '#F7F3EC',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  win.once('ready-to-show', () => win.show())
  // Pinch-zoom on a touchscreen must not scale the kiosk UI
  win.webContents.setVisualZoomLevelLimits(1, 1)
  // Any external link goes to the system browser, never inside the kiosk
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  // The renderer's console is otherwise invisible on the kiosk. Forward its
  // warnings/errors and our own `[osl]` diagnostics to the main log (stdout),
  // and note every page (re)load, since a reload drops any in-flight taps.
  win.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    if (level < 2 && !message.startsWith('[osl]')) return
    const where = level >= 2 && sourceId ? ` (${sourceId}:${line})` : ''
    const out = `[renderer] ${new Date().toISOString()} ${message}${where}`
    if (level >= 3) console.error(out)
    else if (level === 2) console.warn(out)
    else console.log(out)
  })
  win.webContents.on('did-finish-load', () => {
    console.log(`[main] ${new Date().toISOString()} renderer loaded ${win.webContents.getURL()}`)
  })

  if (isDev) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL']!)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
  return win
}
