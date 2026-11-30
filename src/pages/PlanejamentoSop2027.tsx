import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/hooks/use-auth'
import { sop2027Service } from '@/services/sop2027_service'
import {
  EMPTY_SOP2027_FILTERS,
  type SopDashboardKpis,
  type Sop2027Filters,
  type SopGridRow,
} from '@/types/sop2027'
import { SopDashboardPanel } from '@/components/sop2027/SopDashboardPanel'
import { Sop2027Grid } from '@/components/sop2027/Sop2027Grid'
import { SopAdminParamsPanel } from '@/components/sop2027/SopAdminParamsPanel'
import { TabNavigation } from '@/components/gestao-clientes/shared/GestaoClientesUiKit'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { RefreshCw, TrendingUp } from 'lucide-react'

const TABS = [
  { id: 'dashboard', label: 'Dashboard Executivo' },
  { id: 'grid', label: 'Metas por Cliente' },
  { id: 'parametros', label: 'Parâmetros' },
]

export default function PlanejamentoSop2027Page() {
  const { user } = useAuth()
  const userRole = user?.role ?? ''
  const userId = user?.id ?? ''
  const isAdmin = userRole === 'ADMIN' || userRole === 'SUPERVISOR'

  const [tab, setTab] = useState('dashboard')
  const [loading, setLoading] = useState(true)
  const [rows, setRows] = useState<SopGridRow[]>([])
  const [kpis, setKpis] = useState<SopDashboardKpis | null>(null)
  const [filters, setFilters] = useState<Sop2027Filters>(EMPTY_SOP2027_FILTERS)

  const load = async () => {
    setLoading(true)
    try {
      const [base, config] = await Promise.all([
        sop2027Service.getGrid(EMPTY_SOP2027_FILTERS, userRole, userId),
        sop2027Service.getConfig(),
      ])
      setRows(base)
      setKpis(sop2027Service.calcularKpis(base, config))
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

  // Filtros de tela aplicados pós-RBAC (o serviço não filtra statusAprovacao).
  const filteredRows = useMemo(() => {
    let out = sop2027Service.applyFilters(rows, filters)
    if (filters.statusAprovacao && filters.statusAprovacao !== 'ALL')
      out = out.filter((r) => r.statusAprovacao === filters.statusAprovacao)
    return out
  }, [rows, filters])

  const hasData = rows.length > 0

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
        <TabNavigation tabs={TABS} activeTab={tab} onChange={setTab} />

        {loading && (
          <div className="space-y-3">
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-72 w-full rounded-xl" />
          </div>
        )}

        {!loading && !hasData && (
          <div className="p-10 rounded-2xl border border-dashed border-slate-300 bg-white text-center space-y-2">
            <p className="text-sm font-semibold text-slate-700">
              Nenhum dado SAP/CRM disponível para o planejamento 2027.
            </p>
            <p className="text-xs text-slate-500 max-w-xl mx-auto">
              O módulo deriva a base histórica exclusivamente dos datasets SAP/QLIK já importados no
              CRM. Importe a base de clientes e notas fiscais (Importação PE / Integração SAP) para
              que as metas sejam calculadas — nenhum valor é gerado artificialmente.
            </p>
          </div>
        )}

        {!loading && hasData && tab === 'dashboard' && kpis && (
          <SopDashboardPanel kpis={kpis} rows={rows} />
        )}

        {!loading && hasData && tab === 'grid' && (
          <Sop2027Grid
            rows={filteredRows}
            allRows={rows}
            filters={filters}
            onFiltersChange={setFilters}
            userRole={userRole}
            userId={userId}
            isLoading={loading}
            onReload={() => void load()}
            activeTab={tab}
            onTabChange={setTab}
            tabs={TABS}
          />
        )}

        {!loading && hasData && tab === 'parametros' && <SopAdminParamsPanel isAdmin={isAdmin} />}

        {/* Trilha de auditoria acessível a gestores/admin (aba grid) */}
        {!loading && hasData && tab === 'grid' && isAdmin && (
          <p className="text-[11px] text-slate-400 text-right">
            Toda edição e aprovação é registrada na coleção <code>sop_audit</code> (quem, quando, o
            que).
          </p>
        )}
      </div>
    </div>
  )
}
