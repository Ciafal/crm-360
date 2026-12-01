/**
 * Aba Meta Representante — grid analítico dinâmico por representante.
 *
 * Consome o motor sop2027_dinamico (linhas, total, KPIs) e o UiKit CIAFAL.
 * Meta do representante é SEMPRE a soma das metas dos clientes da carteira.
 */

import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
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
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  KpiCard,
  StatusBadge,
  SectionHeader,
  EmptyState,
  type SemanticVariant,
} from '@/components/gestao-clientes/shared/GestaoClientesUiKit'
import {
  anosHistorico,
  labelAno,
  volumeFechamento,
} from '@/services/sop2027_dinamico'
import {
  EMPTY_SOP_REPRESENTANTE_FILTROS,
  type SopDestaque,
  type SopGridRowDinamico,
  type SopRepresentanteFiltros,
  type SopRepresentanteKpis,
  type SopRepresentanteLinha,
  type SopRepresentanteTotal,
} from '@/types/sop2027_dinamico'
import type { SopGridRow } from '@/types/sop2027'
import {
  BarChart3,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Download,
  Filter,
  Search,
  Users,
} from 'lucide-react'
import { cn } from '@/lib/utils'

// ------------------------------------------------------------------
// Formatação (padrão do módulo)
// ------------------------------------------------------------------
export const fmtT = (n: number | null | undefined): string =>
  n === null || n === undefined
    ? '—'
    : `${n.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} t`
export const fmtPct = (n: number | null | undefined): string =>
  n === null || n === undefined
    ? '—'
    : `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
export const fmtBRL = (n: number | null | undefined): string =>
  n === null || n === undefined
    ? '—'
    : n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

const DESTAQUE_VARIANT: Record<SopDestaque, SemanticVariant> = {
  positivo: 'positive',
  negativo: 'critical',
  oportunidade: 'warning',
  alerta: 'warning',
  neutro: 'default',
}

const DESTAQUE_LINHA: Record<SopDestaque, string> = {
  positivo: 'bg-emerald-50/40',
  negativo: 'bg-red-50/40',
  oportunidade: 'bg-amber-50/40',
  alerta: 'bg-amber-50/40',
  neutro: '',
}

const STATUS_LABEL: Record<string, string> = {
  pendente: 'Pendente',
  em_aprovacao: 'Em aprovação',
  aprovada: 'Aprovada',
}
const STATUS_VARIANT: Record<string, SemanticVariant> = {
  pendente: 'neutral',
  em_aprovacao: 'warning',
  aprovada: 'positive',
}

// ------------------------------------------------------------------
// KPIs (10 cards)
// ------------------------------------------------------------------
function KpisCards({ kpis }: { kpis: SopRepresentanteKpis }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
      <KpiCard
        title="Total representantes"
        kpi={kpis.totalRepresentantes}
        description="Carteiras na seleção"
        icon={Users}
      />
      <KpiCard
        title="Clientes ativos"
        kpi={kpis.totalClientesAtivos}
        description="Com movimento no último exercício"
        icon={ClipboardList}
      />
      <KpiCard
        title="Média anual histórica"
        kpi={fmtT(kpis.mediaAnualHistorica)}
        description="Σ volume-base dos representantes"
      />
      <KpiCard
        title="Último exercício"
        kpi={fmtT(kpis.volumeUltimoExercicio)}
        description="Realizado + projetado (fechamento)"
      />
      <KpiCard
        title="Meta total"
        kpi={fmtT(kpis.metaTotalExercicio)}
        description="Soma das metas vigentes dos clientes"
        variant="positive"
      />
      <KpiCard
        title="Incremento previsto (t)"
        kpi={fmtT(kpis.incrementoPrevistoTons)}
        description="Meta total − último exercício"
      />
      <KpiCard
        title="Crescimento previsto"
        kpi={fmtPct(kpis.crescimentoPrevistoPercent)}
        description="Sobre o fechamento do último exercício"
        variant={
          kpis.crescimentoPrevistoPercent === null
            ? 'default'
            : kpis.crescimentoPrevistoPercent >= 0
              ? 'positive'
              : 'critical'
        }
      />
      <KpiCard
        title="Faturamento previsto"
        kpi={fmtBRL(kpis.faturamentoPrevistoBRL)}
        description="Estimativa via preço médio configurado"
      />
      <KpiCard
        title="Aumento de faturamento"
        kpi={fmtBRL(kpis.aumentoFaturamentoBRL)}
        description="Previsto − histórico do período"
      />
      <KpiCard
        title="Reps com meta pendente"
        kpi={kpis.representantesPendentes}
        description="Aprovação não concluída"
        variant={kpis.representantesPendentes > 0 ? 'warning' : 'positive'}
      />
    </div>
  )
}

// ------------------------------------------------------------------
// Barra de filtros (dimensões distintas: representante ≠ vendedor interno)
// ------------------------------------------------------------------
function RepresentanteFilterBar({
  filtros,
  onChange,
  opcoes,
  onExport,
}: {
  filtros: SopRepresentanteFiltros
  onChange: (f: SopRepresentanteFiltros) => void
  opcoes: {
    representantes: string[]
    vendedores: string[]
    supervisores: string[]
    regioes: string[]
    estados: string[]
    grupos: string[]
    clientes: string[]
    linhas: string[]
  }
  onExport: (fmt: 'csv' | 'excel') => void
}) {
  const set = (patch: Partial<SopRepresentanteFiltros>) => onChange({ ...filtros, ...patch })
  const sel = (
    value: string,
    onValueChange: (v: string) => void,
    placeholder: string,
    items: string[],
    allLabel: string,
    aria: string,
    w = 'w-40',
  ) => (
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger className={cn('h-8 text-xs rounded-xl bg-white', w)} aria-label={aria}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="ALL">{allLabel}</SelectItem>
        {items.map((i) => (
          <SelectItem key={i} value={i}>
            {i}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )

  return (
    <div className="p-3 rounded-2xl bg-white border border-slate-200 space-y-2 shadow-2xs">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-56">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <Input
            value={filtros.busca}
            onChange={(e) => set({ busca: e.target.value })}
            placeholder="Buscar representante, cliente, grupo…"
            className="pl-8 h-8 text-xs rounded-xl bg-white"
            aria-label="Buscar representante, cliente ou grupo econômico"
          />
        </div>
        {sel(filtros.representanteId, (v) => set({ representanteId: v }), 'Representante', opcoes.representantes, 'Todos os representantes', 'Filtrar por representante')}
        {sel(filtros.vendedorId, (v) => set({ vendedorId: v }), 'Vendedor interno', opcoes.vendedores, 'Todos os vendedores', 'Filtrar por vendedor interno')}
        {sel(filtros.supervisor, (v) => set({ supervisor: v }), 'Supervisor', opcoes.supervisores, 'Todos os supervisores', 'Filtrar por supervisor')}
        {sel(filtros.regiao, (v) => set({ regiao: v }), 'Região', opcoes.regioes, 'Todas as regiões', 'Filtrar por região', 'w-36')}
        {sel(filtros.estado, (v) => set({ estado: v }), 'Estado', opcoes.estados, 'Todos os estados', 'Filtrar por estado', 'w-32')}
        {sel(filtros.grupoEconomico, (v) => set({ grupoEconomico: v }), 'Grupo econômico', opcoes.grupos, 'Todos os grupos', 'Filtrar por grupo econômico', 'w-44')}
        {sel(filtros.clienteId, (v) => set({ clienteId: v }), 'Cliente', opcoes.clientes, 'Todos os clientes', 'Filtrar por cliente', 'w-52')}
        {sel(filtros.familia, (v) => set({ familia: v }), 'Família', opcoes.familia, 'Todas as famílias', 'Filtrar por família de produto', 'w-36')}
        {sel(filtros.linhaProducao, (v) => set({ linhaProducao: v }), 'Linha', opcoes.linhas, 'Todas as linhas', 'Filtrar por linha de produção', 'w-36')}
        {sel(filtros.classificacao, (v) => set({ classificacao: v }), 'Classificação', opcoes.classificacoes ?? [], 'Todas as classificações', 'Filtrar por classificação', 'w-44')}
        {sel(filtros.statusAprovacao, (v) => set({ statusAprovacao: v }), 'Status', [], 'Todos os status', 'Filtrar por status de aprovação', 'w-36')}
        <div className="flex items-center gap-2 ml-auto">
          <Badge
            variant="outline"
            className="bg-slate-50 text-slate-600 border-slate-200 text-[10px] font-mono"
          >
            <Filter className="w-3 h-3 mr-1" />
            {opcoes.total} representantes
          </Badge>
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs gap-1.5 rounded-xl"
            onClick={() => onExport('csv')}
          >
            <Download className="w-3.5 h-3.5 text-primary" /> CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs gap-1.5 rounded-xl"
            onClick={() => onExport('excel')}
          >
            <Download className="w-3.5 h-3.5 text-primary" /> Excel
          </Button>
        </div>
      </div>
      {/* Cenário — seletor dedicado (não derivado da base) */}
      <div className="flex flex-wrap items-center gap-2">
        {sel(filtros.cenario, (v) => set({ cenario: v }), 'Cenário', ['conservadora', 'realista', 'otimista'], 'Todos os cenários', 'Filtrar por cenário de meta', 'w-40')}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------
// Expansão da linha — clientes da carteira
// ------------------------------------------------------------------
function ContribuicaoBadge({ percent }: { percent: number | null }) {
  if (percent === null) return <span className="text-[10px] text-slate-400">—</span>
  return (
    <Badge
      variant="outline"
      className={cn(
        'text-[10px]',
        percent > 0
          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
          : percent < 0
            ? 'bg-red-50 text-red-700 border-red-200'
            : 'bg-slate-50 text-slate-600 border-slate-200',
      )}
    >
      {fmtPct(percent)} do incremento
    </Badge>
  )
}

function ClienteExpansion({ clientes }: { clientes: SopGridRow[] }) {
  if (clientes.length === 0)
    return (
      <TableRow>
        <TableCell colSpan={99} className="bg-slate-50/70 text-xs text-slate-500 p-4">
          Nenhum cliente na carteira desta seleção.
        </TableCell>
      </TableRow>
    )
  return (
    <TableRow>
      <TableCell colSpan={99} className="bg-slate-50/70 p-3">
        <div className="rounded-xl border border-slate-200 bg-white overflow-auto max-h-80">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-100/60">
                <TableHead className="text-[10px]">Código SAP</TableHead>
                <TableHead className="text-[10px]">Cliente</TableHead>
                <TableHead className="text-[10px]">Grupo</TableHead>
                <TableHead className="text-[10px]">Município/UF</TableHead>
                <TableHead className="text-[10px]">Classificação</TableHead>
                <TableHead className="text-[10px] text-right">Histórico (t)</TableHead>
                <TableHead className="text-[10px] text-right">Média (t)</TableHead>
                <TableHead className="text-[10px] text-right">Potencial (t)</TableHead>
                <TableHead className="text-[10px] text-right">Meta</TableHead>
                <TableHead className="text-[10px] text-right">Δ (t)</TableHead>
                <TableHead className="text-[10px] text-right">Cresc. %</TableHead>
                <TableHead className="text-[10px] text-right">Fatur. hist.</TableHead>
                <TableHead className="text-[10px] text-right">Fatur. prev.</TableHead>
                <TableHead className="text-[10px] text-right">Contribuição</TableHead>
                <TableHead className="text-[10px]">Justificativa</TableHead>
                <TableHead className="text-[10px]">Confiança</TableHead>
                <TableHead className="text-[10px]">Status</TableHead>
              </TableHead>
            </TableHeader>
            <TableBody>
              {clientes.map((c) => {
                const cres = c.crescimento2027x2026Percent
                return (
                  <TableRow key={c.clienteId}>
                    <TableCell className="text-[11px] font-mono">{c.codigoSap}</TableCell>
                    <TableCell className="text-[11px] font-medium">{c.nomeCliente}</TableCell>
                    <TableCell className="text-[11px]">{c.grupoEconomico}</TableCell>
                    <TableCell className="text-[11px]">
                      {c.analise ? '—' : '—'}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[10px]">
                        {c.classificacao}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-[11px] text-right font-mono">
                      {fmtT(c.total2026)}
                    </TableCell>
                    <TableCell className="text-[11px] text-right font-mono">
                      {fmtT(c.metaConservadora === 0 ? null : c.metaConservadora)}
                    </TableCell>
                    <TableCell className="text-[11px] text-right font-mono">
                      {fmtT(c.potencialTotalTons)}
                    </TableCell>
                    <TableCell className="text-[11px] text-right font-mono">
                      {fmtT(c.metaAprovada ?? c.metaVendedor ?? c.metaIA)}
                    </TableCell>
                    <TableCell
                      className={cn(
                        'text-[11px] text-right font-mono',
                        (c.incrementoTons ?? 0) > 0 && 'text-emerald-700',
                        (c.incrementoTons ?? 0) < 0 && 'text-red-700',
                      )}
                    >
                      {fmtT(c.incrementoTons)}
                    </TableCell>
                    <TableCell
                      className={cn(
                        'text-[11px] text-right font-mono',
                        cres !== null && cres > 0.5 && 'text-emerald-700',
                        cres !== null && cres < -0.5 && 'text-red-700',
                      )}
                    >
                      {cres !== null ? fmtPct(cres) : c.total2026 === null ? 'Sem histórico' : '—'}
                    </TableCell>
                    <TableCell className="text-[11px] text-right font-mono">
                      {fmtBRL(c.faturamentoAnualBRL ? Object.values(c.faturamentoAnualBRL).reduce<number>((a, b) => a + (b ?? 0), 0) : null)}
                    </TableCell>
                    <TableCell className="text-[11px] text-right font-mono">
                      {fmtBRL(c.faturamentoPrevistoBRL)}
                    </TableCell>
                    <TableCell>
                      <ContribuicaoBadge percent={null} />
                    </TableCell>
                    <TableCell className="text-[10px] text-slate-500 max-w-40 truncate">
                      {c.justificativaGestor ?? '—'}
                    </TableCell>
                    <TableCell className="text-[11px]">
                      {c.nivelConfianca === 'alta'
                        ? 'Alta'
                        : c.nivelConfianca === 'media'
                          ? 'Média'
                          : 'Baixa'}
                    </TableCell>
                    <TableCell>
                      <StatusBadge
                        label={STATUS_LABEL[c.statusAprovacao] ?? c.statusAprovacao}
                        variant={STATUS_VARIANT[c.statusAprovacao] ?? 'default'}
                        className="text-[10px]"
                      />
                    </TableCell>
                  </Table>
                )
              })}
            </TableBody>
          </Table>
        </div>
      </TableCell>
    </TableRow>
  )
}

// ------------------------------------------------------------------
// Análise detalhada (Blocos A–D)
// ------------------------------------------------------------------
function AnaliseDetalhadaDialog({
  linha,
  anos,
  onClose,
}: {
  linha: SopRepresentanteLinha | null
  anos: number[]
  onClose: () => void
}) {
  return (
    <Dialog open={linha !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[85dvh] overflow-auto">
        {linha && (
          <>
            <DialogHeader>
              <DialogTitle className="text-[#003A70]">
                Análise detalhada — {linha.representanteNome}
              </DialogTitle>
              <DialogDescription className="text-xs">
                Blocos A–D · histórico, composição do crescimento, metas por cliente e parecer —
                derivados da seleção e filtros atuais. Valores marcados como “estimativa” derivam
                de potencial/projeção, não de realizado SAP.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              {/* BLOCO A — Histórico */}
              <section className="space-y-2">
                <h3 className="text-xs font-bold text-[#003A70] uppercase tracking-wide">
                  Bloco A — Histórico
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <KpiCard title="Volume no período" kpi={fmtT(linha.volumesPorAno.reduce<number>((a, v) => a + (v.volume ?? 0), 0) || null)} />
                  <KpiCard title="Faturamento no período" kpi={fmtBRL(linha.faturamentoHistoricoBRL)} />
                  <KpiCard
                    title="Preço médio"
                    kpi={
                      linha.faturamentoHistoricoBRL && linha.mediaHistoricaAnual
                        ? `R$ ${Math.round(linha.faturamentoHistoricoBRL / Math.max(1, linha.mediaHistoricaAnual * anos.length)).toLocaleString('pt-BR')}/t`
                        : '—'
                    }
                    description="Estimativa (faturamento ÷ volume)"
                  />
                  <KpiCard title="Média anual" kpi={fmtT(linha.mediaHistoricaAnual)} />
                  <KpiCard
                    title="Tendência"
                    kpi={
                      linha.crescimentoPrevistoPercent === null
                        ? '—'
                        : linha.crescimentoPrevistoPercent > 1
                          ? 'Alta'
                          : linha.crescimentoPrevistoPercent < -1
                            ? 'Queda'
                            : 'Estável'
                    }
                  />
                  <KpiCard title="Clientes ativos" kpi={linha.clientesAtivos} />
                  <KpiCard title="Clientes inativos" kpi={linha.clientesInativos} />
                  <KpiCard
                    title="Representatividade"
                    kpi={fmtPct(linha.representatividadeHistoricaPercent)}
                    description="Sobre o total histórico"
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  Evolução por exercício:{' '}
                  {linha.volumesPorAno
                    .map((v) => `${v.ano}: ${fmtT(v.volume)}`)
                    .join(' · ')}
                </p>
              </section>

              {/* BLOCO B — Composição do crescimento */}
              <section className="space-y-2">
                <h3 className="text-xs font-bold text-[#003A70] uppercase tracking-wide">
                  Bloco B — Composição do crescimento
                </h3>
                <TabelaComposicaoCrescimento linha={linha} />
                <p className="text-[10px] text-slate-400">
                  Sem dupla contagem: cada cliente entra em exatamente uma categoria, pela sua
                  classificação estratégica vigente. O líquido é a meta total − último exercício.
                </p>
              </section>

              {/* BLOCO C — Metas por cliente */}
              <section className="space-y-2">
                <h3 className="text-xs font-bold text-[#003A70] uppercase tracking-wide">
                  Bloco C — Metas por cliente
                </h3>
                <TabelaMetasCliente clientes={linha.clientes} incrementoTotal={linha.aumentoPrevistoTons} />
              </section>

              {/* BLOCO D — Parecer da IA */}
              <section className="space-y-2">
                <h3 className="text-xs font-bold text-[#003A70] uppercase tracking-wide">
                  Bloco D — Parecer da IA
                </h3>
                <ParecerIA linha={linha} />
              </section>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** Bloco B — categorias mutuamente exclusivas pela classificação do cliente. */
function TabelaComposicaoCrescimento({ linha }: { linha: SopRepresentanteLinha }) {
  const cats: { key: string; label: string; match: (c: SopGridRow) => boolean }[] = [
    { key: 'organico', label: 'Crescimento orgânico', match: (c) => c.classificacao === 'Crescimento orgânico' },
    { key: 'expansao', label: 'Expansão (share/mix)', match: (c) => c.classificacao === 'Expansão' },
    { key: 'recuperacao', label: 'Recuperação', match: (c) => c.classificacao === 'Recuperação' },
    { key: 'reativacao', label: 'Reativação', match: (c) => c.classificacao === 'Reativação' },
    { key: 'novos', label: 'Novos clientes', match: (c) => c.classificacao === 'Novos clientes' },
    { key: 'perdas', label: 'Perdas previstas (risco)', match: (c) => c.classificacao === 'Risco' },
  ]
  const linhas = cats.map((cat) => {
    const cs = linha.clientes.filter(cat.match)
    const delta = cs.reduce<number>((a, c) => a + (c.incrementoTons ?? 0), 0)
    return { label: cat.label, clientes: cs.length, delta }
  })
  const somaDelta = linhas.reduce((a, l) => a + l.delta, 0)
  const liquido = linha.aumentoPrevistoTons ?? somaDelta
  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow className="bg-slate-100/60">
            <TableHead className="text-[10px]">Categoria</TableHead>
            <TableHead className="text-[10px] text-right">Clientes</TableHead>
            <TableHead className="text-[10px] text-right">Δ (t)</TableHead>
            <TableHead className="text-[10px] text-right">% do líquido</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {linhas.map((l) => (
            <TableRow key={l.key}>
              <TableCell className="text-[11px]">{l.label}</TableCell>
              <TableCell className="text-[11px] text-right font-mono">{l.clientes}</TableCell>
              <TableCell
                className={cn(
                  'text-[11px] text-right font-mono',
                  l.delta > 0 && 'text-emerald-700',
                  l.delta < 0 && 'text-red-700',
                )}
              >
                {fmtT(l.delta)}
              </TableCell>
              <TableCell className="text-[11px] text-right font-mono">
                {liquido !== 0 ? fmtPct((l.delta / liquido) * 100) : '—'}
              </TableCell>
            </TableRow>
          ))}
          <TableRow className="bg-slate-50 font-semibold">
            <TableCell className="text-[11px]">Líquido (meta − último exercício)</TableCell>
            <TableCell />
            <TableCell className="text-[11px] text-right font-mono">{fmtT(liquido)}</TableCell>
            <TableCell className="text-[11px] text-right font-mono">100%</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  )
}

/** Bloco C — tabela por cliente com contribuição % do incremento. */
function TabelaMetasCliente({
  clientes,
  incrementoTotal,
}: {
  clientes: SopGridRow[]
  incrementoTotal: number | null
}) {
  const incrementoAbs = Math.abs(incrementoTotal ?? 0)
  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-auto max-h-72">
      <Table>
        <TableHeader className="sticky top-0 bg-white">
          <TableRow className="bg-slate-100/60">
            <TableHead className="text-[10px]">Cliente</TableHead>
            <TableHead className="text-[10px] text-right">Volume anterior (t)</TableHead>
            <TableHead className="text-[10px] text-right">Meta (t)</TableHead>
            <TableHead className="text-[10px] text-right">Δ (t)</TableHead>
            <TableHead className="text-[10px] text-right">Δ %</TableHead>
            <TableHead className="text-[10px] text-right">Fatur. anterior</TableHead>
            <TableHead className="text-[10px] text-right">Fatur. previsto</TableHead>
            <TableHead className="text-[10px] text-right">Δ R$</TableHead>
            <TableHead className="text-[10px] text-right">Repr. histórica</TableHead>
            <TableHead className="text-[10px] text-right">Repr. projetada</TableHead>
            <TableHead className="text-[10px] text-right">Contribuição</TableHead>
            <TableHead className="text-[10px]">Justificativa</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {clientes.map((c) => {
            const meta = c.metaAprovada ?? c.metaVendedor ?? c.metaIA
            const anterior = c.total2026
            const delta = meta !== null && anterior !== null ? meta - anterior : null
            const deltaPct =
              delta !== null && anterior !== null && anterior > 0
                ? (delta / anterior) * 100
                : null
            return (
              <TableRow key={c.clienteId}>
                <TableCell className="text-[11px] font-medium">{c.nomeCliente}</TableCell>
                <TableCell className="text-[11px] text-right font-mono">{fmtT(anterior)}</TableCell>
                <TableCell className="text-[11px] text-right font-mono">{fmtT(meta)}</TableCell>
                <TableCell
                  className={cn(
                    'text-[11px] text-right font-mono',
                    delta !== null && delta > 0 && 'text-emerald-700',
                    delta !== null && delta < 0 && 'text-red-700',
                  )}
                >
                  {fmtT(delta)}
                </TableCell>
                <TableCell className="text-[11px] text-right font-mono">
                  {deltaPct !== null ? fmtPct(deltaPct) : anterior === null ? 'Sem histórico' : '—'}
                </TableCell>
                <TableCell className="text-[11px] text-right font-mono">
                  {fmtBRL(c.faturamentoAnualBRL ? Object.values(c.faturamentoAnualBRL).reduce<number>((a, b) => a + (b ?? 0), 0) : null)}
                </TableCell>
                <TableCell className="text-[11px] text-right font-mono">
                  {fmtBRL(c.faturamentoPrevistoBRL)}
                </TableCell>
                <TableCell
                  className={cn(
                    'text-[11px] text-right font-mono',
                    c.incrementoTons !== null && (c.incrementoTons ?? 0) > 0 && 'text-emerald-700',
                    c.incrementoTons !== null && (c.incrementoTons ?? 0) < 0 && 'text-red-700',
                  )}
                >
                  {fmtBRL(null)}
                </TableCell>
                <TableCell className="text-[11px] text-right font-mono">
                  {fmtPct(c.participacaoAtualPercent)}
                </TableCell>
                <TableCell className="text-[11px] text-right font-mono">
                  {fmtPct(c.participacaoPretendidaPercent)}
                </TableCell>
                <TableCell>
                  <ContribuicaoBadge
                    percent={
                      incrementoAbs > 0 && c.incrementoTons !== null
                        ? (c.incrementoTons / incrementoAbs) * 100
                        : null
                    }
                  />
                </TableCell>
                <TableCell className="text-[10px] text-slate-500 max-w-32 truncate">
                  {c.justificativaGestor ?? '—'}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}

/** Bloco D — parecer textual gerado dos dados disponíveis (sem inventar valores). */
function ParecerIA({ linha }: { linha: SopRepresentanteLinha }) {
  const topContrib = [...linha.clientes]
    .sort((a, b) => (b.incrementoTons ?? 0) - (a.incrementoTons ?? 0))
    .slice(0, 3)
    .filter((c) => (c.incrementoTons ?? 0) > 0)
  const topPotencial = [...linha.clientes]
    .sort((a, b) => (b.potencialCapturavelTons ?? 0) - (a.potencialCapturavelTons ?? 0))
    .slice(0, 3)
    .filter((c) => (c.potencialCapturavelTons ?? 0) > 0)
  const riscos = linha.clientes.filter((c) => c.classificacao === 'Risco')
  const semHistorico = linha.clientes.filter((c) => c.total2026 === null || c.total2026 <= 0)
  const concentracao =
    linha.mediaHistoricaAnual && linha.mediaHistoricaAnual > 0
      ? Math.max(...linha.clientes.map((c) => c.total2026 ?? 0)) / linha.mediaHistoricaAnual
      : null

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2 text-[11px] leading-relaxed text-slate-700">
      <p>
        <strong>Principais responsáveis pelo crescimento:</strong>{' '}
        {topContrib.length
          ? topContrib.map((c) => `${c.nomeCliente} (${fmtT(c.incrementoTons)})`).join(', ')
          : 'nenhum cliente com incremento positivo nos filtros atuais.'}
      </p>
      <p>
        <strong>Maiores potenciais capturáveis:</strong>{' '}
        {topPotencial.length
          ? topPotencial.map((c) => `${c.nomeCliente} (${fmtT(c.potencialCapturavelTons)} — estimativa)`).join(', ')
          : 'não há potencial capturável validado na carteira filtrada.'}
      </p>
      <p>
        <strong>Riscos:</strong>{' '}
        {riscos.length
          ? `${riscos.length} cliente(s) classificados como Risco (${fmtT(riscos.reduce<number>((a, c) => a + (c.incrementoTons ?? 0), 0))} no agregado).`
          : 'nenhum cliente em risco identificado nos filtros atuais.'}
      </p>
      <p>
        <strong>Concentração:</strong>{' '}
        {concentracao !== null
          ? `o maior cliente representa ~${fmtPct(concentracao * 100)} do volume histórico da carteira${concentracao > 0.5 ? ' — dependência relevante de um único cliente.' : '.'}`
          : 'sem volume histórico suficiente para medir concentração.'}
      </p>
      <p>
        <strong>Clientes sem histórico:</strong>{' '}
        {semHistorico.length
          ? `${semHistorico.length} cliente(s) sem movimento SAP no último exercício — crescimento % não calculado (novo negócio/reativação).`
          : 'todos os clientes possuem histórico no período.'}
      </p>
      <p>
        <strong>Viabilidade:</strong> meta sugerida de {fmtT(linha.metaSugerida)} contra potencial
        de carteira de {fmtT(linha.potencialCarteira)}{' '}
        {linha.metaSugerida !== null && linha.potencialCarteira
          ? linha.metaSugerida <= linha.potencialCarteira
            ? '— dentro do potencial capturado (viável).'
            : '— acima do potencial capturado; revisar mix/reativação antes de aprovar.'
          : '— avaliação depende de completar o potencial.'}
      </p>
      <p className="text-slate-500">
        <strong>Ações sugeridas:</strong> validar {topPotencial.length} potencial(is) listado(s) com
        o vendedor interno, acompanhar {riscos.length || 0} cliente(s) em risco e formalizar a
        proposta na trilha de aprovação.
      </p>
      <p className="text-[10px] text-slate-400 italic">
        Parecer gerado a partir dos dados carregados (SAP/CRM) nos filtros atuais; valores
        derivados de potencial ou projeção são estimativas e estão marcados.
      </p>
    </div>
  )
}

// ------------------------------------------------------------------
// Grid principal da aba
// ------------------------------------------------------------------
type SortKey =
  | 'representanteNome'
  | 'clientesCount'
  | 'mediaHistoricaAnual'
  | 'ultimoExercicio'
  | 'metaSugerida'
  | 'crescimentoPrevistoPercent'

const COLUNAS_DISPONIVEIS: { id: SortKey | 'regiao' | 'statusAprovacao'; label: string; fixa?: boolean }[] = [
  { id: 'representanteNome', label: 'Representante', fixa: true },
  { id: 'regiao', label: 'Região' },
  { id: 'clientesCount', label: 'Clientes' },
  { id: 'mediaHistoricaAnual', label: 'Média anual' },
  { id: 'ultimoExercicio', label: 'Último exercício' },
  { id: 'metaSugerida', label: 'Meta sugerida' },
  { id: 'crescimentoPrevistoPercent', label: 'Crescimento %' },
  { id: 'statusAprovacao', label: 'Status' },
]

export function SopRepresentantePanel({
  rowsDinamicos,
  selecaoAnoPlanejamento,
  anos,
}: {
  /** Linhas dinâmicas JÁ filtradas pela página (filtros gerais + filtros locais aplicados aqui). */
  rowsDinamicos: SopGridRowDinamico[]
  selecaoAnoPlanejamento: number
  anos: number[]
}) {
  const [filtros, setFiltros] = useState<SopRepresentanteFiltros>(EMPTY_SOP_REPRESENTANTE_FILTROS)
  const [expandido, setExpandido] = useState<string | null>(null)
  const [sortKey, setSortKey] = useState<SortKey>('metaSugerida')
  const [sortAsc, setSortAsc] = useState(false)
  const [colunasVisiveis, setColunasVisiveis] = useState<Set<string>>(
    new Set(COLUNAS_DISPONIVEIS.map((c) => c.id)),
  )
  const [analise, setAnalise] = useState<SopRepresentanteLinha | null>(null)

  // Dimensões derivadas da base filtrada
  const opcoes = useMemo(() => {
    const u = (get: (r: SopGridRowDinamico) => string) =>
      [...new Set(rowsDinamicos.map(get).filter(Boolean))].sort()
    return {
      representantes: u((r) => r.representanteNome),
      vendedores: u((r) => r.vendedorNome),
      regioes: u((r) => r.regiao),
      grupos: u((r) => r.grupoEconomico),
      clientes: u((r) => r.nomeCliente),
    }
  }, [rowsDinamicos])

  const filtroLocal = useMemo(() => {
    let out = rowsDinamicos
    const f = filtros
    const busca = f.busca.trim().toLowerCase()
    if (busca)
      out = out.filter(
        (r) =>
          r.representanteNome.toLowerCase().includes(busca) ||
          r.nomeCliente.toLowerCase().includes(busca) ||
          r.grupoEconomico.toLowerCase().includes(busca),
      )
    if (f.representanteId !== 'ALL') out = out.filter((r) => r.representanteNome === f.representanteId)
    if (f.vendedorId !== 'ALL') out = out.filter((r) => r.vendedorNome === f.vendedorId)
    if (f.regiao !== 'ALL') out = out.filter((r) => r.regiao === f.regiao)
    if (f.grupoEconomico !== 'ALL') out = out.filter((r) => r.grupoEconomico === f.grupoEconomico)
    if (f.clienteId !== 'ALL') out = out.filter((r) => r.nomeCliente === f.clienteId)
    if (f.classificacao !== 'ALL') out = out.filter((r) => r.classificacao === f.classificacao)
    return out
  }, [rowsDinamicos, filtros])

  const exportCsv = (fmt: 'csv' | 'excel') => {
    const head = [
      'Representante',
      'Região',
      'Clientes',
      ...anos.map((a) => labelAno(a, selecaoAnoPlanejamento)),
      'Média anual (t)',
      'Último exercício (t)',
      'Potencial (t)',
      'Meta conservadora (t)',
      'Meta realista (t)',
      'Meta otimista (t)',
      'Meta sugerida (t)',
      'Aumento previsto (t)',
      'Crescimento %',
      'Faturamento histórico (R$)',
      'Faturamento previsto (R$)',
      'Representatividade histórica %',
      'Representatividade projetada %',
      'Status',
    ]
    const rows = linhas.map((l) => [
      l.representanteNome,
      l.regiao,
      l.clientesCount,
      ...l.volumesPorAno.map((v) => v.volume ?? ''),
      l.mediaHistoricaAnual ?? '',
      l.ultimoExercicio ?? '',
      l.potencialCarteira ?? '',
      l.metaConservadora ?? '',
      l.metaRealista ?? '',
      l.metaOtimista ?? '',
      l.metaSugerida ?? '',
      l.aumentoPrevistoTons ?? '',
      l.crescimentoPrevistoPercent ?? '',
      l.faturamentoHistoricoBRL ?? '',
      l.faturamentoPrevistoBRL ?? '',
      l.representatividadeHistoricaPercent ?? '',
      l.representatividadeProjetadaPercent ?? '',
      STATUS_LABEL[l.statusAprovacao] ?? l.statusAprovacao,
    ])
    const totalRow = total
      ? [
          'TOTAL',
          '',
          linhas.reduce((a, l) => a + l.clientesCount, 0),
          ...total.volumesPorAno.map((v) => v.volume ?? ''),
          total.mediaHistoricaAnual ?? '',
          total.ultimoExercicio ?? '',
          total.potencialCarteira ?? '',
          total.metaConservadora ?? '',
          total.metaRealista ?? '',
          total.metaOtimista ?? '',
          total.metaSugerida ?? '',
          total.aumentoPrevistoTons ?? '',
          total.crescimentoPrevistoPercent ?? '',
          total.faturamentoHistoricoBRL ?? '',
          total.faturamentoPrevistoBRL ?? '',
          '',
          '',
          '',
        ]
      : []
    const csv = [head, ...rows, totalRow]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(fmt === 'excel' ? ';' : ','))
      .join('\n')
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `sop-meta-representante-${selecaoAnoPlanejamento}-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc(!sortAsc)
    else {
      setSortKey(key)
      setSortAsc(false)
    }
  }

  return (
    <div className="space-y-4">
      <SectionHeader
        title={`Meta por Representante — exercício ${selecaoAnoPlanejamento}`}
        subtitle="Meta do representante é sempre a soma das metas dos clientes da carteira; percentuais consolidados a partir dos totais."
      />

      <KpisCards kpis={kpis} />

      <RepresentanteFilterBar filtros={filtros} onChange={setFiltros} opcoes={...} onExport={exportCsv} />

      <div className="rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-auto max-h-[70dvh]">
        <Table className="sticky-header">
          <TableHeader className="sticky top-0 z-10 bg-white shadow-[0_1px_0_0_#e2e8f0]">
            <TableRow className="bg-slate-50/80">
              <TableHead className="w-8" />
              {colunasVisiveis.has('representanteNome') && (
                <TableHead className="text-[10px] cursor-pointer" onClick={() => toggleSort('representanteNome')}>
                  Representante {sortKey === 'representanteNome' && (sortAsc ? '▲' : '▼')}
                </TableHead>
              )}
              {colunasVisiveis.has('regiao') && <TableHead className="text-[10px]">Região</TableHead>}
              {colunasVisiveis.has('clientesCount') && (
                <TableHead className="text-[10px] cursor-pointer text-right" onClick={() => toggleSort('clientesCount')}>
                  Clientes {sortKey === 'clientesCount' && (sortAsc ? '▲' : '▼')}
                </TableHead>
              )}
              {anos.map((a) => (
                <TableHead key={a} className="text-[10px] text-right whitespace-nowrap">
                  {labelAno(a, selecaoAnoPlanejamento)}
                </TableHead>
              ))}
              {colunasVisiveis.has('mediaHistoricaAnual') && (
                <TableHead className="text-[10px] text-right cursor-pointer" onClick={() => toggleSort('mediaHistoricaAnual')}>
                  Média anual {sortKey === 'mediaHistoricaAnual' && (sortAsc ? '▲' : '▼')}
                </TableHead>
              )}
              {colunasVisiveis.has('ultimoExercicio') && (
                <TableHead className="text-[10px] text-right cursor-pointer" onClick={() => toggleSort('ultimoExercicio')}>
                  Último exerc. {sortKey === 'ultimoExercicio' && (sortAsc ? '▲' : '▼')}
                </TableHead>
              )}
              <TableHead className="text-[10px] text-right">Potencial (t)</TableHead>
              <TableHead className="text-[10px] text-right">Conserv.</TableHead>
              <TableHead className="text-[10px] text-right">Realista</TableHead>
              <TableHead className="text-[10px] text-right">Otimista</TableHead>
              {colunasVisiveis.has('metaSugerida') && (
                <TableHead className="text-[10px] text-right cursor-pointer" onClick={() => toggleSort('metaSugerida')}>
                  Meta sugerida {sortKey === 'metaSugerida' && (sortAsc ? '▲' : '▼')}
                </TableHead>
              )}
              <TableHead className="text-[10px] text-right">Proposta</TableHead>
              <TableHead className="text-[10px] text-right">Aprovada</TableHead>
              <TableHead className="text-[10px] text-right">Aumento (t)</TableHead>
              {colunasVisiveis.has('crescimentoPrevistoPercent') && (
                <TableHead className="text-[10px] text-right cursor-pointer" onClick={() => toggleSort('crescimentoPrevistoPercent')}>
                  Cresc. % {sortKey === 'crescimentoPrevistoPercent' && (sortAsc ? '▲' : '▼')}
                </TableHead>
              )}
              <TableHead className="text-[10px] text-right">Fatur. hist.</TableHead>
              <TableHead className="text-[10px] text-right">Fatur. prev.</TableHead>
              <TableHead className="text-[10px] text-right">Repr. hist. %</TableHead>
              <TableHead className="text-[10px] text-right">Repr. proj. %</TableHead>
              <TableHead className="text-[10px] text-right">Var. p.p.</TableHead>
              {colunasVisiveis.has('statusAprovacao') && <TableHead className="text-[10px]">Status</TableHead>}
              <TableHead className="text-[10px]">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {linhas.length === 0 && (
              <TableRow>
                <TableCell colSpan={99} className="p-10 text-center text-sm text-slate-500">
                  Nenhum representante com os filtros aplicados.
                </TableCell>
              </TableRow>
            )}
            {linhas.map((l) => (
              <>
                <TableRow key={l.representanteId} className={cn(DESTAQUE_LINHA[l.destaque])}>
                  <TableCell>
                    <button
                      type="button"
                      aria-label={expandido === l.representanteId ? `Recolher ${l.representanteNome}` : `Expandir ${l.representanteNome}`}
                      onClick={() => setExpandido(expandido === l.representanteId ? null : l.representanteId)}
                      className="p-1 rounded-md hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#003A70]"
                    >
                      {expandido === l.representanteId ? (
                        <ChevronDown className="w-4 h-4 text-slate-500" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-slate-500" />
                      )}
                    </button>
                  </TableCell>
                  {colunasVisiveis.has('representanteNome') && (
                    <TableCell className="text-[11px] font-semibold text-slate-900 max-w-52">
                      <span className="block truncate" title={l.representanteNome}>
                        {l.representanteNome}
                      </span>
                    </TableCell>
                  )}
                  {colunasVisiveis.has('regiao') && <TableCell className="text-[11px]">{l.regiao || '—'}</TableCell>}
                  {colunasVisiveis.has('clientesCount') && (
                    <TableCell className="text-[11px] text-right font-mono">
                      {l.clientesCount} <span className="text-slate-400">({l.clientesAtivos} ativos)</span>
                    </TableCell>
                  )}
                  {l.volumesPorAno.map((v) => (
                    <TableCell key={v.ano} className="text-[11px] text-right font-mono whitespace-nowrap">
                      {fmtT(v.volume)}
                    </TableCell>
                  ))}
                  {colunasVisiveis.has('mediaHistoricaAnual') && (
                    <TableCell className="text-[11px] text-right font-mono">{fmtT(l.mediaHistoricaAnual)}</TableCell>
                  )}
                  {colunasVisiveis.has('ultimoExercicio') && (
                    <TableCell className="text-[11px] text-right font-mono">{fmtT(l.ultimoExercicio)}</TableCell>
                  )}
                  <TableCell className="text-[11px] text-right font-mono">{fmtT(l.potencialCarteira)}</TableCell>
                  <TableCell className="text-[11px] text-right font-mono">{fmtT(l.metaConservadora)}</TableCell>
                  <TableCell className="text-[11px] text-right font-mono">{fmtT(l.metaRealista)}</TableCell>
                  <TableCell className="text-[11px] text-right font-mono">{fmtT(l.metaOtimista)}</TableCell>
                  {colunasVisiveis.has('metaSugerida') && (
                    <TableCell className="text-[11px] text-right font-mono font-semibold">{fmtT(l.metaSugerida)}</TableCell>
                  )}
                  <TableCell className="text-[11px] text-right font-mono">{fmtT(l.metaProposta)}</TableCell>
                  <TableCell className="text-[11px] text-right font-mono">{fmtT(l.metaAprovada)}</TableCell>
                  <TableCell
                    className={cn(
                      'text-[11px] text-right font-mono',
                      (l.aumentoPrevistoTons ?? 0) > 0 && 'text-emerald-700',
                      (l.aumentoPrevistoTons ?? 0) < 0 && 'text-red-700',
                    )}
                  >
                    {fmtT(l.aumentoPrevistoTons)}
                  </TableCell>
                  {colunasVisiveis.has('crescimentoPrevistoPercent') && (
                    <TableCell className="text-[11px] text-right font-mono">
                      {l.crescimentoPrevistoPercent !== null
                        ? fmtPct(l.crescimentoPrevistoPercent)
                        : (l.rotuloCrescimento ?? '—')}
                    </TableCell>
                  )}
                  <TableCell className="text-[11px] text-right font-mono">{fmtBRL(l.faturamentoHistoricoBRL)}</TableCell>
                  <TableCell className="text-[11px] text-right font-mono">{fmtBRL(l.faturamentoPrevistoBRL)}</TableCell>
                  <TableCell className="text-[11px] text-right font-mono">{fmtPct(l.representatividadeHistoricaPercent)}</TableCell>
                  <TableCell className="text-[11px] text-right font-mono">{fmtPct(l.representatividadeProjetadaPercent)}</TableCell>
                  <TableCell
                    className={cn(
                      'text-[11px] text-right font-mono',
                      (l.variacaoParticipacaoPP ?? 0) > 0 && 'text-emerald-700',
                      (l.variacaoParticipacaoPP ?? 0) < 0 && 'text-red-700',
                    )}
                  >
                    {l.variacaoParticipacaoPP !== null ? `${fmtPct(l.variacaoParticipacaoPP)} p.p.` : '—'}
                  </TableCell>
                  {colunasVisiveis.has('statusAprovacao') && (
                    <TableCell>
                      <StatusBadge
                        label={STATUS_LABEL[l.statusAprovacao] ?? l.statusAprovacao}
                        variant={STATUS_VARIANT[l.statusAprovacao] ?? 'default'}
                        className="text-[10px]"
                      />
                    </TableCell>
                  )}
                  <TableCell>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px] rounded-lg gap-1"
                      onClick={() => setAnalise(l)}
                    >
                      <BarChart3 className="w-3 h-3" /> Ver análise detalhada
                    </Button>
                  </TableCell>
                </TableRow>
                {expandido === l.representanteId && <ClienteExpansion clientes={l.clientes} />}
              </>
            ))}
          </TableBody>
          {total && (
            <TableFooter>
              <TableRow className="bg-slate-100 font-semibold">
                <TableCell />
                <TableCell className="text-[11px] font-bold">TOTAL GERAL</TableCell>
                <TableCell />
                <TableCell className="text-[11px] text-right font-mono">
                  {linhas.reduce((a, l) => a + l.clientesCount, 0)}
                </TableCell>
                {total.volumesPorAno.map((v) => (
                  <TableCell key={v.ano} className="text-[11px] text-right font-mono">
                    {fmtT(v.volume)}
                  </TableCell>
                ))}
                <TableCell className="text-[11px] text-right font-mono">{fmtT(total.mediaHistoricaAnual)}</TableCell>
                <TableCell className="text-[11px] text-right font-mono">{fmtT(total.ultimoExercicio)}</TableCell>
                <TableCell className="text-[11px] text-right font-mono">{fmtT(total.potencialCarteira)}</TableCell>
                <TableCell className="text-[11px] text-right font-mono">{fmtT(total.metaConservadora)}</TableCell>
                <TableCell className="text-[11px] text-right font-mono">{fmtT(total.metaRealista)}</TableCell>
                <TableCell className="text-[11px] text-right font-mono">{fmtT(total.metaOtimista)}</TableCell>
                <TableCell className="text-[11px] text-right font-mono font-bold">{fmtT(total.metaSugerida)}</TableCell>
                <TableCell className="text-[11px] text-right font-mono">{fmtT(total.metaProposta)}</TableCell>
                <TableCell className="text-[11px] text-right font-mono">{fmtT(total.metaAprovada)}</TableCell>
                <TableCell className="text-[11px] text-right font-mono">{fmtT(total.aumentoPrevistoTons)}</TableCell>
                <TableCell className="text-[11px] text-right font-mono">{fmtPct(total.crescimentoPrevistoPercent)}</TableCell>
                <TableCell className="text-[11px] text-right font-mono">{fmtBRL(total.faturamentoHistoricoBRL)}</TableCell>
                <TableCell className="text-[11px] text-right font-mono">{fmtBRL(total.faturamentoPrevistoBRL)}</TableCell>
                <TableCell colSpan={3} />
                <TableCell colSpan={2} />
              </TableCell>
            </TableFooter>
          )}
        </Table>
      </div>

      <AnaliseDetalhadaDialog linha={analise} anos={anos} onClose={() => setAnalise(null)} />
    </div>
  )
}
