import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { openDb } from './db/schema'
import { Repo } from './db/repo'
import { createApi } from './api'

let win: BrowserWindow | null = null

if (!app.requestSingleInstanceLock()) app.quit()

function createWindow() {
  win = new BrowserWindow({
    width: 1366, height: 820, minWidth: 1100, minHeight: 680, show: false,
    backgroundColor: '#FFF8F0', autoHideMenuBar: true, title: 'كاشير الكشري',
    webPreferences: { preload: join(__dirname, '../preload/index.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  })
  win.once('ready-to-show', () => { win!.maximize(); win!.show() })
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' } })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(__dirname, '../renderer/index.html'))
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })

app.whenReady().then(() => {
  const dbPath = join(app.getPath('userData'), 'koshary.db')
  const repo = new Repo(openDb(new DatabaseSync(dbPath)))
  const api = createApi(repo, () => win!, {
    dbPath,
    defaultBackupDir: join(app.getPath('documents'), 'Koshary Backups'),
    relaunch: () => { app.relaunch(); app.exit(0) }
  })
  api.dailyBackup()
  setInterval(api.dailyBackup, 60 * 60 * 1000)
  ipcMain.handle('api', (e, method: string, args: unknown) => {
    if (e.sender !== win?.webContents) return { ok: false, error: 'forbidden' }
    return api.handle(String(method), args)
  })
  createWindow()
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
  app.on('before-quit', () => { api.dailyBackup(); try { repo.db.close() } catch { /* already closed */ } })
})

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
