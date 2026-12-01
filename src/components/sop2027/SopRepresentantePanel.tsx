/**
 * Painel "Meta Representante" do S&OP | Planejamento Comercial (dinâmico).
 *
 * A UI apenas consome o motor sop2027_dinamico: as linhas do grid (SopGridRow,
 * já filtradas por RBAC + empresa no nível da página) são convertidas
 * (converterLinhaDinamica), filtradas localmente, consolidadas por representante
 * (consolidarPorRepresentante) e resumidas nos 10 KPIs (calcularKpisRepresentante).
 * Nenhuma regra de cálculo vive aqui.
 *
 * Estrutura: Bloco A–D (10 KPIs) → barra de filtros → grid expansível por
 * representante (drill-down até o cliente) → linha de total geral.
 */

import { useMemo, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  ChevronDown,
  ChevronRight,
  Users,
  Target,
  TrendingUp,
  TrendingDown,
  Percent,
  Download,
  Filter,
  Wallet,
  Clock,
  BarChart3,
} from 'lucide-react'
import {
  anosHistorico,
  calcularKpisRepresentante,
  consolidarPorRepresentante,
  converterLinhaDinamica,
  labelAno,
  round2,
  volumeDoAno,
} from '@/services/sop2027_dinamico'
import type {
  SopConfigDinamica,
  SopGridRowDinamico,
  SopRepresentanteLinha,
  SopSelecaoPlanejamento,
} from '@/types/sop2027_dinamico'
import type { SopGridRow, SopStatusAprovacao } from '@/types/sop2027'
import { cn } from '@/lib/utils'
import { EmptyState } from '@/components/gestao-clientes/shared/GestaoClientesUiKit'

interface SopRepresentantePanelProps {
  selecao: SopSelecaoPlanejamento
  config: SopConfigDinamica
  /** Linhas do grid já filtradas por RBAC + seleção do cabeçalho. */
  rows: SopGridRow[]
  loading: boolean
  isAdmin: boolean
}

/* ------------------------------------------------------------------ */
/* Filtros locais (dimensões presentes na fonte SAP/CRM)               */
/* ------------------------------------------------------------------ */

interface FiltrosRep {
  busca: string
  representante: string
  vendedor: string
  regiao: string
  classificacao: string
  status: string
}

const FILTROS_INICIAIS: FiltrosRep = {
  busca: '',
  representante: 'todos',
  vendedor: 'todos',
  regiao: 'todos',
  classificacao: 'todas',
  status: 'todos',
}

/* ------------------------------------------------------------------ */
/* Helpers de formatação                                               */
/* ------------------------------------------------------------------ */

const fmtTon = (v: number | null) =>
  v === null ? '—' : new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(v)

const fmtPct = (v: number | null) =>
  v === null ? '—' : new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(v)

const fmtBRL = (v: number | null) =>
  v === null
    ? '—'
    : new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL',
        maximumFractionDigits: 0,
      }).format(v)

type Tone = 'verde' | 'vermelho' | 'neutro'

/** Destaque visual: verde = cresce/atinge, vermelho = recua, neutro = estável/sem dado. */
function toneDoCliente(c: SopGridRowDinamico): Tone {
  if (c.rotuloCrescimento === 'Novo negócio' || c.rotuloCrescimento === 'Reativação') return 'verde'
  if (c.crescimentoPrevistoPercent === null) return 'neutro'
  if (c.crescimentoPrevistoPercent > 0) return 'verde'
  if (c.crescimentoPrevistoPercent < 0) return 'vermelho'
  return 'neutro'
}

function toneDaLinha(l: SopRepresentanteLinha): Tone {
  if (l.destaque === 'positivo' || l.destaque === 'oportunidade') return 'verde'
  if (l.destaque === 'negativo' || l.destaque === 'alerta') return 'vermelho'
  return 'neutro'
}

const toneRowClass: Record<Tone, string> = {
  verde: 'bg-emerald-50/60',
  vermelho: 'bg-red-50/60',
  neutro: '',
}

const toneTextClass: Record<Tone, string> = {
  verde: 'text-emerald-700',
  vermelho: 'text-red-700',
  neutro: 'text-slate-700',
}

const STATUS_LABEL: Record<SopStatusAprovacao, string> = {
  pendente: 'Pendente',
  em_aprovacao: 'Em aprovação',
  aprovada: 'Aprovada',
}

const STATUS_VARIANT: Record<SopStatusAprovacao, 'default' | 'secondary' | 'outline'> = {
  pendente: 'outline',
  em_aprovacao: 'secondary',
  aprovada: 'default',
}

/* ------------------------------------------------------------------ */
/* Componente                                                          */
/* ------------------------------------------------------------------ */

export function SopRepresentantePanel({
  selecao,
  config,
  rows,
  loading,
}: SopRepresentantePanelProps) {
  const [filtros, setFiltros] = useState<FiltrosRep>(FILTROS_INICIAIS)
  const [expandidos, setExpandidos] = useState<Set<string>>(new Set())
  const [mostrarFiltros, setMostrarFiltros] = useState(true)

  const anos = useMemo(() => anosHistorico(selecao), [selecao])
  const ultimoAno = anos[anos.length - 1] ?? selecao.historicoFim

  /* Conversão ao motor dinâmico — única fonte de verdade. */
  const linhasDin = useMemo(() => {
    const params = new Map(config.anos.map((a) => [a.ano, a]))
    return rows.map((r) => converterLinhaDinamica(r, anos, params, config))
  }, [rows, anos, config])

  /* ---------------- Opções de filtro derivadas das linhas ---------------- */

  const opcoes = useMemo(() => {
    const uniq = (vals: (string | null | undefined)[]) =>
      [...new Set(vals.filter((v): v is string => !!v && v.trim() !== ''))].sort((a, b) =>
        a.localeCompare(b, 'pt-BR'),
      )
    return {
      representantes: uniq(linhasDin.map((l) => l.representanteNome)),
      vendedores: uniq(linhasDin.map((l) => l.vendedorNome)),
      regioes: uniq(linhasDin.map((l) => l.regiao)),
      classificacoes: uniq(linhasDin.map((l) => l.classificacao)),
      status: ['pendente', 'em_aprovacao', 'aprovada'] as SopStatusAprovacao[],
    }
  }, [linhasDin])

  /* ---------------- Filtro local ---------------- */

  const filtroLocal = useMemo(() => {
    const q = filtros.busca.trim().toLowerCase()
    return linhasDin.filter((l) => {
      if (q && !`${l.nomeCliente} ${l.representanteNome} ${l.codigoSap}`.toLowerCase().includes(q))
        return false
      if (filtros.representante !== 'todos' && l.representanteNome !== filtros.representante)
        return false
      if (filtros.vendedor !== 'todos' && l.vendedorNome !== filtros.vendedor) return false
      if (filtros.regiao !== 'todos' && l.regiao !== filtros.regiao) return false
      if (filtros.classificacao !== 'todas' && l.classificacao !== filtros.classificacao)
        return false
      if (filtros.status !== 'todos' && l.statusAprovacao !== filtros.status) return false
      return true
    })
  }, [linhasDin, filtros])

  /* ---------------- Motor: consolidação por representante + KPIs ---------------- */

  const { linhasRep, total } = useMemo(() => {
    const totalGeralHistorico = round2(
      linhasDin.reduce((acc, r) => acc + anos.reduce((s, a) => s + (volumeDoAno(r, a) ?? 0), 0), 0),
    )
    const totalGeralMeta = (() => {
      const metas = linhasDin.map((r) => r.metaVigente).filter((m): m is number => m !== null)
      return metas.length ? round2(metas.reduce((a, b) => a + b, 0)) : null
    })()
    const res = consolidarPorRepresentante(filtroLocal, totalGeralHistorico, totalGeralMeta)
    return { linhasRep: res.linhas, total: res.total }
  }, [filtroLocal, linhasDin, anos])

  const kpis = useMemo(() => calcularKpisRepresentante(linhasRep), [linhasRep])

  /* ---------------- Expansão ---------------- */

  const toggleExp = (repId: string) => {
    setExpandidos((prev) => {
      const next = new Set(prev)
      if (next.has(repId)) next.delete(repId)
      else next.add(repId)
      return next
    })
  }

  const exportarCsv = () => {
    const header = [
      'Representante',
      'Região',
      'Clientes',
      ...anos.map((a) => labelAno(a, ultimoAno)),
      'Volume-base (t)',
      'Meta (t)',
      'Δ (t)',
      'Crescimento (%)',
      'Faturamento previsto (R$)',
      'Status',
    ].join(';')
    const body = linhasRep
      .map((l) =>
        [
          l.representanteNome,
          l.regiao,
          l.clientesCount,
          ...l.volumesPorAno.map((v) => (v.volume === null ? '' : v.volume.toFixed(1))),
          l.mediaHistoricaAnual?.toFixed(1) ?? '',
          l.metaSugerida?.toFixed(1) ?? '',
          l.aumentoPrevistoTons?.toFixed(1) ?? '',
          l.crescimentoPrevistoPercent?.toFixed(1) ?? '',
          l.faturamentoPrevistoBRL?.toFixed(2) ?? '',
          STATUS_LABEL[l.statusAprovacao],
        ].join(';'),
      )
      .join('\n')
    const blob = new Blob([`\uFEFF${header}\n${body}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `sop-meta-representante-${selecao.anoPlanejamento}-v${selecao.versao}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const setF = (patch: Partial<FiltrosRep>) => setFiltros((f) => ({ ...f, ...patch }))

  const filtroAtivo =
    filtros.busca !== '' ||
    filtros.representante !== 'todos' ||
    filtros.vendedor !== 'todos' ||
    filtros.regiao !== 'todos' ||
    filtros.classificacao !== 'todas' ||
    filtros.status !== 'todos'

  /* ---------------- Render ---------------- */

  return (
    <div className="space-y-4">
      {/* ---------------- Bloco A — KPIs de carteira ---------------- */}
      <section aria-label="KPIs de carteira">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <KpiMini titulo="Representantes" valor={String(kpis.totalRepresentantes)} icone={Users} />
          <KpiMini
            titulo="Clientes ativos"
            valor={String(kpis.totalClientesAtivos)}
            icone={Target}
          />
          <KpiMini
            titulo={`Média anual histórica (t)`}
            valor={fmtTon(kpis.mediaAnualHistorica)}
            icone={BarChart3}
          />
          <KpiMini
            titulo={`Fechamento ${ultimoAno} (t)`}
            valor={fmtTon(kpis.volumeUltimoExercicio)}
            icone={Clock}
          />
        </div>
      </section>

      {/* ---------------- Bloco B — KPIs de meta ---------------- */}
      <section aria-label="KPIs de meta">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <KpiMini
            titulo={`Meta total ${selecao.anoPlanejamento} (t)`}
            valor={fmtTon(kpis.metaTotalExercicio)}
            icone={Target}
          />
          <KpiMini
            titulo="Incremento previsto (t)"
            valor={fmtTon(kpis.incrementoPrevistoTons)}
            icone={TrendingUp}
            tone={
              kpis.incrementoPrevistoTons === null
                ? 'neutro'
                : kpis.incrementoPrevistoTons >= 0
                  ? 'verde'
                  : 'vermelho'
            }
          />
          <KpiMini
            titulo="Crescimento previsto (%)"
            valor={fmtPct(kpis.crescimentoPrevistoPercent)}
            icone={Percent}
            tone={
              kpis.crescimentoPrevistoPercent === null
                ? 'neutro'
                : kpis.crescimentoPrevistoPercent >= 0
                  ? 'verde'
                  : 'vermelho'
            }
          />
          <KpiMini
            titulo="Faturamento previsto"
            valor={fmtBRL(kpis.faturamentoPrevistoBRL)}
            icone={Wallet}
          />
        </div>
      </section>

      {/* ---------------- Blocos C + D — KPIs financeiros e aprovação ---------------- */}
      <section aria-label="KPIs financeiros e aprovação">
        <div className="grid grid-cols-2 md:grid-cols-2 gap-3">
          <KpiMini
            titulo="Aumento de faturamento"
            valor={fmtBRL(kpis.aumentoFaturamentoBRL)}
            icone={TrendingUp}
            tone={
              kpis.aumentoFaturamentoBRL === null
                ? 'neutro'
                : kpis.aumentoFaturamentoBRL >= 0
                  ? 'verde'
                  : 'vermelho'
            }
          />
          <KpiMini
            titulo="Representantes pendentes"
            valor={String(kpis.representantesPendentes)}
            icone={TrendingDown}
            tone={kpis.representantesPendentes > 0 ? 'vermelho' : 'verde'}
          />
        </div>
      </section>

      {/* ---------------- Barra de filtros ---------------- */}
      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setMostrarFiltros((v) => !v)}
              className="flex items-center gap-2 text-sm font-bold text-[#003A70] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#003A70]"
              aria-expanded={mostrarFiltros}
            >
              <Filter className="w-4 h-4" /> Filtros
              {filtroAtivo && (
                <Badge variant="secondary" className="text-[10px]">
                  ativos
                </Badge>
              )}
            </button>
            <Button size="sm" variant="outline" onClick={exportarCsv}>
              <Download className="w-4 h-4 mr-1" /> Exportar CSV
            </Button>
          </div>
        </CardHeader>
        {mostrarFiltros && (
          <CardContent className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
            <div className="space-y-1.5">
              <Label htmlFor="fr-busca" className="text-xs font-semibold text-slate-600">
                Buscar cliente
              </Label>
              <Input
                id="fr-busca"
                value={filtros.busca}
                onChange={(e) => setF({ busca: e.target.value })}
                placeholder="Nome ou código SAP"
              />
            </div>
            <SelectFiltro
              id="fr-representante"
              label="Representante"
              value={filtros.representante}
              options={opcoes.representantes}
              onChange={(v) => setF({ representante: v })}
            />
            <SelectFiltro
              id="fr-vendedor"
              label="Vendedor"
              value={filtros.vendedor}
              options={opcoes.vendedores}
              onChange={(v) => setF({ vendedor: v })}
            />
            <SelectFiltro
              id="fr-regiao"
              label="Região"
              value={filtros.regiao}
              options={opcoes.regioes}
              onChange={(v) => setF({ regiao: v })}
            />
            <SelectFiltro
              id="fr-classificacao"
              label="Classificação"
              value={filtros.classificacao}
              options={opcoes.classificacoes}
              labelTodos="Todas"
              onChange={(v) => setF({ classificacao: v })}
            />
            <div className="space-y-1.5">
              <Label htmlFor="fr-status" className="text-xs font-semibold text-slate-600">
                Status da meta
              </Label>
              <select
                id="fr-status"
                value={filtros.status}
                onChange={(e) => setF({ status: e.target.value })}
                className="w-full h-9 rounded-md border border-input bg-transparent px-3 text-sm"
              >
                <option value="todos">Todos</option>
                {opcoes.status.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
          </CardContent>
        )}
      </Card>

      {/* ---------------- Grid expansível ---------------- */}
      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm font-bold text-[#003A70]">
            <Users className="w-4 h-4" /> Consolidação por representante
          </CardTitle>
          <CardDescription className="text-xs">
            Exercício {selecao.anoPlanejamento} · versão {selecao.versao} · histórico{' '}
            {selecao.historicoInicio}–{selecao.historicoFim}. Clique em um representante para abrir
            a carteira de clientes.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-2">
              {[1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : linhasRep.length === 0 ? (
            <EmptyState
              title="Nenhum representante encontrado"
              description="Ajuste os filtros ou a seleção do cabeçalho para ver a consolidação."
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-8">
                      <span className="sr-only">Expandir</span>
                    </TableHead>
                    <TableHead>Representante</TableHead>
                    <TableHead>Região</TableHead>
                    <TableHead className="text-right">Clientes</TableHead>
                    {anos.map((a) => (
                      <TableHead key={a} className="text-right">
                        {labelAno(a, ultimoAno)}
                      </TableHead>
                    ))}
                    <TableHead className="text-right">Volume-base (t)</TableHead>
                    <TableHead className="text-right">Meta (t)</TableHead>
                    <TableHead className="text-right">Δ (t)</TableHead>
                    <TableHead className="text-right">Crescimento</TableHead>
                    <TableHead className="text-right">Fat. previsto</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {linhasRep.map((l) => (
                    <RepresentanteRow
                      key={l.representanteId}
                      linha={l}
                      anos={anos}
                      ultimoAno={ultimoAno}
                      aberto={expandidos.has(l.representanteId)}
                      onToggle={() => toggleExp(l.representanteId)}
                    />
                  ))}
                  {/* Linha de total geral */}
                  {total && (
                    <TableRow className="bg-slate-100 font-semibold border-t-2 border-[#003A70]">
                      <TableCell />
                      <TableCell>Total geral ({linhasRep.length} reps.)</TableCell>
                      <TableCell />
                      <TableCell className="text-right">
                        {linhasRep.reduce((s, l) => s + l.clientesCount, 0)}
                      </TableCell>
                      {total.volumesPorAno.map((v) => (
                        <TableCell key={v.ano} className="text-right">
                          {fmtTon(v.volume)}
                        </TableCell>
                      ))}
                      <TableCell className="text-right">
                        {fmtTon(total.mediaHistoricaAnual)}
                      </TableCell>
                      <TableCell className="text-right">{fmtTon(total.metaSugerida)}</TableCell>
                      <TableCell className="text-right">
                        {fmtTon(total.aumentoPrevistoTons)}
                      </TableCell>
                      <TableCell
                        className={cn(
                          'text-right',
                          total.crescimentoPrevistoPercent === null
                            ? ''
                            : total.crescimentoPrevistoPercent >= 0
                              ? 'text-emerald-700'
                              : 'text-red-700',
                        )}
                      >
                        {fmtPct(total.crescimentoPrevistoPercent)}
                      </TableCell>
                      <TableCell className="text-right">
                        {fmtBRL(total.faturamentoPrevistoBRL)}
                      </TableCell>
                      <TableCell />
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Sub-componentes                                                     */
/* ------------------------------------------------------------------ */

function KpiMini({
  titulo,
  valor,
  icone: Icone,
  tone = 'neutro',
}: {
  titulo: string
  valor: string
  icone: React.ComponentType<{ className?: string }>
  tone?: Tone
}) {
  return (
    <div
      className={cn(
        'rounded-2xl border p-3 space-y-1 shadow-sm',
        tone === 'verde' && 'border-emerald-200 bg-emerald-50/70',
        tone === 'vermelho' && 'border-red-200 bg-red-50/70',
        tone === 'neutro' && 'border-slate-200 bg-white',
      )}
    >
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
        <Icone className="w-3.5 h-3.5" aria-hidden="true" /> {titulo}
      </div>
      <div className={cn('text-lg font-bold', toneTextClass[tone])}>{valor}</div>
    </div>
  )
}

function SelectFiltro({
  id,
  label,
  value,
  options,
  onChange,
  labelTodos = 'Todos',
}: {
  id: string
  label: string
  value: string
  options: string[]
  onChange: (v: string) => void
  labelTodos?: string
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs font-semibold text-slate-600">
        {label}
      </Label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full h-9 rounded-md border border-input bg-transparent px-3 text-sm"
      >
        <option value={value === 'todas' ? 'todas' : 'todos'}>{labelTodos}</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </div>
  )
}

function RepresentanteRow({
  linha,
  anos,
  ultimoAno,
  aberto,
  onToggle,
}: {
  linha: SopRepresentanteLinha
  anos: number[]
  ultimoAno: number
  aberto: boolean
  onToggle: () => void
}) {
  const tone = toneDaLinha(linha)
  return (
    <>
      <TableRow className={cn(toneRowClass[tone])}>
        <TableCell>
          <button
            type="button"
            aria-label={
              aberto ? `Recolher ${linha.representanteNome}` : `Expandir ${linha.representanteNome}`
            }
            aria-expanded={aberto}
            onClick={onToggle}
            className="p-1 rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#003A70]"
          >
            {aberto ? (
              <ChevronDown className="w-4 h-4 text-[#003A70]" aria-hidden="true" />
            ) : (
              <ChevronRight className="w-4 h-4 text-slate-400" aria-hidden="true" />
            )}
          </button>
        </TableCell>
        <TableCell className="font-semibold text-slate-800">
          <button
            type="button"
            onClick={onToggle}
            className="text-left hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#003A70]"
          >
            {linha.representanteNome}
          </button>
        </TableCell>
        <TableCell className="text-slate-600 text-xs">{linha.regiao || '—'}</TableCell>
        <TableCell className="text-right text-slate-600">{linha.clientesCount}</TableCell>
        {linha.volumesPorAno.map((v) => (
          <TableCell key={v.ano} className="text-right text-slate-600">
            {fmtTon(v.volume)}
          </TableCell>
        ))}
        <TableCell className="text-right text-slate-800">
          {fmtTon(linha.mediaHistoricaAnual)}
        </TableCell>
        <TableCell className="text-right font-semibold text-slate-800">
          {fmtTon(linha.metaSugerida)}
        </TableCell>
        <TableCell
          className={cn(
            'text-right',
            linha.aumentoPrevistoTons === null
              ? ''
              : linha.aumentoPrevistoTons >= 0
                ? 'text-emerald-700'
                : 'text-red-700',
          )}
        >
          {fmtTon(linha.aumentoPrevistoTons)}
        </TableCell>
        <TableCell className={cn('text-right font-semibold', toneTextClass[tone])}>
          {linha.rotuloCrescimento ?? `${fmtPct(linha.crescimentoPrevistoPercent)}%`}
        </TableCell>
        <TableCell className="text-right text-slate-600">
          {fmtBRL(linha.faturamentoPrevistoBRL)}
        </TableCell>
        <TableCell>
          <Badge variant={STATUS_VARIANT[linha.statusAprovacao]}>
            {STATUS_LABEL[linha.statusAprovacao]}
          </Badge>
        </TableCell>
      </TableRow>
      {aberto &&
        linha.clientes.map((c) => {
          const cd = c as SopGridRowDinamico
          const toneC = toneDoCliente(cd)
          return (
            <TableRow
              key={`${linha.representanteId}::${c.clienteId}`}
              className={toneRowClass[toneC]}
            >
              <TableCell />
              <TableCell className="pl-6 text-slate-700">
                <span className="inline-block w-4 text-slate-300" aria-hidden="true">
                  └
                </span>{' '}
                {c.nomeCliente} <span className="text-[10px] text-slate-400">{c.codigoSap}</span>
              </TableCell>
              <TableCell className="text-slate-400 text-xs">{c.regiao || '—'}</TableCell>
              <TableCell />
              {anos.map((a) => (
                <TableCell key={a} className="text-right text-xs text-slate-500">
                  {fmtTon(volumeDoAno(c, a))}
                </TableCell>
              ))}
              <TableCell className="text-right text-xs text-slate-500" title={cd.memoriaBase}>
                {fmtTon(cd.mediaHistoricaAnual)}
              </TableCell>
              <TableCell className="text-right font-semibold text-slate-700" title={cd.memoriaMeta}>
                {fmtTon(cd.metaVigente)}
              </TableCell>
              <TableCell
                className={cn(
                  'text-right text-xs',
                  cd.incrementoTons === null || cd.incrementoTons === 0
                    ? 'text-slate-500'
                    : cd.incrementoTons > 0
                      ? 'text-emerald-700'
                      : 'text-red-700',
                )}
              >
                {cd.incrementoTons === null ? '—' : fmtTon(cd.incrementoTons)}
              </TableCell>
              <TableCell className={cn('text-right text-xs font-semibold', toneTextClass[toneC])}>
                {cd.rotuloCrescimento ?? `${fmtPct(cd.crescimentoPrevistoPercent)}%`}
              </TableCell>
              <TableCell className="text-right text-xs text-slate-500">
                {fmtBRL(cd.faturamentoPrevistoBRL)}
              </TableCell>
              <TableCell>
                <Badge variant={STATUS_VARIANT[c.statusAprovacao]}>
                  {STATUS_LABEL[c.statusAprovacao]}
                </Badge>
              </TableCell>
            </TableRow>
          )
        })}
    </>
  )
}
