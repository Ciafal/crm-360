import { useMemo, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  BarChart,
} from 'recharts'
import { BarChart3, TrendingUp } from 'lucide-react'
import type { SopDashboardKpis, SopGridRow } from '@/types/sop2027'
import { cn } from '@/lib/utils'

interface Props {
  kpis: SopDashboardKpis
  rows: SopGridRow[]
}

const fmtT = (v?: number | null) =>
  v == null || Number.isNaN(v)
    ? '—'
    : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} t`
const fmtPct = (v?: number | null) =>
  v == null || Number.isNaN(v) ? '—' : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`

function KpiBox({
  label,
  value,
  sub,
  tone = 'default',
}: {
  label: string
  value: string
  sub?: string
  tone?: 'default' | 'primary' | 'positive' | 'warning' | 'danger'
}) {
  const toneCls = {
    default: 'text-slate-800',
    primary: 'text-[#003A70]',
    positive: 'text-emerald-700',
    warning: 'text-amber-700',
    danger: 'text-red-700',
  }[tone]
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 truncate">
        {label}
      </p>
      <p className={cn('text-lg font-bold font-mono whitespace-nowrap', toneCls)}>{value}</p>
      {sub && <p className="text-[10px] text-slate-500 truncate">{sub}</p>}
    </div>
  )
}

export function SopDashboardPanel({ kpis, rows }: Props) {
  const [paretoMetric, setParetoMetric] = useState<'2026' | 'meta2027'>('2026')

  const evolucaoData = useMemo(
    () =>
      [
        { ano: '2023', volume: kpis.realizado2023 },
        { ano: '2024', volume: kpis.realizado2024 },
        { ano: '2025', volume: kpis.realizado2025 },
        { ano: '2026e', volume: kpis.estimado2026 },
        { ano: 'Meta 2027', volume: kpis.meta2027 },
      ].map((d) => ({ ...d, volume: d.volume ?? 0 })),
    [kpis],
  )

  const paretoData = useMemo(() => {
    const sorted = [...rows]
      .filter((r) => (paretoMetric === '2026' ? (r.total2026 ?? 0) > 0 : (r.metaRealista ?? 0) > 0))
      .sort((a, b) =>
        paretoMetric === '2026'
          ? (b.total2026 ?? 0) - (a.total2026 ?? 0)
          : (b.metaRealista ?? 0) - (a.metaRealista ?? 0),
      )
      .slice(0, 12)
    return sorted.map((r) => ({
      cliente: r.clienteNome.length > 14 ? `${r.clienteNome.slice(0, 13)}…` : r.clienteNome,
      valor: paretoMetric === '2026' ? (r.total2026 ?? 0) : (r.metaRealista ?? 0),
    }))
  }, [rows, paretoMetric])

  const cenariosData = useMemo(
    () =>
      rows
        .filter(
          (r) =>
            (r.metaConservadora ?? 0) > 0 || (r.metaOtimista ?? 0) > 0 || (r.metaRealista ?? 0) > 0,
        )
        .map((r) => ({
          cliente: r.clienteNome.length > 14 ? `${r.clienteNome.slice(0, 13)}…` : r.clienteNome,
          Conservador: r.metaConservadora ?? 0,
          Realista: r.metaRealista ?? 0,
          Otimista: r.metaOtimista ?? 0,
        })),
    [rows],
  )

  const showPareto = paretoData.length > 0
  const showCenarios = cenariosData.length > 0

  return (
    <div className="space-y-4">
      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5">
        <KpiBox label="Realizado 2023" value={fmtT(kpis.realizado2023)} />
        <KpiBox label="Realizado 2024" value={fmtT(kpis.realizado2024)} />
        <KpiBox label="Realizado 2025" value={fmtT(kpis.realizado2025)} />
        <KpiBox
          label="Estimado fechamento 2026"
          value={fmtT(kpis.estimado2026)}
          sub={`Realizado 2026: ${fmtT(kpis.realizado2026)}`}
        />
        <KpiBox label="Meta comercial 2027" value={fmtT(kpis.meta2027)} tone="primary" />
        <KpiBox
          label="Crescimento previsto 2027 x 2026"
          value={fmtPct(kpis.crescimentoPrevistoPercent)}
          tone={(kpis.crescimentoPrevistoPercent ?? 0) >= 0 ? 'positive' : 'danger'}
        />
        <KpiBox label="Potencial total da carteira" value={fmtT(kpis.potencialTotalCarteira)} />
        <KpiBox
          label="Potencial capturável"
          value={fmtT(kpis.potencialCapturavel)}
          tone="positive"
        />
        <KpiBox
          label="Participação média ponderada"
          value={fmtPct(kpis.participacaoMediaPonderadaPercent)}
        />
        <KpiBox label="Volume de recuperação" value={fmtT(kpis.volumeRecuperacao)} />
        <KpiBox label="Volume em risco" value={fmtT(kpis.volumeRisco)} tone="warning" />
        <KpiBox
          label="Metas pendentes de aprovação"
          value={String(kpis.metasPendentesAprovacao)}
          tone="warning"
        />
      </div>

      {/* Evolução histórica */}
      <Card className="border-slate-200">
        <CardHeader className="pb-1">
          <CardTitle className="text-sm font-semibold text-[#003A70] flex items-center gap-2">
            <TrendingUp className="w-4 h-4" /> Evolução histórica 2023–2026 e Meta 2027
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={evolucaoData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="ano" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v: number) => fmtT(v)} />
                <Bar dataKey="volume" name="Volume (t)" fill="#003A70" radius={[4, 4, 0, 0]} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Pareto */}
        <Card className="border-slate-200">
          <CardHeader className="pb-1 flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-semibold text-[#003A70] flex items-center gap-2">
              <BarChart3 className="w-4 h-4" /> Pareto de clientes
            </CardTitle>
            <Tabs
              value={paretoMetric}
              onValueChange={(v) => setParetoMetric(v as '2026' | 'meta2027')}
            >
              <TabsList className="h-7">
                <TabsTrigger value="2026" className="text-[11px] px-2 h-6">
                  2026e
                </TabsTrigger>
                <TabsTrigger value="meta2027" className="text-[11px] px-2 h-6">
                  Meta 2027
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </CardHeader>
          <CardContent>
            {showPareto ? (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={paretoData}
                    layout="vertical"
                    margin={{ top: 0, right: 12, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis type="number" tick={{ fontSize: 10 }} />
                    <YAxis type="category" dataKey="cliente" width={95} tick={{ fontSize: 10 }} />
                    <Tooltip formatter={(v: number) => fmtT(v)} />
                    <Bar dataKey="valor" name="Volume (t)" fill="#B8860B" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-56 flex items-center justify-center text-xs text-slate-500">
                Sem volumes para exibir
              </div>
            )}
          </CardContent>
        </Card>

        {/* Cenários */}
        <Card className="border-slate-200">
          <CardHeader className="pb-1">
            <CardTitle className="text-sm font-semibold text-[#003A70] flex items-center gap-2">
              <TrendingUp className="w-4 h-4" /> Comparação dos 3 cenários de meta 2027
            </CardTitle>
          </CardHeader>
          <CardContent>
            {showCenarios ? (
              <div className="h-56 w-full overflow-y-auto">
                <ResponsiveContainer width="100%" height={Math.max(224, cenariosData.length * 34)}>
                  <BarChart
                    data={cenariosData}
                    layout="vertical"
                    margin={{ top: 0, right: 12, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis type="number" tick={{ fontSize: 10 }} />
                    <YAxis type="category" dataKey="cliente" width={95} tick={{ fontSize: 10 }} />
                    <Tooltip formatter={(v: number) => fmtT(v)} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="Conservador" fill="#64748b" stackId="m" />
                    <Bar dataKey="Realista" fill="#003A70" stackId="m" />
                    <Bar dataKey="Otimista" fill="#B8860B" stackId="m" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-56 flex items-center justify-center text-xs text-slate-500">
                Sem metas calculadas
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
