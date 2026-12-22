import { ClaseConDia } from '../types'
import { hhmmToMin } from './slots'
import { normTipo } from './colors'

const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
const PASTEL = ['#C7EBD8', '#D9D6F5', '#D6EBB8', '#BFE6F0', '#EBD4F0', '#F6EFB5', '#FAD5C8', '#CFE0F7', '#F5D3E3', '#D8EDEA']

const BG = '#FBF7F2'
const INK = '#2B2433'
const MUTED = '#6B6475'
const LINE = '#E4DDD5'

// Medidas en px "CSS"; el canvas se dibuja a `scale` veces para que se vea nítido
const M = 40
const LABEL_W = 84
const COL_W = 236
const GAP = 10
const HEADER_H = 36
const ROW_H = 96
const ROW_GAP = 8
const DIVIDER_H = 32

export interface ScheduleImageOptions {
  titulo: string
  opcion: number
  scale?: number
}

interface Block {
  nrc: string
  titulo: string
  tipo: string
  seccion: string
  sala: string
  dia: string
  start: number
  end: number
  r0: number
  r1: number
}

function mix(hex: string, other: string, t: number): string {
  const a = hex.replace('#', '')
  const b = other.replace('#', '')
  const c = [0, 2, 4].map(i => {
    const x = parseInt(a.slice(i, i + 2), 16)
    const y = parseInt(b.slice(i, i + 2), 16)
    return Math.round(x + (y - x) * t).toString(16).padStart(2, '0')
  })
  return `#${c.join('')}`
}

function fmt(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
}

// "MINERÍA DE DATOS Y BIG DATA" -> "Minería de Datos y Big Data"
function toTitle(s: string): string {
  const small = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'e', 'en', 'a', 'o', 'u', 'con', 'para', 'por'])
  return s
    .toLowerCase()
    .split(/\s+/)
    .map((w, i) => {
      if (/^(i|ii|iii|iv|v|vi|ti|ia|uss)[,.;:]*$/.test(w)) return w.toUpperCase()
      if (i > 0 && small.has(w)) return w
      return w.charAt(0).toUpperCase() + w.slice(1)
    })
    .join(' ')
}

function salaDe(c: ClaseConDia): string {
  const v = `${c.salon ?? ''}`.trim()
  return !v || ['n/a', 'na', '-', 's/i', 'ninguno'].includes(v.toLowerCase()) ? '' : v
}

function sinDocente(c: ClaseConDia): boolean {
  const v = (c.instructor ?? '').trim().toLowerCase()
  return !v || v === 's/i' || v.startsWith('sin docente')
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const words = text.split(' ')
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w
    if (ctx.measureText(test).width <= maxW || !cur) cur = test
    else {
      lines.push(cur)
      cur = w
    }
  }
  if (cur) lines.push(cur)
  if (lines.length > maxLines) {
    const cut = lines.slice(0, maxLines)
    let last = cut[maxLines - 1]
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxW) last = last.slice(0, -1)
    cut[maxLines - 1] = `${last}…`
    return cut
  }
  return lines
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

export function renderScheduleCanvas(horario: ClaseConDia[], opts: ScheduleImageOptions): HTMLCanvasElement {
  const scale = opts.scale ?? 2
  const clases = horario.filter(c => DIAS.includes(c.dia))
  const dias = DIAS.filter(d => d !== 'Sábado' || clases.some(c => c.dia === 'Sábado'))

  // Filas: una por hora de inicio distinta; fin = el mayor fin entre las clases que empiezan ahí
  const rowMap = new Map<number, number>()
  for (const c of clases) {
    const s = hhmmToMin(c.hora_inicio)
    const e = hhmmToMin(c.hora_fin)
    rowMap.set(s, Math.max(rowMap.get(s) ?? 0, e))
  }
  const rows = Array.from(rowMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([start, end]) => ({ start, end }))
  const rowIdx = (m: number) => rows.findIndex(r => r.start === m)

  // Posición vertical de cada fila (con separadores "Ventana" cuando hay un hueco entre filas)
  const tableTop = M + 104
  const rowY: number[] = []
  const dividers: { y: number; from: number; to: number }[] = []
  let y = tableTop + HEADER_H + 10
  rows.forEach((r, i) => {
    if (i > 0 && r.start - rows[i - 1].end > 15) {
      dividers.push({ y, from: rows[i - 1].end, to: r.start })
      y += DIVIDER_H
    }
    rowY.push(y)
    y += ROW_H + ROW_GAP
  })
  const tableBottom = y

  // Bloques: se unen las clases consecutivas del mismo NRC en el mismo día
  const blocks: Block[] = []
  for (const d of dias) {
    const del = clases
      .filter(c => c.dia === d)
      .sort((a, b) => hhmmToMin(a.hora_inicio) - hhmmToMin(b.hora_inicio))
    let cur: Block | null = null
    for (const c of del) {
      const s = hhmmToMin(c.hora_inicio)
      const e = hhmmToMin(c.hora_fin)
      if (cur && cur.nrc === c.nrc && s - cur.end <= 15) {
        cur.end = e
        cur.r1 = rowIdx(s)
      } else {
        cur = { nrc: c.nrc, titulo: c.titulo, tipo: c.tipo, seccion: c.seccion, sala: salaDe(c), dia: d, start: s, end: e, r0: rowIdx(s), r1: rowIdx(s) }
        blocks.push(cur)
      }
    }
  }

  const sinInfo = clases.every(c => !salaDe(c) && sinDocente(c))
  const footerH = 56
  const W = M * 2 + LABEL_W + dias.length * (COL_W + GAP) - GAP
  const H = Math.max(tableBottom, tableTop + HEADER_H + 120) + footerH

  const canvas = document.createElement('canvas')
  canvas.width = Math.round(W * scale)
  canvas.height = Math.round(H * scale)
  const ctx = canvas.getContext('2d')!
  ctx.scale(scale, scale)

  const SANS = "system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif"
  const SERIF = "Georgia, 'Times New Roman', serif"

  ctx.fillStyle = BG
  ctx.fillRect(0, 0, W, H)

  // Título y subtítulo
  ctx.fillStyle = INK
  ctx.textBaseline = 'alphabetic'
  ctx.font = `700 40px ${SERIF}`
  ctx.fillText(opts.titulo || 'Mi horario', M, M + 40)
  ctx.fillStyle = MUTED
  ctx.font = `400 15px ${SANS}`
  const rango = dias.includes('Sábado') ? 'lunes a sábado' : 'lunes a viernes'
  ctx.fillText(`Opción ${opts.opcion} · ${rango} · bloques de 80 minutos`, M, M + 70)

  // Encabezados de días
  const colX = (i: number) => M + LABEL_W + i * (COL_W + GAP)
  ctx.fillStyle = INK
  ctx.font = `700 15px ${SANS}`
  ctx.textAlign = 'center'
  dias.forEach((d, i) => ctx.fillText(d, colX(i) + COL_W / 2, tableTop + 20))
  ctx.textAlign = 'left'

  // Horas a la izquierda
  ctx.fillStyle = MUTED
  ctx.font = `500 12px ${SANS}`
  rows.forEach((r, i) => {
    ctx.fillText(fmt(r.start), M, rowY[i] + 18)
    ctx.fillText(fmt(r.end), M, rowY[i] + 34)
  })

  // Separadores "Ventana"
  for (const dv of dividers) {
    const cy = dv.y + DIVIDER_H / 2 - 2
    const label = `Ventana ${fmt(dv.from)} – ${fmt(dv.to)}`
    ctx.strokeStyle = LINE
    ctx.lineWidth = 1
    ctx.setLineDash([])
    ctx.beginPath()
    ctx.moveTo(M, cy)
    ctx.lineTo(W - M, cy)
    ctx.stroke()
    ctx.font = `600 11px ${SANS}`
    const tw = ctx.measureText(label).width
    ctx.fillStyle = BG
    ctx.fillRect(W / 2 - tw / 2 - 10, cy - 9, tw + 20, 18)
    ctx.fillStyle = MUTED
    ctx.textAlign = 'center'
    ctx.fillText(label, W / 2, cy + 4)
    ctx.textAlign = 'left'
  }

  // Colores por ramo (por orden de aparición)
  const colorDe: Record<string, string> = {}
  for (const c of clases) if (!(c.titulo in colorDe)) colorDe[c.titulo] = PASTEL[Object.keys(colorDe).length % PASTEL.length]

  // Bloques
  for (const b of blocks) {
    const di = dias.indexOf(b.dia)
    if (di < 0 || b.r0 < 0) continue
    const x = colX(di)
    const by = rowY[b.r0]
    const bh = rowY[Math.max(b.r1, b.r0)] + ROW_H - by
    const base = colorDe[b.titulo] ?? PASTEL[0]
    const lab = normTipo(b.tipo) === 'LAB'
    const label = normTipo(b.tipo) === 'TEO' ? 'Teoría' : lab ? 'Laboratorio' : toTitle(b.tipo)

    roundRect(ctx, x, by, COL_W, bh, 10)
    ctx.fillStyle = lab ? mix(base, '#FFFFFF', 0.55) : base
    ctx.fill()
    if (lab) {
      ctx.setLineDash([5, 4])
      ctx.lineWidth = 1.5
      ctx.strokeStyle = mix(base, '#000000', 0.35)
      ctx.stroke()
      ctx.setLineDash([])
    }

    ctx.fillStyle = INK
    ctx.font = `700 14px ${SANS}`
    const maxLines = b.r1 > b.r0 ? 5 : 2
    wrap(ctx, toTitle(b.titulo), COL_W - 24, maxLines).forEach((ln, i) => ctx.fillText(ln, x + 12, by + 24 + i * 17))

    ctx.font = `600 11px ${SANS}`
    ctx.fillStyle = MUTED
    const meta2 = `NRC ${b.nrc} · ${b.seccion}${b.sala ? ` · ${b.sala}` : ''}`
    ctx.fillText(label, x + 12, by + bh - 28)
    ctx.font = `500 11px ${SANS}`
    ctx.fillText(meta2, x + 12, by + bh - 12)
  }

  // Pie
  ctx.fillStyle = MUTED
  ctx.font = `400 12px ${SANS}`
  ctx.fillText(`Borde punteado = laboratorio.${sinInfo ? ' Docente y sala sin información.' : ''}`, M, H - 22)

  return canvas
}

export function generarPNG(horario: ClaseConDia[], opts: ScheduleImageOptions): Promise<Blob> {
  const canvas = renderScheduleCanvas(horario, opts)
  return new Promise((resolve, reject) => {
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('No se pudo generar la imagen'))), 'image/png')
  })
}

// PDF de una página con la imagen del horario (JPEG embebido, sin dependencias)
export async function generarPDF(horario: ClaseConDia[], opts: ScheduleImageOptions): Promise<Uint8Array> {
  const canvas = renderScheduleCanvas(horario, opts)
  const jpgBlob: Blob = await new Promise((resolve, reject) => {
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('No se pudo generar el PDF'))), 'image/jpeg', 0.95)
  })
  const jpg = new Uint8Array(await jpgBlob.arrayBuffer())
  const pw = canvas.width
  const ph = canvas.height
  const scale = opts.scale ?? 2
  const W = +((pw / scale) * 0.75).toFixed(2)
  const H = +((ph / scale) * 0.75).toFixed(2)

  const enc = new TextEncoder()
  const parts: Uint8Array[] = []
  const offsets: number[] = []
  let pos = 0
  const push = (u: Uint8Array) => {
    parts.push(u)
    pos += u.length
  }
  const str = (s: string) => push(enc.encode(s))

  str('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n')
  offsets[1] = pos
  str('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')
  offsets[2] = pos
  str('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n')
  offsets[3] = pos
  str(`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`)
  offsets[4] = pos
  str(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pw} /Height ${ph} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`)
  push(jpg)
  str('\nendstream\nendobj\n')
  const content = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`
  offsets[5] = pos
  str(`5 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`)
  const xref = pos
  let tail = 'xref\n0 6\n0000000000 65535 f \n'
  for (let i = 1; i <= 5; i++) tail += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  tail += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  str(tail)

  const out = new Uint8Array(pos)
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}
