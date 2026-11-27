import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/hooks/use-auth'
import { sop2027_service } from '@/services/sop2027_service'
import type { Sop2027Filters } from '@/types/sop2027'
import { SopDashboardPanel } from '@/components/sop2027/SopDashboardPanel'
import { SopGrid } from '@/components/sop2027/Sop2027Grid'
import { SopAdminParamsPanel } from '@/components/sop2027/SopAdminParamsPanel'
import {
  SectionHeader,
  TabNavigation,
} from '@/components/gestao-clientes/shared/GestaoClientesUiKit'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { RefreshCw, Search, TrendingUp } from 'lucide-react'

const TABS = [
  { id: 'dashboard', label: 'Dashboard Executivo' },
  { id: 'grid', label: 'Metas por Cliente' },
  { id: 'parametros', label: 'Parâmetros' },
]

export default function PlanejamentoSop2027Page() {
  const { profile } = useAuth()
  const userRole = profile?.role ?? ''
  const userId = profile?.id ?? ''
  const isVendedor = userRole === 'VENDEDOR' || userRole === 'REPRESENTANTE_EXTERNO'
  const isAdmin =
    userRole === 'ADMIN' || userRole === 'GERENTE_COMERCIAL' || userRole === 'SUPERVISOR'

  const [tab, setTab] = useState('dashboard')
  const [loading, setLoading] = useState(true)
  const [rows, setRows] = useState<ReturnType<typeof sop2027_service.buildGrid>['rows']>([])
  const [kpis, setKpis] = useState<ReturnType<typeof sop2027_service.buildDashboardKpis> | null>(
    null,
  )
  const [filters, setFilters] = useState<Sop2027Filters>({
    busca: '',
    vendedorId: 'todos',
    regiao: 'todas',
    segmento: 'todos',
    classificacao: 'todas',
    statusAprovacao: 'todos',
  })

  const load = async () => {
    setLoading(true)
    try {
      const base = await sop2027_service.buildGrid({
        vendedorId: isVendedor ? userId : filters.vendedorId,
      })
      setRows(base.rows)
      setKpis(await sop2027_service.buildDashboardKpis(base.rows))
    } catch (e) {
      console.error('[Sop2027] falha ao carregar base:', e)
      setRows([])
      setKpis(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const filteredRows = useMemo(() => {
    let out = rows
    if (filters.vendedorId !== 'todos' && !isVendedor)
      out = out.filter((r) => r.vendedorId === filters.vendedorId)
    if (filters.regiao !== 'todas') out = out.filter((r) => r.regiao === filters.regiao)
    if (filters.segmento !== 'todos') out = out.filter((r) => r.segmento === filters.segmento)
    if (filters.classificacao !== 'todas')
      out = out.filter((r) => r.classificacao === filters.classificacao)
    if (filters.statusAprovacao !== 'todos')
      out = out.filter((r) => r.statusAprovacao === filters.statusAprovacao)
    const q = filters.busca.trim().toLowerCase()
    if (q) {
      out = out.filter(
        (r) =>
          r.clienteNome.toLowerCase().includes(q) ||
          r.clienteCodigo.toLowerCase().includes(q) ||
          (r.grupoEconomico ?? '').toLowerCase().includes(q),
      )
    }
    return out
  }, [rows, filters, isVendedor])

  const vendedores = useMemo(() => {
    const m = new Map<string, string>()
    rows.forEach((r) => {
      if (r.vendedorId) m.set(r.vendedorId, r.vendedorNome)
    })
    return Array.from(m.entries()).map(([id, nome]) => ({ id, nome }))
  }, [rows])

  const regioes = useMemo(
    () => Array.from(new Set(rows.map((r) => r.regiao).filter(Boolean))).sort(),
    [rows],
  )
  const segmentos = useMemo(
    () => Array.from(new Set(rows.map((r) => r.segmento).filter(Boolean))).sort(),
    [rows],
  )
  const classificacoes = useMemo(
    () => Array.from(new Set(rows.map((r) => r.classificacao).filter(Boolean))).sort(),
    [rows],
  )

  return (
    <div className="min-h-dvh bg-[#F6F8FB] pb-16">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 pt-6 space-y-4">
        {/* Cabeçalho */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="bg-[#003A70] text-white p-2.5 rounded-xl shadow-xs">
              <TrendingUp className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-[#003A70] tracking-tight">
                S&amp;OP | Planejamento Comercial 2027
              </h1>
              <p className="text-sm text-slate-500">
                Metas construídas cliente a cliente a partir do histórico real 2023–2026 e do
                potencial de compra.
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="rounded-lg gap-2"
            onClick={() => void load()}
            disabled={loading}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>
        </div>

        {/* Navegação por abas */}
        <TabNavigation tabs={TABS} activeTab={tab} onTabChange={setTab} />

        {/* Filtros (grid) */}
        {tab === 'grid' && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-3 flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input
                value={filters.busca}
                onChange={(e) => setFilters((f) => ({ ...f, busca: e.target.value }))}
                placeholder="Buscar cliente, código ou grupo econômico"
                className="pl-8 h-9 rounded-lg"
                aria-label="Buscar clientes"
              />
            </div>
            <Select
              value={filters.vendedorId}
              onValueChange={(v) => setFilters((f) => ({ ...f, vendedorId: v }))}
            >
              <SelectTrigger className="w-[170px] h-9 rounded-lg">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os vendedores</SelectItem>
                {vendedores.map((v) => (
                  <SelectItem key={v.id} value={v.id}>
                    {v.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={filters.regiao}
              onValueChange={(v) => setFilters((f) => ({ ...f, regiao: v }))}
            >
              <SelectTrigger className="w-[140px] h-9 rounded-lg">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas as regiões</SelectItem>
                {regioes.map((r) => (
                  <SelectItem key={r} value={r}>
                    {r}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={filters.segmento}
              onValueChange={(v) => setFilters((f) => ({ ...f, segmento: v }))}
            >
              <SelectTrigger className="w-[150px] h-9 rounded-lg">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todos os segmentos</SelectItem>
                {segmentos.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={filters.classificacao}
              onValueChange={(v) => setFilters((f) => ({ ...f, classificacao: v }))}
            >
              <SelectTrigger className="w-[160px] h-9 rounded-lg">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas as classificações</SelectItem>
                {classificacoes.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={filters.statusAprovacao}
              onValueChange={(v) => setFilters((f) => ({ ...f, statusAprovacao: v }))}
            >
              <SelectTrigger className="w-[160px] h-9 rounded-lg">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os status</SelectItem>
                <SelectItem value="PENDENTE">Pendente</SelectItem>
                <SelectItem value="PROPOSTA_VENDEDOR">Proposta vendedor</SelectItem>
                <SelectItem value="APROVADA">Aprovada</SelectItem>
                <SelectItem value="REJEITADA">Rejeitada</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}

        {loading && (
          <div className="space-y-3">
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-72 w-full rounded-xl" />
          </div>
        )}

        {!loading && tab === 'dashboard' && kpis && <SopDashboardPanel kpis={kpis} rows={rows} />}

        {!loading && tab === 'grid' && (
          <SopGrid
            rows={filteredRows}
            userRole={userRole}
            userId={userId}
            isVendedor={isVendedor}
            onReload={load}
          />
        )}

        {!loading && tab === 'parametros' && (
          <SopAdminParamsPanel
            isAdmin={isAdmin}
            weights={sop2027_service.getWeights()}
            onSave={async (w) => {
              await sop2027_service.saveWeights(w)
              await load()
            }}
          />
        )}

        {/* Trilha de auditoria acessível a gestores/admin (aba grid) */}
        {!loading && tab === 'grid' && isAdmin && (
          <p className="text-[11px] text-slate-400 text-right">
            Toda edição e aprovação é registrada na coleção <code>sop_audit</code> (quem, quando, o
            que).
          </p>
        )}
      </div>
      <SectionHeader title="" subtitle="" />
    </div>
  )
}
