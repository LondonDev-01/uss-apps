import { motion } from 'framer-motion'
import { useState, SVGProps } from 'react'
import { useStore } from '../store'
import { ClaseConDia } from '../types'
import { Download, FileText, FileCode, CalendarClock, ChevronDown, Loader2, Sparkles, RotateCcw, Palette, Eye } from '../icons'
import { generarExcelColoreado } from '../lib/excelExport'
import { generarPNG, generarPDF, renderScheduleCanvas } from '../lib/scheduleImage'

function generarJSON(horario: ClaseConDia[]): string {
  return JSON.stringify(horario.map(c => ({
    nrc: c.nrc, titulo: c.titulo, tipo: c.tipo, seccion: c.seccion,
    instructor: c.instructor,
    dia: c.dia, hora: `${c.hora_inicio} - ${c.hora_fin}`,
    lugar: `${c.edificio} ${c.salon}`
  })), null, 2)
}

function primerDiaClase(fechaInicio: string, diaSemana: string): string {
  const diasSemana: Record<string, number> = { Lunes: 1, Martes: 2, Miércoles: 3, Jueves: 4, Viernes: 5, Sábado: 6 }
  const [dd, mm, yyyy] = fechaInicio.split('-').map(Number)
  const start = new Date(yyyy, mm - 1, dd)
  const targetDay = diasSemana[diaSemana] ?? 1
  const diff = (targetDay - start.getDay() + 7) % 7
  start.setDate(start.getDate() + diff)
  return `${start.getFullYear()}${String(start.getMonth() + 1).padStart(2, '0')}${String(start.getDate()).padStart(2, '0')}`
}

function generarICal(horario: ClaseConDia[]): string {
  const diasMap: Record<string, string> = { Lunes: 'MO', Martes: 'TU', Miércoles: 'WE', Jueves: 'TH', Viernes: 'FR', Sábado: 'SA' }
  const now = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z'
  let ical = 'BEGIN:VCALENDAR\nVERSION:2.0\nPRODID:-//UniHorario USS//ES\n'
  for (const c of horario) {
    const day = diasMap[c.dia] ?? 'MO'
    ical += 'BEGIN:VEVENT\n'
    ical += `UID:${c.nrc}-${c.dia}-${c.hora_inicio}@unihorario\n`
    ical += `DTSTAMP:${now}\n`
    ical += `SUMMARY:${c.titulo} (${c.tipo})\n`
    ical += `LOCATION:${c.edificio} ${c.salon}\n`
    ical += `DESCRIPTION:NRC: ${c.nrc} | Sección: ${c.seccion} | Instructor: ${c.instructor}\n`
    const startDate = primerDiaClase(c.fecha_inicio, c.dia)
    const endDate = c.fecha_fin.split('-').reverse().join('')
    ical += `DTSTART;TZID=America/Santiago:${startDate}T${c.hora_inicio.replace(':', '')}00\n`
    ical += `DTEND;TZID=America/Santiago:${startDate}T${c.hora_fin.replace(':', '')}00\n`
    ical += `RRULE:FREQ=WEEKLY;BYDAY=${day};UNTIL=${endDate}T235959Z\n`
    ical += 'END:VEVENT\n'
  }
  ical += 'END:VCALENDAR'
  return ical
}

function downloadFile(content: BlobPart, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

type IconComponent = React.ComponentType<SVGProps<SVGSVGElement> & { size?: number }>

interface ExportCtx {
  titulo: string
  opcion: number
}

interface ExportOption {
  id: string
  label: string
  desc: string
  icon: IconComponent
  color: string
  mime: string
  ext: string
  gen: (horario: ClaseConDia[], ctx: ExportCtx) => BlobPart | Promise<BlobPart>
  visual?: boolean
  recommended?: boolean
}

const EXPORT_OPTIONS: ExportOption[] = [
  { id: 'xlsx', label: 'Excel Coloreado', desc: 'Horario con colores por ramo, listo para imprimir', icon: Palette, color: 'var(--color-success)', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ext: 'xlsx', gen: generarExcelColoreado, recommended: true },
  { id: 'png', label: 'Imagen (PNG)', desc: 'Foto del horario con el diseño de UniHorario, ideal para compartir', icon: Eye, color: 'var(--color-primary)', mime: 'image/png', ext: 'png', gen: (h, ctx) => generarPNG(h, ctx), visual: true },
  { id: 'pdf', label: 'PDF', desc: 'El mismo diseño en una página, listo para imprimir', icon: FileText, color: 'var(--color-danger)', mime: 'application/pdf', ext: 'pdf', gen: (h, ctx) => generarPDF(h, ctx), visual: true },
  { id: 'ical', label: 'iCal (.ics)', desc: 'Para Google Calendar, Apple Calendar, Outlook', icon: CalendarClock, color: 'var(--color-accent)', mime: 'text/calendar', ext: 'ics', gen: generarICal },
  { id: 'json', label: 'JSON', desc: 'Respaldo técnico o integración con otras apps', icon: FileCode, color: 'var(--color-muted)', mime: 'application/json', ext: 'json', gen: generarJSON },
]

export default function ExportPage() {
  const store = useStore()
  const [generated, setGenerated] = useState<Record<string, { text?: string; img?: string }>>({})
  const [titulo, setTitulo] = useState('Mi horario')
  const [generating, setGenerating] = useState<string | null>(null)

  if (store.mejoresHorarios.length === 0) {
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center py-12">
        <CalendarClock className="w-12 h-12 mx-auto text-muted mb-4" />
        <h2 className="text-xl font-bold text-fg mb-2">No hay horario para exportar</h2>
        <p className="text-muted mb-6">Primero genera un horario en la pestaña "Horario"</p>
        <button onClick={() => store.setActiveTab(2)} className="btn-primary">
          Ir a Horario
        </button>
      </motion.div>
    )
  }

  const horarioActual = store.mejoresHorarios[store.indiceHorario]
  const num = store.indiceHorario + 1

  const handleGenerate = async (opt: ExportOption) => {
    setGenerating(opt.id)
    try {
      await new Promise(r => setTimeout(r, 100))
      const ctx: ExportCtx = { titulo: titulo.trim() || 'Mi horario', opcion: num }
      const content = await opt.gen(horarioActual, ctx)
      const preview: { text?: string; img?: string } = {}
      if (typeof content === 'string') preview.text = content
      if (opt.visual) preview.img = renderScheduleCanvas(horarioActual, { ...ctx, scale: 1 }).toDataURL('image/png')
      setGenerated(prev => ({ ...prev, [opt.id]: preview }))
      downloadFile(content, `Horario_Opcion_${num}.${opt.ext}`, opt.mime)
    } finally {
      setGenerating(null)
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="space-y-6"
    >
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="flex flex-col sm:flex-row sm:items-end justify-between gap-4"
      >
        <div>
          <h2 className="text-2xl font-bold text-fg">Exportar Resultado</h2>
          <p className="text-muted mt-1">
            Opción <strong className="text-fg">{num}</strong> de <strong className="text-fg">{store.mejoresHorarios.length}</strong>
          </p>
        </div>
        <button onClick={() => store.setIndiceHorario((store.indiceHorario + 1) % store.mejoresHorarios.length)} className="btn-secondary flex items-center gap-2">
          <RotateCcw className="w-4 h-4" />
          Ver otra opción
        </button>
      </motion.div>

      <div className="card rounded-2xl p-4 border border-border flex flex-col sm:flex-row sm:items-center gap-3">
        <label htmlFor="titulo-horario" className="text-sm font-medium text-fg whitespace-nowrap">
          Título del horario
        </label>
        <input
          id="titulo-horario"
          type="text"
          value={titulo}
          maxLength={60}
          onChange={e => setTitulo(e.target.value)}
          placeholder="Mi horario"
          className="input w-full sm:max-w-sm text-sm"
        />
        <span className="text-xs text-muted">Se usa en la imagen y el PDF.</span>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15 }}
        className="grid md:grid-cols-2 xl:grid-cols-3 gap-4"
      >
        {EXPORT_OPTIONS.map((opt, i) => (
          <motion.div
            key={opt.id}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05 * i }}
            className="card rounded-2xl overflow-hidden border border-border relative"
          >
            {'recommended' in opt && opt.recommended && (
              <div className="absolute top-0 right-0 px-2.5 py-1 rounded-bl-xl text-[10px] font-bold uppercase tracking-wider" style={{ background: 'var(--color-success)', color: 'var(--color-bg)' }}>
                Top
              </div>
            )}
            <div className="p-4">
              <div className="flex items-start gap-3 mb-4">
                <motion.div
                  whileHover={{ scale: 1.1 }}
                  className="flex-shrink-0 w-12 h-12 rounded-xl flex items-center justify-center"
                  style={{ background: `${opt.color}15` }}
                >
                  <opt.icon className="w-6 h-6" style={{ color: opt.color }} />
                </motion.div>
                <div>
                  <h3 className="font-semibold text-fg">{opt.label}</h3>
                  <p className="text-sm text-muted mt-0.5">{opt.desc}</p>
                </div>
              </div>

              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => handleGenerate(opt)}
                disabled={generating === opt.id}
                className="btn-primary w-full py-3 rounded-xl font-medium flex items-center justify-center gap-2"
              >
                {generating === opt.id ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Generando...
                  </>
                ) : (
                  <>
                    <Download className="w-5 h-5" />
                    Generar y descargar
                  </>
                )}
              </motion.button>

              {generated[opt.id] && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2 }}
                  className="mt-3"
                >
                  <details className="group" open>
                    <summary className="flex items-center gap-2 text-sm text-muted cursor-pointer list-none p-2 rounded-lg hover:bg-accent/30 transition-colors">
                      <ChevronDown className="w-4 h-4 transition-transform group-open:rotate-180" />
                      Vista previa
                    </summary>
                    {generated[opt.id].img ? (
                      <img
                        src={generated[opt.id].img}
                        alt={`Vista previa de ${opt.label}`}
                        className="mt-2 w-full rounded-xl border border-border"
                      />
                    ) : generated[opt.id].text ? (
                      <pre className="code-block mt-2 max-h-96 overflow-auto whitespace-pre">
                        {generated[opt.id].text}
                      </pre>
                    ) : (
                      <p className="mt-2 px-2 text-xs text-muted">Archivo binario: se descargó listo para abrir.</p>
                    )}
                  </details>
                </motion.div>
              )}
            </div>
          </motion.div>
        ))}
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3 }}
        className="card rounded-2xl p-4 border border-border"
      >
        <div className="flex items-center gap-3 mb-3">
          <Sparkles className="w-5 h-5 text-primary" />
          <h3 className="font-semibold text-fg">Tip: Importar a tu calendario</h3>
        </div>
        <div className="text-sm text-muted space-y-2">
          <p>• <strong>Google Calendar:</strong> Configuración → Importar → Selecciona el archivo <code className="bg-bg px-1.5 py-0.5 rounded text-xs font-mono">.ics</code></p>
          <p>• <strong>Apple Calendar:</strong> Archivo → Importar → Selecciona el archivo <code className="bg-bg px-1.5 py-0.5 rounded text-xs font-mono">.ics</code></p>
          <p>• <strong>Outlook:</strong> Archivo → Abrir y exportar → Importar/Exportar → Importar un calendario iCalendar (.ics)</p>
          <p className="text-primary text-sm">Los eventos se repetirán automáticamente cada semana hasta el fin del semestre.</p>
        </div>
      </motion.div>
    </motion.div>
  )
}