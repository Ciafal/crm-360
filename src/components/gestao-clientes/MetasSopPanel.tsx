// src/components/gestao-clientes/MetasSopPanel.tsx
// Aba "Metas S&OP — Previsto x Realizado" (Gestão de Clientes & Cobertura da Carteira).
// Fatia P0.1: filtros (ano/mês, visão mensal|anual, R$|t), visão mensal analítica e
// visão anual matricial expansível. Sem cards de risco/títulos/pedidos atrasados/plano
// de ação/exportações (fatias seguintes).

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { useAuth } from '@/hooks/use-auth'
import { METAS_SOP_STATUS_INFO } from '@/services/metas_sop_calc'
import {
  calcularMetasSop,
  type MetasSopAnoLinha,
  type MetasSopClienteRow,
  type MetasSopResultado,
  type MetasSopUnidade,
  type MetasSopVisao,
} from '@/services/metas_sop_service'
import { MetasSopVisaoMensal } from './MetasSopVisaoMensal'
import { MetasSopVisaoAnual } from './MetasSopVisaoAnual'
import { MetasSopResumoExecutivo } from './MetasSopResumoExecutivo'
import { ChevronDown, ChevronRight, RefreshCw } from 'lucide-react'

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']

/** Opções do filtro de status (valores do cálculo central — UPPERCASE). */
const STATUS_FILTRO_OPTIONS: { value: string; label: string }[] = (
  [
    'META_SUPERADA',
    'META_ATINGIDA',
    'EM_LINHA',
    'POTENCIALMENTE_COBERTA',
    'NECESSITA_ACAO_COMERCIAL',
    'NECESSITA_ACAO_OPERACIONAL',
    'ATENCAO',
    'CRITICO',
    'SEM_FATURAMENTO',
    'SEM_META_DEFINIDA',
  ] as const
).map((s) => ({ value: s, label: METAS_SOP_STATUS_INFO[s].label }))

const STATUS_TONE_CLASS: Record<string, string> = {
  green: 'bg-green-100 text-green-800 border-green-200',
  emerald: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  blue: 'bg-blue-100 text-blue-800 border-blue-200',
  amber: 'bg-amber-100 text-amber-800 border-amber-200',
  orange: 'bg-orange-100 text-orange-800 border-orange-200',
  red: 'bg-red-100 text-red-800 border-red-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
}

export function StatusMetaBadge({ status }: { status: keyof typeof METAS_SOP_STATUS_INFO }) {
  const info = METAS_SOP_STATUS_INFO[status]
  return (
    <Badge
      variant="outline"
      className={cn('text-[11px] whitespace-nowrap', STATUS_TONE_CLASS[info.tone])}
    >
      {info.label}
    </Badge>
  )
}

interface MetasSopPanelProps {
  /** Injetável para testes/demonstração (fixture Cliente Teste A). */
  dadosOverride?: MetasSopResultado
}

/** Linha da visão ativa (mensal OU anual) — união das duas shapes do serviço. */
type LinhaResumo = MetasSopClienteRow | MetasSopAnoLinha

/** Grandezas normalizadas de uma linha, seja da visão mensal ou da anual. */
function grandezasLinha(r: LinhaResumo) {
  if ('metaAnual' in r) {
    return {
      meta: r.metaAnual,
      realizado: r.realizadoAcumulado,
      gapComercial: r.gapComercialAnual,
      carteira: r.carteiraPrevistaAcumulada,
    }
  }
  return {
    meta: r.meta,
    realizado: r.realizado,
    gapComercial: r.gapComercial,
    carteira: r.carteiraPrevistaPeriodo,
  }
}

export function MetasSopPanel({ dadosOverride }: MetasSopPanelProps) {
  const { user } = useAuth()
  // Perfil RBAC — o serviço de metas S&OP filtra a carteira por role/userId.
  const userRole = (user?.role ?? '').toUpperCase()
  const hoje = useMemo(() => new Date(), [])
  const anoAtual = hoje.getFullYear()

  const [ano, setAno] = useState(anoAtual)
  const [mes, setMes] = useState(hoje.getMonth() + 1)
  const [visao, setVisao] = useState<MetasSopVisao>('mensal')
  const [unidade, setUnidade] = useState<MetasSopUnidade>('t')
  const [busca, setBusca] = useState('')
  const [filtroRep, setFiltroRep] = useState('ALL')
  const [filtroStatus, setFiltroStatus] = useState('ALL')
  const [ordem, setOrdem] = useState<'gap_comercial' | 'atingimento' | 'nome' | 'meta'>(
    'gap_comercial',
  )
  const [pagina, setPagina] = useState(1)
  const [tamPagina] = useState(10)
  const [resultado, setResultado] = useState<MetasSopResultado | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [expandido, setExpandido] = useState<Set<string>>(new Set())

  const carregar = useCallback(async () => {
    if (dadosOverride) {
      setResultado(dadosOverride)
      return
    }
    setCarregando(true)
    try {
      const res = await calcularMetasSop({
        ano,
        mes,
        unidade,
        visao,
        userRole,
        userId: user?.id ?? '',
      })
      setResultado(res)
    } finally {
      setCarregando(false)
    }
  }, [ano, mes, unidade, visao, userRole, user?.id, dadosOverride])

  useEffect(() => {
    void carregar()
  }, [carregar])

  const formatValor = useCallback(
    (v: number | null) => {
      if (v === null) return '—'
      return unidade === 't'
        ? `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} t`
        : v.toLocaleString('pt-BR', {
            style: 'currency',
            currency: 'BRL',
            maximumFractionDigits: 0,
          })
    },
    [unidade],
  )

  const formatPct = (v: number | null) => (v === null ? '—' : `${v.toFixed(1)}%`)

  const aplicaFiltros = <
    T extends { nomeCliente: string; codigoSap: string; representanteNome: string; status: string },
  >(
    lista: T[],
  ): T[] => {
    let out = lista
    if (filtroRep !== 'ALL') out = out.filter((r) => r.representanteNome === filtroRep)
    if (filtroStatus !== 'ALL') out = out.filter((r) => r.status === filtroStatus)
    if (busca.trim()) {
      const q = busca.trim().toLowerCase()
      out = out.filter(
        (r) =>
          r.nomeCliente.toLowerCase().includes(q) ||
          r.codigoSap.toLowerCase().includes(q) ||
          r.representanteNome.toLowerCase().includes(q),
      )
    }
    return out
  }

  const linhasMensais = useMemo(() => {
    if (!resultado) return []
    const lista = aplicaFiltros([...resultado.mensal])
    lista.sort((a, b) => {
      switch (ordem) {
        case 'atingimento':
          return (b.atingimentoPercent ?? -1) - (a.atingimentoPercent ?? -1)
        case 'nome':
          return a.nomeCliente.localeCompare(b.nomeCliente, 'pt-BR')
        case 'meta':
          return (b.meta ?? -1) - (a.meta ?? -1)
        default:
          return (b.gapComercial ?? -1) - (a.gapComercial ?? -1)
      }
    })
    return lista
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resultado, busca, ordem, filtroRep, filtroStatus])

  const linhasAnuais = useMemo(() => {
    if (!resultado) return []
    const lista = aplicaFiltros([...resultado.anual])
    return lista.sort((a, b) => (b.gapComercialAnual ?? -1) - (a.gapComercialAnual ?? -1))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resultado, busca, filtroRep, filtroStatus])

  /** Linha da visão ativa já filtrada — base do Resumo Executivo e das tabelas. */
  const linhasResumo = useMemo(
    () => (visao === 'mensal' ? linhasMensais : linhasAnuais) as LinhaResumo[],
    [visao, linhasMensais, linhasAnuais],
  )

  const somaResumo = useMemo(() => {
    const soma = linhasResumo.reduce(
      (acc, r) => {
        const g = grandezasLinha(r)
        return {
          meta: acc.meta + (g.meta ?? 0),
          realizado: acc.realizado + (g.realizado ?? 0),
          gapComercial: acc.gapComercial + (g.gapComercial ?? 0),
          carteira: acc.carteira + (g.carteira ?? 0),
        }
      },
      { meta: 0, realizado: 0, gapComercial: 0, carteira: 0 },
    )
    return soma
  }, [linhasResumo])

  useEffect(() => setPagina(1), [busca, ordem, visao, ano, mes, filtroRep, filtroStatus])

  const totalPaginas = Math.max(1, Math.ceil(linhasMensais.length / tamPagina))
  const paginaAtual = Math.min(pagina, totalPaginas)
  const linhasMensaisPaginadas = linhasMensais.slice(
    (paginaAtual - 1) * tamPagina,
    paginaAtual * tamPagina,
  )

  const toggleExpandido = (id: string) =>
    setExpandido((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <div className="space-y-4" data-testid="metas-sop-panel">
      {/* Cabeçalho da aba */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="metas-sop-ano">
            Ano
          </label>
          <Select value={String(ano)} onValueChange={(v) => setAno(Number(v))}>
            <SelectTrigger id="metas-sop-ano" className="w-28" aria-label="Selecionar ano">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[anoAtual + 1, anoAtual, anoAtual - 1, anoAtual - 2].map((a) => (
                <SelectItem key={a} value={String(a)}>
                  {a}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="metas-sop-mes">
            Mês
          </label>
          <Select
            value={String(mes)}
            onValueChange={(v) => setMes(Number(v))}
            disabled={visao === 'anual'}
          >
            <SelectTrigger id="metas-sop-mes" className="w-32" aria-label="Selecionar mês">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MESES.map((label, i) => (
                <SelectItem key={i + 1} value={String(i + 1)}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <span className="text-xs font-medium text-muted-foreground block">Visão</span>
          <div
            className="inline-flex rounded-md border p-0.5"
            role="group"
            aria-label="Alternar visão mensal ou anual"
          >
            {(['mensal', 'anual'] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="button"
                aria-pressed={visao === v}
                onClick={() => setVisao(v)}
                className={cn(
                  'px-3 py-1.5 text-xs font-medium rounded transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary',
                  visao === v
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-muted',
                )}
              >
                {v === 'mensal' ? 'Visão Mensal' : 'Visão Anual'}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-1">
          <span className="text-xs font-medium text-muted-foreground block">Unidade</span>
          <div
            className="inline-flex rounded-md border p-0.5"
            role="group"
            aria-label="Alternar unidade entre reais e toneladas"
          >
            {(['t', 'brl'] as const).map((u) => (
              <button
                key={u}
                type="button"
                aria-pressed={unidade === u}
                onClick={() => setUnidade(u)}
                className={cn(
                  'px-3 py-1.5 text-xs font-medium rounded transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary',
                  unidade === u
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-muted',
                )}
              >
                {u === 't' ? 'Toneladas (t)' : 'R$'}
              </button>
            ))}
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void carregar()}
          disabled={carregando}
          className="ml-auto"
        >
          <RefreshCw
            className={cn(
              'h-4 w-4 mr-1.5',
              carregando && 'animate-spin motion-reduce:animate-none',
            )}
            aria-hidden
          />
          Atualizar
        </Button>
      </div>

      {resultado?.metasIndisponiveis && (
        <Card>
          <CardContent className="py-3 text-sm text-amber-800 bg-amber-50 border-amber-200">
            Integração pendente — dados indisponíveis (metas S&OP oficiais não carregadas).
          </CardContent>
        </Card>
      )}

      {/* Resumo Executivo com drill-down (deriva da MESMA lista filtrada das tabelas) */}
      <MetasSopResumoExecutivo
        visao={visao}
        unidade={unidade}
        totalLinhas={linhasResumo.length}
        somaMeta={somaResumo.meta}
        somaRealizado={somaResumo.realizado}
        somaGapComercial={somaResumo.gapComercial}
        somaCarteira={somaResumo.carteira}
        atingimentoConsolidado={
          somaResumo.meta && somaResumo.meta > 0
            ? (somaResumo.realizado / somaResumo.meta) * 100
            : null
        }
        formatValor={formatValor}
        formatPct={formatPct}
        linhas={linhasResumo}
      />

      {/* Busca + ordenação */}
      <div className="flex flex-wrap items-center gap-3">
        <Input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar cliente, código SAP ou representante…"
          className="w-full sm:w-80"
          aria-label="Buscar na tabela de metas S&OP"
          type="search"
        />
        {visao === 'mensal' && (
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground" htmlFor="metas-sop-ordem">
              Ordenar por
            </label>
            <Select value={ordem} onValueChange={(v) => setOrdem(v as typeof ordem)}>
              <SelectTrigger id="metas-sop-ordem" className="w-56" aria-label="Ordenar por">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="gap_comercial">Gap comercial (maior primeiro)</SelectItem>
                <SelectItem value="atingimento">% atingimento</SelectItem>
                <SelectItem value="meta">Meta S&OP</SelectItem>
                <SelectItem value="nome">Nome do cliente</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="space-y-1">
          <label
            className="text-xs font-medium text-muted-foreground"
            htmlFor="metas-sop-representante"
          >
            Representante
          </label>
          <Select value={filtroRep} onValueChange={setFiltroRep}>
            <SelectTrigger
              id="metas-sop-representante"
              className="w-52"
              aria-label="Filtrar por representante"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Todos os representantes</SelectItem>
              {(resultado?.representantes ?? []).map((rep) => (
                <SelectItem key={rep} value={rep}>
                  {rep}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="metas-sop-status">
            Status
          </label>
          <Select value={filtroStatus} onValueChange={setFiltroStatus}>
            <SelectTrigger
              id="metas-sop-status"
              className="w-56"
              aria-label="Filtrar por status da meta"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Todos os status</SelectItem>
              {STATUS_FILTRO_OPTIONS.map((s) => (
                <SelectItem key={s.value} value={s.value}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {visao === 'mensal' ? (
        <MetasSopVisaoMensal
          linhas={linhasMensaisPaginadas}
          totalLinhas={linhasMensais.length}
          pagina={paginaAtual}
          totalPaginas={totalPaginas}
          onPaginaChange={setPagina}
          unidade={unidade}
          formatValor={formatValor}
          formatPct={formatPct}
        />
      ) : (
        <MetasSopVisaoAnual
          linhas={linhasAnuais}
          expandido={expandido}
          onToggle={toggleExpandido}
          unidade={unidade}
          ano={ano}
          formatValor={formatValor}
          formatPct={formatPct}
        />
      )}
    </div>
  )
}

export { MESES }
export type { MetasSopAnoLinha, MetasSopClienteRow }
