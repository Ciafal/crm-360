// src/components/sop2027/Sop2027Grid.tsx
// Tela principal: Grid de consulta do S&OP | Planejamento Comercial 2027.
// Cabeçalho fixo, filtros, busca, ordenação, linha expansível, memória de cálculo
// e edição controlada (vendedor propõe → gestor aprova).
import React, { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import {
  KpiCard,
  StatusBadge,
  SectionHeader,
  TabNavigation,
  AlertBlock,
  SEMANTIC_STYLES,
  type SemanticVariant,
  type TabOption,
} from '@/components/gestao-clientes/shared/GestaoClientesUiKit'
import { sop2027Service } from '@/services/sop2027_service'
import {
  SOP_CLASSIFICACOES,
  type SopGridRow,
  type Sop2027Filters,
  type SopClassificacao,
  type SopStatusAprovacao,
  type SopTendenciaLabel,
} from '@/types/sop2027'
import {
  Calculator,
  ChevronDown,
  ChevronRight,
  Download,
  Filter,
  Search,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'

// ------------------------------------------------------------------
// Formatação
// ------------------------------------------------------------------
const fmtT = (n: number | null | undefined): string =>
  n === null || n === undefined
    ? '—'
    : `${n.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} t`
const fmtPct = (n: number | null | undefined): string =>
  n === null || n === undefined
    ? '—'
    : `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
const fmtBRL = (n: number | null | undefined): string =>
  n === null || n === undefined
    ? '—'
    : n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

const CLASS_VARIANT: Record<SopClassificacao, SemanticVariant> = {
  Expansão: 'positive',
  'Crescimento orgânico': 'positive',
  Manutenção: 'default',
  Recuperação: 'warning',
  Reativação: 'warning',
  'Novos clientes': 'default',
  Risco: 'critical',
}

const STATUS_VARIANT: Record<SopStatusAprovacao, SemanticVariant> = {
  pendente: 'neutral',
  em_aprovacao: 'warning',
  aprovada: 'positive',
}
const STATUS_LABEL: Record<SopStatusAprovacao, string> = {
  pendente: 'Pendente',
  em_aprovacao: 'Em aprovação',
  aprovada: 'Aprovada',
}
const TENDENCIA_LABEL: Record<SopTendenciaLabel, { label: string; variant: SemanticVariant }> = {
  alta: { label: '▲ Alta', variant: 'positive' },
  estavel: { label: '▬ Estável', variant: 'default' },
  baixa: { label: '▼ Baixa', variant: 'warning' },
  queda: { label: '▼▼ Queda', variant: 'critical' },
  'sem-dados': { label: 'Sem dados', variant: 'neutral' },
}

// ------------------------------------------------------------------
// Filtros (barra superior do grid)
// ------------------------------------------------------------------
interface Sop2027FilterBarProps {
  filters: Sop2027Filters
  onChange: (f: Sop2027Filters) => void
  vendedores: { id: string; nome: string }[]
  regioes: string[]
  onExport: () => void
}

function Sop2027FilterBar({
  filters,
  onChange,
  vendedores,
  regioes,
  onExport,
}: Sop2027FilterBarProps) {
  return (
    <div className="p-3 rounded-2xl bg-white border border-slate-200 flex flex-wrap items-center gap-2 shadow-2xs">
      <div className="relative w-full sm:w-64">
        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
        <Input
          value={filters.busca}
          onChange={(e) => onChange({ ...filters, busca: e.target.value })}
          placeholder="Buscar cliente, código SAP, grupo…"
          className="pl-8 h-8 text-xs rounded-xl bg-white"
          aria-label="Buscar cliente, código SAP ou grupo econômico"
        />
      </div>
      <Select
        value={filters.vendedorId}
        onValueChange={(v) => onChange({ ...filters, vendedorId: v })}
      >
        <SelectTrigger
          className="h-8 w-full sm:w-44 text-xs rounded-xl bg-white"
          aria-label="Filtrar por vendedor"
        >
          <SelectValue placeholder="Vendedor" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="ALL">Todos os vendedores</SelectItem>
          {vendedores.map((v) => (
            <SelectItem key={v.id} value={v.id}>
              {v.nome}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={filters.regiao} onValueChange={(v) => onChange({ ...filters, regiao: v })}>
        <SelectTrigger
          className="h-8 w-full sm:w-40 text-xs rounded-xl bg-white"
          aria-label="Filtrar por região"
        >
          <SelectValue placeholder="Região" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="ALL">Todas as regiões</SelectItem>
          {regioes.map((r) => (
            <SelectItem key={r} value={r}>
              {r}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={filters.classificacao}
        onValueChange={(v) => onChange({ ...filters, classificacao: v })}
      >
        <SelectTrigger
          className="h-8 w-full sm:w-44 text-xs rounded-xl bg-white"
          aria-label="Filtrar por classificação estratégica"
        >
          <SelectValue placeholder="Classificação" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="ALL">Todas as classificações</SelectItem>
          {SOP_CLASSIFICACOES.map((c) => (
            <SelectItem key={c} value={c}>
              {c}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={filters.statusAprovacao}
        onValueChange={(v) => onChange({ ...filters, statusAprovacao: v })}
      >
        <SelectTrigger
          className="h-8 w-full sm:w-40 text-xs rounded-xl bg-white"
          aria-label="Filtrar por status de aprovação"
        >
          <SelectValue placeholder="Status" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="ALL">Todos os status</SelectItem>
          <SelectItem value="pendente">Pendente</SelectItem>
          <SelectItem value="em_aprovacao">Em aprovação</SelectItem>
          <SelectItem value="aprovada">Aprovada</SelectItem>
        </SelectContent>
      </Select>
      <div className="flex items-center gap-2 ml-auto shrink-0">
        <Badge
          variant="outline"
          className="bg-slate-50 text-slate-600 border-slate-200 text-[10px] font-mono"
        >
          <Filter className="w-3 h-3 mr-1" />
          {typeof filters._count === 'number' ? filters._count : 0} clientes
        </Badge>
        <Button
          variant="outline"
          size="sm"
          onClick={onExport}
          className="h-8 text-xs gap-1.5 rounded-xl border-border/60 bg-white"
        >
          <Download className="w-3.5 h-3.5 text-primary" /> Exportar CSV
        </Button>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------
// Memória de cálculo — Dialog de detalhamento
// ------------------------------------------------------------------
interface MemoriaDialogProps {
  row: SopGridRow | null
  onClose: () => void
}

function SopMemoriaDialog({ row, onClose }: MemoriaDialogProps) {
  if (!row) return null
  const analise = row.analise
  return (
    <Dialog open={!!row} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-serif text-[#003A70] flex items-center gap-2">
            <Calculator className="w-5 h-5" /> Memória de cálculo — {row.nomeCliente}
          </DialogTitle>
          <DialogDescription>
            Código SAP {row.codigoSap} · {row.regiao} · Vendedor {row.vendedorNome} ·{' '}
            {row.classificacao}
            {row.classificacaoEditada && ' (ajustada pelo gestor)'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Base histórica e análise */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {([2023, 2024, 2025, 2026] as const).map((ano) => (
              <div key={ano} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-[10px] font-bold text-slate-500 uppercase">
                  {ano === 2026 ? 'Realizado 2026' : `Realizado ${ano}`}
                </div>
                <div className="font-serif text-lg font-bold text-[#003A70]">
                  {fmtT(row.volumesAnuais[`y${ano}` as keyof typeof row.volumesAnuais])}
                </div>
                {ano === 2026 && (
                  <div className="text-[10px] text-slate-500">
                    Projetado: {fmtT(row.projetado2026)} · Total: {fmtT(row.total2026)}
                  </div>
                )}
              </div>
            ))}
          </div>
          <AlertBlock
            variant="info"
            icon={Calculator}
            title="Análise determinística (sem IA externa)"
            message={
              <>
                Tendência: {fmtPct(analise.tendenciaPercentAnual)} a.a. · Regularidade:{' '}
                {fmtPct(analise.regularidadePercent)} · Dependência de família:{' '}
                {fmtPct(analise.dependenciaFamiliaPercent)}
                {analise.familiaPrincipal ? ` (${analise.familiaPrincipal})` : ''}
                {analise.produtosAbandonados.length > 0 &&
                  ` · ${analise.produtosAbandonados.length} produto(s) que o cliente deixou de comprar`}
              </>
            }
          />

          {/* Memória de cálculo */}
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50">
                  <TableHead className="text-[11px] font-bold text-slate-600">Componente</TableHead>
                  <TableHead className="text-[11px] font-bold text-slate-600">Fórmula</TableHead>
                  <TableHead className="text-[11px] font-bold text-slate-600 text-right">
                    Valor
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {row.memoria.map((step, i) => (
                  <TableRow key={i}>
                    <TableCell className="text-xs font-semibold text-slate-800">
                      {step.label}
                      {step.detalhe && (
                        <div className="text-[10px] text-slate-500 font-normal">{step.detalhe}</div>
                      )}
                    </TableCell>
                    <TableCell className="text-[11px] text-slate-500">{step.formula}</TableCell>
                    <TableCell className="text-xs font-mono text-right text-[#003A70] font-bold">
                      {step.valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}{' '}
                      {step.unidade}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Metas e justificativa */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <KpiCard title="Meta conservadora" kpi={fmtT(row.metaConservadora)} variant="default" />
            <KpiCard
              title="Meta realista (sistema)"
              kpi={fmtT(row.metaRealista)}
              variant="positive"
            />
            <KpiCard title="Meta otimista" kpi={fmtT(row.metaOtimista)} variant="default" />
            <KpiCard
              title="Meta proposta vendedor"
              kpi={fmtT(row.metaVendedor)}
              variant="warning"
            />
            <KpiCard title="Meta aprovada" kpi={fmtT(row.metaAprovada)} variant="positive" />
            <KpiCard
              title="Confiança"
              kpi={
                row.nivelConfianca === 'alta'
                  ? 'Alta'
                  : row.nivelConfianca === 'media'
                    ? 'Média'
                    : 'Baixa'
              }
              variant="neutral"
              footerInfo={`Fonte do potencial: ${row.fontePotencial}`}
            />
          </div>

          {row.justificativaGestor && (
            <AlertBlock
              variant="warning"
              title="Justificativa do gestor"
              message={row.justificativaGestor}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

// ------------------------------------------------------------------
// Dialog de edição de meta (vendedor propõe / gestor aprova)
// ------------------------------------------------------------------
interface EditDialogProps {
  row: SopGridRow | null
  role: string
  userId: string
  onClose: () => void
  onSaved: () => void
}

function SopEditMetaDialog({ row, role, userId, onClose, onSaved }: EditDialogProps) {
  const [valor, setValor] = useState('')
  const [justificativa, setJustificativa] = useState('')
  const [saving, setSaving] = useState(false)

  React.useEffect(() => {
    if (row) {
      setValor(row.metaVendedor !== null ? String(row.metaVendedor) : '')
      setJustificativa(row.justificativaGestor ?? '')
    }
  }, [row])

  if (!row) return null

  const isGestor = role !== 'VENDEDOR' && role !== 'vendedor'
  const podeAprovar = isGestor && row.metaVendedor !== null

  const handleSave = async () => {
    const n = parseFloat(valor.replace(',', '.'))
    if (isNaN(n) || n < 0) {
      toast.error('Informe um valor de meta válido (em toneladas).')
      return
    }
    if (!justificativa.trim()) {
      toast.error('A justificativa é obrigatória para registrar a alteração.')
      return
    }
    setSaving(true)
    try {
      await sop2027Service.saveMeta({
        clienteId: row.clienteId,
        campo: isGestor ? 'metaAprovada' : 'metaVendedor',
        valor: n,
        justificativa,
        usuario: userId,
      })
      toast.success('Meta salva e persistida com sucesso.')
      onSaved()
      onClose()
    } catch {
      toast.error('Falha ao salvar a meta. Tente novamente.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={!!row} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-serif text-[#003A70]">
            {isGestor ? 'Aprovar meta' : 'Propor meta'} — {row.nomeCliente}
          </DialogTitle>
          <DialogDescription>
            Meta sugerida pelo sistema (preservada): {fmtT(row.metaIA)} · Realizado 2026:{' '}
            {fmtT(row.total2026)} · Crescimento implícito: {fmtPct(row.crescimento2027x2026Percent)}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="sop-meta-valor" className="text-xs font-bold text-slate-700">
              Meta 2027 (t)
            </Label>
            <Input
              id="sop-meta-valor"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.1"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              placeholder="Ex.: 120"
              className="rounded-xl"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sop-meta-just" className="text-xs font-bold text-slate-700">
              Justificativa (obrigatória)
            </Label>
            <Textarea
              id="sop-meta-just"
              value={justificativa}
              onChange={(e) => setJustificativa(e.target.value)}
              placeholder="Ex.: cliente comunicou expansão da planta; histórico estável no SAP."
              className="rounded-xl min-h-[72px]"
            />
          </div>
          {!isGestor && (
            <AlertBlock
              variant="info"
              message="Sua proposta segue para aprovação do gestor. A meta sugerida pelo sistema permanece preservada."
            />
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} className="rounded-xl">
            Cancelar
          </Button>
          <Button
            onClick={handleSave}
            disabled={saving}
            className="rounded-xl bg-[#003A70] hover:bg-[#002850]"
          >
            {saving
              ? 'Salvando…'
              : isGestor && podeAprovar
                ? 'Salvar e aprovar'
                : 'Salvar proposta'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ------------------------------------------------------------------
// Linha expansível do grid
// ------------------------------------------------------------------
function SopGridRowExpanded({
  row,
  onRecalc,
}: {
  row: SopGridRow
  onRecalc: (r: SopGridRow) => void
}) {
  return (
    <tr>
      <td colSpan={12} className="bg-slate-50/70 p-4 border-b border-slate-200">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
          <KpiCard title="Meta conservadora" kpi={fmtT(row.metaConservadora)} />
          <KpiCard title="Meta realista" kpi={fmtT(row.metaRealista)} variant="positive" />
          <KpiCard title="Meta otimista" kpi={fmtT(row.metaOtimista)} />
          <KpiCard title="Meta sugerida (sistema)" kpi={fmtT(row.metaIA)} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            className="h-7 text-xs rounded-xl bg-[#003A70] hover:bg-[#002850]"
            onClick={() => onRecalc(row)}
          >
            <Calculator className="w-3.5 h-3.5 mr-1" /> Ver memória de cálculo
          </Button>
          {row.justificativaGestor && (
            <span className="text-[11px] text-slate-500 italic truncate max-w-md">
              Justificativa: {row.justificativaGestor}
            </span>
          )}
        </div>
      </td>
    </tr>
  )
}

// ------------------------------------------------------------------
// Grid principal
// ------------------------------------------------------------------
export interface Sop2027GridProps {
  rows: SopGridRow[]
  allRows: SopGridRow[]
  filters: Sop2027Filters
  onFiltersChange: (f: Sop2027Filters) => void
  userRole: string
  userId: string
  isLoading: boolean
  onReload: () => void
  activeTab: string
  onTabChange: (tab: string) => void
  tabs: TabOption[]
}

type SortKey =
  | 'nomeCliente'
  | 'metaRealista'
  | 'total2026'
  | 'potencialTotalTons'
  | 'crescimento2027x2026Percent'

export function Sop2027Grid({
  rows,
  allRows,
  filters,
  onFiltersChange,
  userRole,
  userId,
  isLoading,
  onReload,
  activeTab,
  onTabChange,
  tabs,
}: Sop2027GridProps) {
  const [expanded, setExpanded] = useState<string | null>(null)
  const [sortKey, setSortKey] = useState<SortKey>('total2026')
  const [sortAsc, setSortAsc] = useState(false)
  const [memoriaRow, setMemoriaRow] = useState<SopGridRow | null>(null)
  const [editRow, setEditRow] = useState<SopGridRow | null>(null)

  const vendedores = useMemo(() => {
    const m = new Map<string, string>()
    for (const r of allRows) if (!m.has(r.vendedorId)) m.set(r.vendedorId, r.vendedorNome)
    return [...m.entries()].map(([id, nome]) => ({ id, nome }))
  }, [allRows])

  const regioes = useMemo(() => [...new Set(allRows.map((r) => r.regiao))].sort(), [allRows])

  const sorted = useMemo(() => {
    const out = [...rows]
    out.sort((a, b) => {
      const av = a[sortKey]
      const bv = b[sortKey]
      if (typeof av === 'string' || typeof bv === 'string')
        return sortAsc
          ? String(av ?? '').localeCompare(String(bv ?? ''), 'pt-BR')
          : String(bv ?? '').localeCompare(String(av ?? ''), 'pt-BR')
      return sortAsc
        ? ((av as number | null) ?? -Infinity) - ((bv as number | null) ?? -Infinity)
        : ((bv as number | null) ?? -Infinity) - ((av as number | null) ?? -Infinity)
    })
    return out
  }, [rows, sortKey, sortAsc])

  const exportCsv = () => {
    const csv = sop2027Service.exportToExcel(sorted, 't')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `sop-2027-metas-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast.success('Exportação gerada com sucesso.')
  }

  const isVendedor = userRole === 'VENDEDOR' || userRole === 'vendedor'

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc(!sortAsc)
    else {
      setSortKey(key)
      setSortAsc(false)
    }
  }

  return (
    <div className="space-y-4">
      <TabNavigation tabs={tabs} activeTab={activeTab} onChange={onTabChange} />

      <Sop2027FilterBar
        filters={{ ...filters, _count: sorted.length }}
        onChange={onFiltersChange}
        vendedores={vendedores}
        regioes={regioes}
        onExport={exportCsv}
      />

      {isLoading ? (
        <div className="p-10 text-center text-sm text-slate-500 rounded-2xl border border-dashed border-slate-200 bg-white">
          Carregando base histórica SAP e metas…
        </div>
      ) : sorted.length === 0 ? (
        <div className="p-10 text-center text-sm text-slate-500 rounded-2xl border border-dashed border-slate-200 bg-white">
          Nenhum cliente encontrado com os filtros aplicados.
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-auto max-h-[70dvh]">
          <Table className="sticky-header">
            <TableHeader className="sticky top-0 z-10 bg-white shadow-[0_1px_0_0_#e2e8f0]">
              <TableRow>
                <TableHead className="w-8" />
                <TableHead
                  className="text-[11px] font-bold text-slate-600 cursor-pointer whitespace-nowrap"
                  onClick={() => toggleSort('nomeCliente')}
                >
                  Cliente
                </TableHead>
                <TableHead className="text-[11px] font-bold text-slate-600 whitespace-nowrap">
                  Grupo econômico
                </TableHead>
                <TableHead className="text-[11px] font-bold text-slate-600 whitespace-nowrap">
                  Vendedor
                </TableHead>
                <TableHead className="text-[11px] font-bold text-slate-600 whitespace-nowrap">
                  Região
                </TableHead>
                <TableHead className="text-[11px] font-bold text-slate-600 whitespace-nowrap">
                  Classificação
                </TableHead>
                {(['y2023', 'y2024', 'y2025', 'y2026'] as const).map((k) => (
                  <TableHead
                    key={k}
                    className="text-[11px] font-bold text-slate-600 text-right whitespace-nowrap"
                  >
                    {k === 'y2026' ? '2026 (t)' : `${k.replace('y', '')} (t)`}
                  </TableHead>
                ))}
                <TableHead className="text-[11px] font-bold text-slate-600 text-right whitespace-nowrap">
                  Projetado 2026
                </TableHead>
                <TableHead
                  className="text-[11px] font-bold text-slate-600 text-right whitespace-nowrap cursor-pointer"
                  onClick={() => toggleSort('total2026')}
                >
                  Total 2026 (t)
                </TableHead>
                <TableHead className="text-[11px] font-bold text-slate-600 whitespace-nowrap">
                  Tendência
                </TableHead>
                <TableHead
                  className="text-[11px] font-bold text-slate-600 text-right whitespace-nowrap cursor-pointer"
                  onClick={() => toggleSort('potencialTotalTons')}
                >
                  Potencial total (t)
                </TableHead>
                <TableHead className="text-[11px] font-bold text-slate-600 text-right whitespace-nowrap">
                  Part. atual (%)
                </TableHead>
                <TableHead className="text-[11px] font-bold text-slate-600 text-right whitespace-nowrap">
                  Capturável (t)
                </TableHead>
                <TableHead className="text-[11px] font-bold text-slate-600 text-right whitespace-nowrap">
                  Conservadora
                </TableHead>
                <TableHead
                  className="text-[11px] font-bold text-slate-600 text-right whitespace-nowrap cursor-pointer"
                  onClick={() => toggleSort('metaRealista')}
                >
                  Realista
                </TableHead>
                <TableHead className="text-[11px] font-bold text-slate-600 text-right whitespace-nowrap">
                  Otimista
                </TableHead>
                <TableHead className="text-[11px] font-bold text-slate-600 text-right whitespace-nowrap">
                  Meta IA
                </TableHead>
                <TableHead className="text-[11px] font-bold text-slate-600 text-right whitespace-nowrap">
                  Proposta vend.
                </TableHead>
                <TableHead className="text-[11px] font-bold text-slate-600 text-right whitespace-nowrap">
                  Meta aprovada
                </TableHead>
                <TableHead
                  className="text-[11px] font-bold text-slate-600 text-right whitespace-nowrap cursor-pointer"
                  onClick={() => toggleSort('crescimento2027x2026Percent')}
                >
                  Cresc. 27×26 (%)
                </TableHead>
                <TableHead className="text-[11px] font-bold text-slate-600 text-right whitespace-nowrap">
                  Incremento (t)
                </TableHead>
                <TableHead className="text-[11px] font-bold text-slate-600 text-right whitespace-nowrap">
                  Faturamento prev.
                </TableHead>
                <TableHead className="text-[11px] font-bold text-slate-600 text-right whitespace-nowrap">
                  Margem prev.
                </TableHead>
                <TableHead className="text-[11px] font-bold text-slate-600 whitespace-nowrap">
                  Confiança
                </TableHead>
                <TableHead className="text-[11px] font-bold text-slate-600 whitespace-nowrap">
                  Status
                </TableHead>
                <TableHead className="text-[11px] font-bold text-slate-600 whitespace-nowrap">
                  Justificativa
                </TableHead>
                <TableHead className="w-24 text-right text-[11px] font-bold text-slate-600">
                  Ações
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sorted.map((row) => {
                const isExpanded = expanded === row.clienteId
                const tend = TENDENCIA_LABEL[row.tendenciaLabel]
                return (
                  <React.Fragment key={row.clienteId}>
                    <TableRow className="hover:bg-slate-50/60">
                      <TableCell>
                        <button
                          type="button"
                          onClick={() => setExpanded(isExpanded ? null : row.clienteId)}
                          className="p-1 rounded-md text-slate-400 hover:text-[#003A70] hover:bg-slate-100"
                          aria-label={
                            isExpanded
                              ? `Recolher linha de ${row.nomeCliente}`
                              : `Expandir linha de ${row.nomeCliente}`
                          }
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4" />
                          ) : (
                            <ChevronRight className="w-4 h-4" />
                          )}
                        </button>
                      </TableCell>
                      <TableCell className="text-xs font-semibold text-slate-800 whitespace-nowrap max-w-[180px] truncate">
                        {row.nomeCliente}
                        <span className="block text-[10px] text-slate-400 font-mono">
                          {row.codigoSap}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs text-slate-600 whitespace-nowrap max-w-[140px] truncate">
                        {row.grupoEconomico || '—'}
                      </TableCell>
                      <TableCell className="text-xs text-slate-600 whitespace-nowrap">
                        {row.vendedorNome}
                      </TableCell>
                      <TableCell className="text-xs text-slate-600 whitespace-nowrap">
                        {row.regiao}
                      </TableCell>
                      <TableCell>
                        <StatusBadge
                          label={row.classificacao}
                          variant={CLASS_VARIANT[row.classificacao]}
                        />
                      </TableCell>
                      {(['y2023', 'y2024', 'y2025', 'y2026'] as const).map((k) => (
                        <TableCell
                          key={k}
                          className="text-xs text-right font-mono text-slate-700 whitespace-nowrap"
                        >
                          {fmtT(row.volumesAnuais[k])}
                        </TableCell>
                      ))}
                      <TableCell className="text-xs text-right font-mono text-slate-700 whitespace-nowrap">
                        {fmtT(row.projetado2026)}
                      </TableCell>
                      <TableCell className="text-xs text-right font-mono font-bold text-[#003A70] whitespace-nowrap">
                        {fmtT(row.total2026)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge label={tend.label} variant={tend.variant} />
                      </TableCell>
                      <TableCell className="text-xs text-right font-mono text-slate-700 whitespace-nowrap">
                        {fmtT(row.potencialTotalTons)}
                      </TableCell>
                      <TableCell className="text-xs text-right font-mono text-slate-700 whitespace-nowrap">
                        {fmtPct(row.participacaoAtualPercent)}
                      </TableCell>
                      <TableCell className="text-xs text-right font-mono text-slate-700 whitespace-nowrap">
                        {fmtT(row.potencialCapturavelTons)}
                      </TableCell>
                      <TableCell className="text-xs text-right font-mono text-slate-600 whitespace-nowrap">
                        {fmtT(row.metaConservadora)}
                      </TableCell>
                      <TableCell className="text-xs text-right font-mono font-bold text-[#003A70] whitespace-nowrap">
                        {fmtT(row.metaRealista)}
                      </TableCell>
                      <TableCell className="text-xs text-right font-mono text-slate-600 whitespace-nowrap">
                        {fmtT(row.metaOtimista)}
                      </TableCell>
                      <TableCell className="text-xs text-right font-mono text-slate-600 whitespace-nowrap">
                        {fmtT(row.metaIA)}
                      </TableCell>
                      <TableCell className="text-xs text-right font-mono text-slate-700 whitespace-nowrap">
                        {fmtT(row.metaVendedor)}
                      </TableCell>
                      <TableCell className="text-xs text-right font-mono font-bold text-emerald-700 whitespace-nowrap">
                        {fmtT(row.metaAprovada)}
                      </TableCell>
                      <TableCell
                        className={cn(
                          'text-xs text-right font-mono whitespace-nowrap',
                          (row.crescimento2027x2026Percent ?? 0) >= 0
                            ? 'text-emerald-700'
                            : 'text-red-700',
                        )}
                      >
                        {fmtPct(row.crescimento2027x2026Percent)}
                      </TableCell>
                      <TableCell className="text-xs text-right font-mono text-slate-700 whitespace-nowrap">
                        {fmtT(row.incrementoTons)}
                      </TableCell>
                      <TableCell className="text-xs text-right font-mono text-slate-600 whitespace-nowrap">
                        {fmtBRL(row.faturamentoPrevistoBRL)}
                      </TableCell>
                      <TableCell className="text-xs text-right font-mono text-slate-600 whitespace-nowrap">
                        {fmtBRL(row.margemPrevistaBRL)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge
                          label={
                            row.nivelConfianca === 'alta'
                              ? 'Alta'
                              : row.nivelConfianca === 'media'
                                ? 'Média'
                                : 'Baixa'
                          }
                          variant={
                            row.nivelConfianca === 'alta'
                              ? 'positive'
                              : row.nivelConfianca === 'media'
                                ? 'default'
                                : 'warning'
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <StatusBadge
                          label={STATUS_LABEL[row.statusAprovacao]}
                          variant={STATUS_VARIANT[row.statusAprovacao]}
                        />
                      </TableCell>
                      <TableCell
                        className="text-[11px] text-slate-500 max-w-[160px] truncate"
                        title={row.justificativaGestor ?? undefined}
                      >
                        {row.justificativaGestor ?? '—'}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-[11px] rounded-lg"
                            onClick={() => setMemoriaRow(row)}
                          >
                            <Calculator className="w-3 h-3 mr-1" /> Memória
                          </Button>
                          {((isVendedor && row.vendedorId === userId) || !isVendedor) && (
                            <Button
                              size="sm"
                              className="h-7 px-2 text-[11px] rounded-lg bg-[#003A70] hover:bg-[#002850]"
                              onClick={() => setEditRow(row)}
                            >
                              <ShieldCheck className="w-3 h-3 mr-1" />{' '}
                              {isVendedor ? 'Propor' : 'Aprovar'}
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                    {isExpanded && <SopGridRowExpanded row={row} onRecalc={setMemoriaRow} />}
                  </React.Fragment>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <SopMemoriaDialog row={memoriaRow} onClose={() => setMemoriaRow(null)} />
      <SopEditMetaDialog
        row={editRow}
        role={userRole}
        userId={userId}
        onClose={() => setEditRow(null)}
        onSaved={onReload}
      />
    </div>
  )
}
