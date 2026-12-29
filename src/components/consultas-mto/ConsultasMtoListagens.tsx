import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Loader2, RefreshCw } from 'lucide-react'
import { consultasMtoService } from '@/services/consultas_mto_service'
import { useAuth } from '@/hooks/use-auth'
import type { ConsultaMto } from '@/types/consultas_mto'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

export const RESULTADO_COR: Record<string, string> = {
  VERDE: 'bg-green-600 text-white',
  AMARELO: 'bg-amber-500 text-white',
  VERMELHO: 'bg-red-600 text-white',
  INCOMPLETO: 'bg-slate-500 text-white',
  OK: 'bg-green-100 text-green-800',
  DE_ACORDO: 'bg-green-100 text-green-800',
  ATENCAO: 'bg-amber-100 text-amber-800',
  VIABILIDADE_DE_PRODUCAO: 'bg-amber-100 text-amber-800',
  FORA: 'bg-red-100 text-red-800',
  PENDENTE: 'bg-slate-200 text-slate-700',
  NA: 'bg-slate-100 text-slate-500',
}

export const STATUS_LABEL: Record<string, string> = {
  RASCUNHO: 'Rascunho',
  EM_ANALISE: 'Em análise',
  APROVADA: 'Aprovada',
  REPROVADA: 'Reprovada',
  EM_DESENVOLVIMENTO: 'Em desenvolvimento',
}

export const LABEL_PRODUTO: Record<string, string> = {
  REDONDO: 'Redondo',
  QUADRADO: 'Quadrado',
  BARRA_CHATA: 'Barra Chata',
  CANTONEIRA: 'Cantoneira',
}

/** Bloco com contagens reais por status e resultado técnico. */
export function ConsultasDashboard() {
  const [consultas, setConsultas] = useState<ConsultaMto[]>([])
  const [carregando, setCarregando] = useState(true)

  useEffect(() => {
    consultasMtoService
      .listar({ limit: 500 })
      .then(setConsultas)
      .finally(() => setCarregando(false))
  }, [])

  const porResultado = useMemo(() => {
    const acc: Record<string, number> = { VERDE: 0, AMARELO: 0, VERMELHO: 0, INCOMPLETO: 0 }
    consultas.forEach((c) => {
      if (c.resultadoTecnico && acc[c.resultadoTecnico] !== undefined) acc[c.resultadoTecnico]++
    })
    return acc
  }, [consultas])

  const porStatus = useMemo(() => {
    const acc: Record<string, number> = {}
    consultas.forEach((c) => {
      acc[c.status] = (acc[c.status] || 0) + 1
    })
    return acc
  }, [consultas])

  if (carregando)
    return (
      <div className="grid gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
    )

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        {(['VERDE', 'AMARELO', 'VERMELHO', 'INCOMPLETO'] as const).map((r) => (
          <Card key={r}>
            <CardContent className="p-4">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">{r}</p>
              <p className="text-3xl font-bold">{porResultado[r]}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Consultas por status</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {Object.keys(porStatus).length === 0 && (
            <p className="text-sm text-muted-foreground">Nenhuma consulta ainda.</p>
          )}
          {Object.entries(porStatus).map(([s, n]) => (
            <Badge key={s} variant="outline">
              {STATUS_LABEL[s] || s}: {n}
            </Badge>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}

/** Listagem com filtros básicos (cliente, produto, aço, resultado, status). */
export function ConsultasGestao({
  fixarResultado,
  fixarStatus,
  fixarResponsavelId,
  fixarEaVigente,
  titulo,
  descricao,
  mostrarFiltros = true,
  comEventos = false,
}: {
  fixarResultado?: string
  fixarStatus?: string
  fixarResponsavelId?: boolean
  fixarEaVigente?: boolean
  titulo: string
  descricao: string
  mostrarFiltros?: boolean
  comEventos?: boolean
}) {
  const { user } = useAuth()
  const [searchParams] = useSearchParams()
  const [consultas, setConsultas] = useState<ConsultaMto[]>([])
  const [carregando, setCarregando] = useState(true)
  const [fCliente, setFCliente] = useState(searchParams.get('consulta') || '')
  const [fProduto, setFProduto] = useState('')
  const [fAco, setFAco] = useState('')
  const [fResultado, setFResultado] = useState(fixarResultado || '')
  const [fStatus, setFStatus] = useState(fixarStatus || '')
  const [expandida, setExpandida] = useState<string | null>(null)
  const [eventos, setEventos] = useState<
    Record<string, { evento: string; detalhes: string; created: string; usuarioNome: string }[]>
  >({})

  function carregar() {
    setCarregando(true)
    consultasMtoService
      .listar({
        cliente: fCliente || undefined,
        produto: fProduto || undefined,
        aco: fAco || undefined,
        resultadoTecnico: fResultado || undefined,
        status: fStatus || undefined,
        responsavelId: fixarResponsavelId ? user?.id || '—' : undefined,
        limit: 300,
      })
      .then((lista) => {
        const filtrada = fixarEaVigente ? lista.filter((c) => c.eaVigente) : lista
        setConsultas(filtrada)
      })
      .finally(() => setCarregando(false))
  }

  useEffect(carregar, [fCliente, fProduto, fAco, fResultado, fStatus, user?.id])

  async function toggleEventos(id: string) {
    if (expandida === id) {
      setExpandida(null)
      return
    }
    setExpandida(id)
    if (!eventos[id]) {
      const evs = await consultasMtoService.eventos(id)
      setEventos((prev) => ({
        ...prev,
        [id]: evs.map((e) => ({
          evento: e.evento,
          detalhes: e.detalhes,
          created: e.created,
          usuarioNome: e.usuarioNome,
        })),
      }))
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{titulo}</h1>
        <p className="text-sm text-muted-foreground">{descricao}</p>
      </div>

      {mostrarFiltros && (
        <Card>
          <CardContent className="grid gap-3 p-4 sm:grid-cols-6">
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="f-cliente">Cliente / código</Label>
              <Input
                id="f-cliente"
                value={fCliente}
                onChange={(ev) => setFCliente(ev.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="space-y-1">
              <Label>Produto</Label>
              <Select value={fProduto} onValueChange={setFProduto}>
                <SelectTrigger aria-label="Produto">
                  <SelectValue placeholder="Todos" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Todos</SelectItem>
                  {Object.entries(LABEL_PRODUTO).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="f-aco">Aço</Label>
              <Input
                id="f-aco"
                value={fAco}
                onChange={(ev) => setFAco(ev.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="space-y-1">
              <Label>Resultado</Label>
              <Select value={fResultado} onValueChange={setFResultado}>
                <SelectTrigger aria-label="Resultado técnico">
                  <SelectValue placeholder="Todos" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Todos</SelectItem>
                  {['VERDE', 'AMARELO', 'VERMELHO', 'INCOMPLETO'].map((r) => (
                    <SelectItem key={r} value={r}>
                      {r}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Status</Label>
              <Select value={fStatus} onValueChange={setFStatus}>
                <SelectTrigger aria-label="Status">
                  <SelectValue placeholder="Todos" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Todos</SelectItem>
                  {Object.entries(STATUS_LABEL).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="flex justify-end">
        <Button variant="outline" size="sm" onClick={carregar} aria-label="Recarregar">
          <RefreshCw className="mr-1 h-3.5 w-3.5" /> Recarregar
        </Button>
      </div>

      {carregando ? (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      ) : consultas.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            Nenhuma consulta encontrada com os filtros atuais.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {consultas.map((c) => (
            <Card key={c.id}>
              <CardContent className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold">{c.codigo}</span>
                      <Badge className={RESULTADO_COR[c.resultadoTecnico] || 'bg-slate-200'}>
                        {c.resultadoTecnico || 'SEM ANÁLISE'}
                      </Badge>
                      <Badge variant="outline">{STATUS_LABEL[c.status] || c.status}</Badge>
                      {c.eaVigente && <Badge variant="secondary">EA vigente</Badge>}
                    </div>
                    <p className="mt-1 truncate text-sm">
                      {c.clienteNome} · {LABEL_PRODUTO[c.produto] || c.produto} · {c.aco} ·{' '}
                      {c.dimensao1Mm}
                      {c.dimensao2Mm ? ` × ${c.dimensao2Mm}` : ''} mm · {c.comprimentoSolicitadoMm}{' '}
                      mm
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Resp.: {c.responsavelNome || '—'} ·{' '}
                      {new Date(c.created).toLocaleDateString('pt-BR')}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => toggleEventos(c.id)}
                    aria-expanded={expandida === c.id}
                  >
                    {comEventos ? 'Trilha de eventos' : 'Detalhes'}
                  </Button>
                </div>
                {c.resultadoResumo && (
                  <p className="mt-2 text-xs text-muted-foreground">{c.resultadoResumo}</p>
                )}
                {expandida === c.id && (
                  <div className="mt-3 space-y-2 border-t pt-3">
                    {(c.quadro as unknown as any[])?.length > 0 ? (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="text-left text-muted-foreground">
                              <th className="py-1 pr-2">Critério</th>
                              <th className="py-1 pr-2">Situação identificada</th>
                              <th className="py-1 pr-2">Resultado</th>
                              <th className="py-1 pr-2">O que fazer</th>
                              <th className="py-1 pr-2">Setor responsável</th>
                              <th className="py-1">De acordo</th>
                            </tr>
                          </thead>
                          <tbody>
                            {c.quadro.map((l, i) => (
                              <tr key={i} className="border-t">
                                <td className="py-1 pr-2 font-medium">{l.criterio}</td>
                                <td className="py-1 pr-2">{l.situacao}</td>
                                <td className="py-1 pr-2">
                                  <Badge className={RESULTADO_COR[l.resultado] || ''}>
                                    {l.resultado}
                                  </Badge>
                                </td>
                                <td className="py-1 pr-2">{l.oQueFazer}</td>
                                <td className="py-1 pr-2">{l.setorResponsavel}</td>
                                <td className="py-1">{l.deAcordo || '—'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        Sem quadro de análise registrado.
                      </p>
                    )}
                    {comEventos && eventos[c.id] && (
                      <div className="space-y-1">
                        <p className="text-xs font-semibold">Trilha de eventos</p>
                        {eventos[c.id].length === 0 ? (
                          <p className="text-xs text-muted-foreground">Sem eventos.</p>
                        ) : (
                          eventos[c.id].map((e, i) => (
                            <p key={i} className="text-xs text-muted-foreground">
                              {new Date(e.created).toLocaleString('pt-BR')} · {e.evento} ·{' '}
                              {e.detalhes} · {e.usuarioNome}
                            </p>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
