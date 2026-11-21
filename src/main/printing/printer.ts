import { BrowserWindow } from 'electron'

export interface PrinterInfo { name: string; displayName: string; isDefault: boolean }

export async function listPrinters(win: BrowserWindow): Promise<PrinterInfo[]> {
  const ps = await win.webContents.getPrintersAsync()
  return ps.map((p) => ({ name: p.name, displayName: p.displayName || p.name, isDefault: !!(p as any).isDefault }))
}

/** Prints an HTML document silently to the given printer (or the system default). */
export async function printHtml(html: string, opts: { printerName: string; paperWidth: 80 | 58 }, owner: BrowserWindow): Promise<void> {
  const printers = await listPrinters(owner)
  if (printers.length === 0) throw new Error('لا توجد طابعة مثبتة على الجهاز')
  const deviceName = opts.printerName || printers.find((p) => p.isDefault)?.name || printers[0].name
  if (!printers.some((p) => p.name === deviceName)) throw new Error(`الطابعة "${deviceName}" غير متصلة`)

  const win = new BrowserWindow({ show: false, width: 400, height: 800, webPreferences: { sandbox: true, javascript: true } })
  try {
    await win.loadURL('data:text/html;charset=utf-8;base64,' + Buffer.from(html, 'utf8').toString('base64'))
    const heightPx: number = await win.webContents.executeJavaScript('Math.ceil(document.body.getBoundingClientRect().height)')
    const widthMicrons = opts.paperWidth * 1000
    const heightMicrons = Math.max(50_000, Math.ceil(heightPx * 264.583) + 5_000) // 1px = 264.583 microns
    await new Promise<void>((resolve, reject) => {
      win.webContents.print(
        { silent: true, deviceName, printBackground: true, margins: { marginType: 'none' }, pageSize: { width: widthMicrons, height: heightMicrons } },
        (ok, reason) => (ok ? resolve() : reject(new Error(reason === 'cancelled' ? 'تم إلغاء الطباعة' : `فشلت الطباعة: ${reason}`)))
      )
    })
  } finally {
    win.destroy()
  }
}
