import { useMemo, useRef, useState } from 'react'
import { Mic, Square, Send, Volume2, Package, AlertCircle, Loader2 } from 'lucide-react'
import { Button, Input } from '../../components/ui'
import { MCard } from '../../components/mobile'
import { useToast, useWms } from '../../module/hooks'
import { byId, cellItems } from '../../api/selectors'
import { getApiBaseUrl } from '../../host/serverConfig'

type VoiceResult = {
  transcript: string
  cell_id: string | null
  exists: boolean
  items: { name: string; sku: string; qty: number; unit: string }[]
  speech: string
}

// Кодирование Float32 PCM в WAV 16-bit для Vosk
function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2)
  const view = new DataView(buffer)
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i))
  }
  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeStr(36, 'data')
  view.setUint32(40, samples.length * 2, true)

  let offset = 44
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true)
  }
  return new Blob([buffer], { type: 'audio/wav' })
}

function speakText(text: string) {
  try {
    if (!('speechSynthesis' in window)) return
    window.speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.lang = 'ru-RU'
    u.rate = 1.05
    window.speechSynthesis.speak(u)
  } catch {
    /* ignore */
  }
}

export default function Voice() {
  const { products, locations, stock } = useWms()
  const push = useToast((s) => s.push)
  const pm = useMemo(() => byId(products), [products])

  const [recording, setRecording] = useState(false)
  const [loading, setLoading] = useState(false)
  const [manualText, setManualText] = useState('')
  const [result, setResult] = useState<VoiceResult | null>(null)

  const streamRef = useRef<MediaStream | null>(null)
  const ctxRef = useRef<AudioContext | null>(null)
  const chunksRef = useRef<Float32Array[]>([])

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const ctx = new AudioContext({ sampleRate: 16000 })
      const source = ctx.createMediaStreamSource(stream)
      const processor = ctx.createScriptProcessor(4096, 1, 1)

      chunksRef.current = []
      processor.onaudioprocess = (e) => {
        chunksRef.current.push(new Float32Array(e.inputBuffer.getChannelData(0)))
      }

      source.connect(processor)
      processor.connect(ctx.destination)

      streamRef.current = stream
      ctxRef.current = ctx
      setRecording(true)
    } catch {
      push('Нет доступа к микрофону — проверьте разрешения или используйте ввод ниже', 'err')
    }
  }

  const stopAndRecognize = async () => {
    setRecording(false)
    setLoading(true)

    const sampleRate = ctxRef.current?.sampleRate ?? 16000
    streamRef.current?.getTracks().forEach((t) => t.stop())
    await ctxRef.current?.close()

    const totalLen = chunksRef.current.reduce((acc, c) => acc + c.length, 0)
    const merged = new Float32Array(totalLen)
    let pos = 0
    for (const c of chunksRef.current) {
      merged.set(c, pos)
      pos += c.length
    }

    const wavBlob = encodeWav(merged, sampleRate)
    const form = new FormData()
    form.append('file', wavBlob, 'voice.wav')

    try {
      const token = localStorage.getItem('wms:token_v1')
      const res = await fetch(`${getApiBaseUrl()}/voice/recognize`, { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: form })
      if (!res.ok) throw new Error(await res.text())
      const data: VoiceResult = await res.json()
      setResult(data)
      speakText(data.speech)
    } catch (e: any) {
      push('Ошибка связи с Vosk-сервером (проверьте, запущен ли uvicorn на порту 8000)', 'err')
    } finally {
      setLoading(false)
    }
  }

  // Запасной текстовый поиск по локальному стору (если в зале слишком шумно для микрофона)
  const handleTextQuery = (phrase: string) => {
    const clean = phrase.trim().toUpperCase().replace(/Ё/g, 'Е')
    const match = clean.match(/([А-ЯA-Z])\s*[-–]?\s*(\d+)\s*[-–]?\s*(\d+)/)
    if (!match) {
      const res: VoiceResult = {
        transcript: phrase,
        cell_id: null,
        exists: false,
        items: [],
        speech: 'Укажите адрес ячейки, например: Остатки в ячейке А-1-1',
      }
      setResult(res)
      speakText(res.speech)
      return
    }
    const latToCyr: Record<string, string> = { A: 'А', B: 'В', C: 'С', E: 'Е', H: 'Н', K: 'К', M: 'М', O: 'О', P: 'Р', T: 'Т', X: 'Х' }
    const cellId = `${latToCyr[match[1]] ?? match[1]}-${match[2]}-${match[3]}`
    const loc = locations.find((l) => l.id === cellId)
    if (!loc) {
      const res: VoiceResult = { transcript: phrase, cell_id: cellId, exists: false, items: [], speech: `Ячейка ${cellId} не найдена.` }
      setResult(res)
      speakText(res.speech)
      return
    }
    const items = cellItems(stock, cellId).map((r) => {
      const p = pm.get(r.productId)
      return { name: p?.name ?? r.productId, sku: p?.sku ?? '', qty: r.qty, unit: p?.unit ?? 'шт.' }
    })
    const speech = items.length
      ? `В ячейке ${cellId} находится: ` + items.map((i) => `${i.name}, ${i.qty} ${i.unit}`).join('; ')
      : `Ячейка ${cellId} пуста.`
    setResult({ transcript: phrase, cell_id: cellId, exists: true, items, speech })
    speakText(speech)
  }

  return (
    <div className="space-y-4">
      <MCard className="space-y-4 text-center">
        <div className="text-sm text-muted">
          Нажмите на микрофон и скажите: <b>«Остатки в ячейке А-1-1»</b>, затем нажмите <b>Стоп</b>
        </div>

        <div className="flex justify-center">
          <button
            type="button"
            disabled={loading}
            onClick={recording ? stopAndRecognize : startRecording}
            className={`flex h-24 w-24 items-center justify-center rounded-full shadow-lg transition active:scale-95 ${
              recording ? 'animate-pulse bg-danger text-white' : 'bg-primary text-white'
            }`}
          >
            {loading ? <Loader2 size={36} className="animate-spin" /> : recording ? <Square size={32} /> : <Mic size={36} />}
          </button>
        </div>

        <div className="text-sm font-semibold">
          {loading ? 'Vosk распознаёт речь…' : recording ? 'Идёт запись… Нажмите квадрат, чтобы закончить' : 'Нажмите на микрофон для записи'}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!manualText.trim()) return
            handleTextQuery(manualText)
            setManualText('')
          }}
          className="flex gap-2 pt-2 text-left"
        >
          <div className="flex-1">
            <Input big placeholder="Или введите текстом: А-1-1" value={manualText} onChange={(e) => setManualText(e.target.value)} />
          </div>
          <Button big type="submit" disabled={!manualText.trim()}>
            <Send size={20} />
          </Button>
        </form>
      </MCard>

      {result && (
        <MCard className={result.exists ? 'border-primary space-y-3' : 'border-danger space-y-2'}>
          {result.transcript && (
            <div className="text-xs text-muted">
              Распознано Vosk: <b className="italic">«{result.transcript}»</b>
            </div>
          )}

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold">
              {result.exists ? <Package size={20} className="text-primary" /> : <AlertCircle size={20} className="text-danger" />}
              <span>{result.cell_id ? `Ячейка ${result.cell_id}` : 'Запрос не распознан'}</span>
            </div>
            <button
              type="button"
              onClick={() => speakText(result.speech)}
              className="inline-flex items-center gap-1 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent"
            >
              <Volume2 size={16} /> Озвучить
            </button>
          </div>

          {!result.exists ? (
            <p className="text-sm text-danger">{result.speech}</p>
          ) : result.items.length > 0 ? (
            <div className="space-y-2 border-t border-line pt-2 text-sm">
              {result.items.map((item, idx) => (
                <div key={idx} className="flex items-center justify-between">
                  <div>
                    <div className="font-semibold">{item.name}</div>
                    {item.sku && <div className="text-xs text-muted">{item.sku}</div>}
                  </div>
                  <div className="text-base font-bold">
                    {item.qty} {item.unit}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">Ячейка пуста (остаток: 0)</p>
          )}
        </MCard>
      )}
    </div>
  )
}
