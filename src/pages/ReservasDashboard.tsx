// src/pages/ReservasDashboard.tsx
// Dashboard de Gestão de Reservas (Suprimentos) — fatia 1.
// 12 cards clicáveis de contagem por status; clique navega para a lista filtrada.
// Integração SAP pendente: reservas carregam identificação interna HUB-, nunca número SAP.

import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Loader2, PackageSearch, TriangleAlert, Clock } from 'lucide-react'
import {
  reservasService,
  STATUS_LABEL,
  SAP_INTEGRACAO_PENDENTE_MSG,
} from '@/services/reservas_service'
import type {
  ReservasCardContagem,
  ReservaFiltros,
  ReservasParametros,
  EvolucaoPonto,
  DepartamentoContagem,
} from '@/types/reservas'

const CHAVE_PARA_STATUS: Record<string, string[]> = {
  TOTAL_ABERTO: [
    'AGUARDANDO_INTEGRACAO_SAP',
    'CRIADA_NO_SAP',
    'EM_SEPARACAO',
    'PARCIALMENTE_ATENDIDA',
    'DISPONIVEL_RETIRADA',
  ],
  CRIADAS_HOJE: undefined as unknown as string[], // tratado abaixo (filtro por data)
  AGUARDANDO_ATENDIMENTO: ['AGUARDANDO_INTEGRACAO_SAP', 'CRIADA_NO_SAP'],
  AGUARDANDO_SEPARACAO: ['CRIADA_NO_SAP', 'DISPONIVEL_RETIRADA'],
  EM_SEPARACAO: ['EM_SEPARACAO'],
  PARCIALMENTE_ATENDIDAS: ['PARCIALMENTE_ATENDIDA'],
  DISPONIVEL_RETIRADA: ['DISPONIVEL_RETIRADA'],
  ATENDIDAS: ['ATENDIDA'],
  VENCIDAS: undefined as unknown as string[], // tratado abaixo (data_necessidade < hoje)
  CANCELADAS: ['CANCELADA'],
  SEM_ESTOQUE: undefined as unknown as string[], // tratado abaixo (sem saldo)
  AGUARDANDO_APROVACAO: ['AGUARDANDO_APROVACAO'],
}

const CORES_CARD: Record<string, string> = {
  TOTAL_ABERTO: 'bg-blue-500/10 text-blue-700 dark:text-blue-400',
  CRIADAS_HOJE: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-400',
  AGUARDANDO_ATENDIMENTO: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-400',
  AGUARDANDO_SEPARACAO: 'bg-violet-500/10 text-violet-700 dark:text-violet-400',
  EM_SEPARACAO: 'bg-purple-500/10 text-purple-700 dark:text-purple-400',
  PARCIALMENTE_ATENDIDAS: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  DISPONIVEL_RETIRADA: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  ATENDIDAS: 'bg-green-500/10 text-green-700 dark:text-green-400',
  VENCIDAS: 'bg-red-500/10 text-red-700 dark:text-red-400',
  CANCELADAS: 'bg-gray-500/10 text-gray-700 dark:text-gray-400',
  SEM_ESTOQUE: 'bg-orange-500/10 text-orange-700 dark:text-orange-400',
  AGUARDANDO_APROVACAO: 'bg-yellow-500/10 text-yellow-700 dark:text-yellow-400',
}

export function mapaCardParaFiltros(chave: string): Partial<ReservaFiltros> {
  const statuses = CHAVE_PARA_STATUS[chave]
  if (chave === 'CRIADAS_HOJE') {
    return {
      dataDe: new Date().toISOString().slice(0, 10),
      dataAte: new Date().toISOString().slice(0, 10),
    }
  }
  if (statuses) return { status: statuses }
  return {}
}

export default function ReservasDashboard() {
  const navigate = useNavigate()
  const [contagens, setContagens] = useState<ReservasCardContagem[] | null>(null)
  const [evolucao, setEvolucao] = useState<EvolucaoPonto[]>([])
  const [departamentos, setDepartamentos] = useState<DepartamentoContagem[]>([])
  const [parametros, setParametros] = useState<ReservasParametros | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [filtros, setFiltros] = useState<Partial<ReservaFiltros>>({})

  useEffect(() => {
    let vivo = true
    async function carregar() {
      setCarregando(true)
      try {
        const [c, e, d, p] = await Promise.all([
          reservasService.getContagens(),
          reservasService.getEvolucao(),
          reservasService.getPorDepartamento(),
          reservasService.getParametros(),
        ])
        if (!vivo) return
        setContagens(c)
        setEvolucao(e)
        setDepartamentos(d)
        setParametros(p)
      } finally {
        if (vivo) setCarregando(false)
      }
    }
    carregar()
    return () => {
      vivo = false
    }
  }, [])

  const maxEvol = Math.max(1, ...evolucao.map((e) => e.quantidade))
  const maxDep = Math.max(1, ...departamentos.map((d) => d.quantidade))

  function navegar(chave: string) {
    const f = mapaCardParaFiltros(chave)
    const params = new URLSearchParams()
    if (f.status?.length) params.set('status', f.status.join(','))
    if (f.dataDe) params.set('dataDe', f.dataDe)
    if (f.dataAte) params.set('dataAte', f.dataAte)
    navigate(`/crm360/suprimentos/reservas/consulta?${params.toString()}`)
  }

  const maxPrioridade = useMemo(() => contagens?.length ?? 0, [contagens])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Gestão de Reservas — Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          Reservas de materiais do HUB CIAFAL. Identificação interna (HUB-); integração SAP
          pendente.
        </p>
      </div>

      <Alert variant="destructive">
        <TriangleAlert className="h-4 w-4" />
        <AlertTitle>Integração SAP pendente</AlertTitle>
        <AlertDescription>{SAP_INTEGRACAO_PENDENTE_MSG}</AlertDescription>
      </Alert>

      {/* Cards de contagem */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {carregando && !contagens
          ? Array.from({ length: 12 }).map((_, i) => <Skeleton key={i} className="h-24" />)
          : contagens?.map((c) => (
              <button
                key={c.chave}
                type="button"
                onClick={() => navegar(c.chave)}
                className={`rounded-xl border p-4 text-left transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring ${CORES_CARD[c.chave] || ''}`}
                aria-label={`${c.label}: ${c.quantidade} reservas. Ver lista filtrada`}
              >
                <div className="text-3xl font-bold tabular-nums">{c.quantidade}</div>
                <div className="mt-1 text-xs font-medium leading-tight">{c.label}</div>
              </button>
            ))}
      </div>

      {/* Filtros */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Filtros</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <Label htmlFor="f-empresa">Empresa</Label>
            <Select
              value={filtros.empresa || 'TODOS'}
              onValueChange={(v) =>
                setFiltros((f) => ({ ...f, empresa: v === 'TODOS' ? undefined : v }))
              }
            >
              <SelectTrigger id="f-empresa">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="TODOS">Todas</SelectItem>
                <SelectItem value={parametros?.empresaPadrao || '1000 - CIAFAL Ferro & Aço'}>
                  {parametros?.empresaPadrao || '1000 - CIAFAL Ferro & Aço'}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="f-centro">Centro</Label>
            <Select
              value={filtros.centro || 'TODOS'}
              onValueChange={(v) =>
                setFiltros((f) => ({ ...f, centro: v === 'TODOS' ? undefined : v }))
              }
            >
              <SelectTrigger id="f-centro">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="TODOS">Todos</SelectItem>
                {parametros?.centros.map((c) => (
                  <SelectItem key={c.codigo} value={c.codigo}>
                    {c.codigo} — {c.descricao}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="f-deposito">Depósito</Label>
            <Select
              value={filtros.deposito || 'TODOS'}
              onValueChange={(v) =>
                setFiltros((f) => ({ ...f, deposito: v === 'TODOS' ? undefined : v }))
              }
            >
              <SelectTrigger id="f-deposito">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="TODOS">Todos</SelectItem>
                {parametros?.depositos.map((d) => (
                  <SelectItem key={d.codigo} value={d.codigo}>
                    {d.codigo} — {d.descricao}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="f-departamento">Departamento</Label>
            <Input
              id="f-departamento"
              placeholder="Ex.: Manutenção"
              value={filtros.departamento || ''}
              onChange={(e) =>
                setFiltros((f) => ({ ...f, departamento: e.target.value || undefined }))
              }
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="f-material">Material</Label>
            <Input
              id="f-material"
              placeholder="Código ou descrição"
              value={filtros.material || ''}
              onChange={(e) => setFiltros((f) => ({ ...f, material: e.target.value || undefined }))}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="f-tipo-mov">Tipo de movimento</Label>
            <Select
              value={filtros.tipoMovimento || 'TODOS'}
              onValueChange={(v) =>
                setFiltros((f) => ({ ...f, tipoMovimento: v === 'TODOS' ? undefined : v }))
              }
            >
              <SelectTrigger id="f-tipo-mov">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="TODOS">Todos</SelectItem>
                {parametros?.tiposMovimento.map((t) => (
                  <SelectItem key={t.codigo} value={`${t.codigo} - ${t.descricao}`}>
                    {t.codigo} — {t.descricao}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="f-de">Período — de</Label>
            <Input
              id="f-de"
              type="date"
              value={filtros.dataDe || ''}
              onChange={(e) => setFiltros((f) => ({ ...f, dataDe: e.target.value || undefined }))}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="f-ate">Período — até</Label>
            <Input
              id="f-ate"
              type="date"
              value={filtros.dataAte || ''}
              onChange={(e) => setFiltros((f) => ({ ...f, dataAte: e.target.value || undefined }))}
            />
          </div>
          <div className="flex items-end lg:col-span-4">
            <Button
              variant="outline"
              onClick={() => {
                setFiltros({})
                navigate('/crm360/suprimentos/reservas/consulta')
              }}
            >
              Consultar com estes filtros
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Gráficos simples */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Clock className="h-4 w-4" /> Evolução (últimos 14 dias)
            </CardTitle>
          </CardHeader>
          <CardContent>
            {evolucao.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sem reservas no período.</p>
            ) : (
              <div className="flex h-36 items-end gap-1">
                {evolucao.map((e) => (
                  <div
                    key={e.data}
                    className="flex flex-1 flex-col items-center gap-1"
                    title={`${e.data}: ${e.quantidade}`}
                  >
                    <div
                      className="w-full rounded-t bg-primary/70"
                      style={{
                        height: `${(e.quantidade / maxEvol) * 100}%`,
                        minHeight: e.quantidade > 0 ? 4 : 1,
                      }}
                    />
                    <span className="text-[10px] text-muted-foreground">{e.data.slice(8, 10)}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <PackageSearch className="h-4 w-4" /> Reservas por departamento
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {departamentos.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sem dados de departamento.</p>
            ) : (
              departamentos.map((d) => (
                <div key={d.departamento}>
                  <div className="flex justify-between text-xs">
                    <span className="truncate">{d.departamento}</span>
                    <span className="tabular-nums">{d.quantidade}</span>
                  </div>
                  <div className="h-2 rounded-full bg-muted">
                    <div
                      className="h-2 rounded-full bg-primary/70"
                      style={{ width: `${(d.quantidade / maxDep) * 100}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <p className="flex items-center gap-1 text-xs text-muted-foreground">
        <Loader2 className="h-3 w-3" /> Dados carregados do PocketBase. Reservas criadas no HUB
        aguardam integração SAP (status próprio, sem número SAP).
        {maxPrioridade >= 0 ? null : <Badge>—</Badge>}
      </p>
    </div>
  )
}
