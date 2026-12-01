/**
 * S&OP | Planejamento Comercial (dinâmico) — CRM 360 CIAFAL.
 *
 * A página é a ÚNICA dona da navegação por abas (4 abas) e da seleção geral do
 * planejamento (SopSelecaoPlanejamento), alimentada pelo motor sop2027_dinamico.
 * Nenhum ano é fixo nas regras de negócio: os exercícios vêm da seleção do
 * cabeçalho (ano planejado + período do histórico).
 *
 * Abas: Dashboard Executivo · Metas por Cliente (Sop2027Grid) ·
 *       Meta Representante (SopRepresentantePanel) · Parâmetros (SopParametrosPanel).
 */

import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/hooks/use-auth'
import { sop2027Service } from '@/services/sop2027_service'
import { buildAnosParametros, anosHistorico } from '@/services/sop2027_dinamico'
import {
  EMPTY_SOP2027_FILTERS,
  type SopDashboardKpis,
  type Sop2027Filters,
  type SopGridRow,
} from '@/types/sop2027'
import {
  DEFAULT_SOP_SELECAO,
  type SopConfigDinamica,
  type SopSelecaoPlanejamento,
} from '@/types/sop2027_dinamico'
import { SopDashboardPanel } from '@/components/sop2027/SopDashboardPanel'
import { Sop2027Grid } from '@/components/sop2027/Sop2027Grid'
import { SopRepresentantePanel } from '@/components/sop2027/SopRepresentantePanel'
import { SopParametrosPanel } from '@/components/sop2027/SopParametrosPanel'
import {
  TabNavigation,
  type TabOption,
} from '@/components/gestao-clientes/shared/GestaoClientesUiKit'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { RefreshCw, TrendingUp } from 'lucide-react'

const TABS: TabOption[] = [
  { id: 'dashboard', label: 'Dashboard Executivo' },
  { id: 'grid', label: 'Metas por Cliente' },
  { id: 'representante', label: 'Meta Representante' },
  { id: 'parametros', label: 'Parâmetros' },
]

const ANOS_DISPONIVEIS = [2023, 2024, 2025, 2026, 2027, 2028]

const SELECAO_STORAGE_KEY = 'sop360-selecao-planejamento'

function carregarSelecao(): SopSelecaoPlanejamento {
  try {
    const raw = localStorage.getItem(SELECAO_STORAGE_KEY)
    if (raw) {
      const p = JSON.parse(raw) as Partial<SopSelecaoPlanejamento>
      return {
        anoPlanejamento: Number(p.anoPlanejamento) || DEFAULT_SOP_SELECAO.anoPlanejamento,
        historicoInicio: Number(p.historicoInicio) || DEFAULT_SOP_SELECAO.historicoInicio,
        historicoFim: Number(p.historicoFim) || DEFAULT_SOP_SELECAO.historicoFim,
        empresa: p.empresa || DEFAULT_SOP_SELECAO.empresa,
        versao: Number(p.versao) || DEFAULT_SOP_SELECAO.versao,
      }
    }
  } catch {
    /* seleção default */
  }
  return DEFAULT_SOP_SELECAO
}

/** Config dinâmica derivada da seleção (o motor é a fonte de verdade dos cálculos). */
function buildConfigDinamica(selecao: SopSelecaoPlanejamento): SopConfigDinamica {
  return {
    anoPlanejamento: selecao.anoPlanejamento,
    versao: selecao.versao,
    historicoInicio: selecao.historicoInicio,
    historicoFim: selecao.historicoFim,
    empresa: selecao.empresa,
    anos: buildAnosParametros(selecao),
    metodo: 'media_ponderada',
    precoMedioTonBRL: 6000,
    margemMediaPercent: 18,
  }
}

export default function PlanejamentoSop2027Page() {
  const { user } = useAuth()
  const userRole = user?.role ?? ''
  const userId = user?.id ?? ''
  const isAdmin = userRole === 'ADMIN' || userRole === 'SUPERVISOR'

  const [tab, setTab] = useState<string>('dashboard')
  const [loading, setLoading] = useState(true)
  const [rows, setRows] = useState<SopGridRow[]>([])
  const [kpis, setKpis] = useState<SopDashboardKpis | null>(null)
  const [filters, setFilters] = useState<Sop2027Filters>(EMPTY_SOP2027_FILTERS)
  const [selecao, setSelecao] = useState<SopSelecaoPlanejamento>(carregarSelecao)
  /** Config salva na aba Parâmetros sobrepõe a derivada da seleção. */
  const [configOverride, setConfigOverride] = useState<SopConfigDinamica | null>(null)

  const config = useMemo(
    () => configOverride ?? buildConfigDinamica(selecao),
    [configOverride, selecao],
  )
  const anosHist = useMemo(() => anosHistorico(selecao), [selecao])

  useEffect(() => {
    localStorage.setItem(SELECAO_STORAGE_KEY, JSON.stringify(selecao))
  }, [selecao])

  const load = async () => {
    setLoading(true)
    try {
      const [base, cfg] = await Promise.all([
        sop2027Service.getGrid(EMPTY_SOP2027_FILTERS, userRole, userId),
        sop2027Service.getConfig(),
      ])
      setRows(base)
      setKpis(sop2027Service.calcularKpis(base, cfg))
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
  // O filtro de empresa do cabeçalho é compartilhado por todas as abas.
  const filteredRows = useMemo(() => {
    let out = sop2027Service.applyFilters(rows, filters)
    if (filters.statusAprovacao && filters.statusAprovacao !== 'ALL')
      out = out.filter((r) => r.statusAprovacao === filters.statusAprovacao)
    if (selecao.empresa && selecao.empresa !== 'ALL')
      out = out.filter((r) => r.grupoEconomico === selecao.empresa)
    return out
  }, [rows, filters, selecao.empresa])

  const setSel = (patch: Partial<SopSelecaoPlanejamento>) =>
    setSelecao((s) => {
      const next = { ...s, ...patch }
      // O histórico final nunca pode passar do ano planejado nem recuar antes do inicial.
      next.historicoFim = Math.min(next.historicoFim, next.anoPlanejamento - 1)
      next.historicoInicio = Math.min(next.historicoInicio, next.historicoFim)
      return next
    })

  const hasData = rows.length > 0

  return (
    <div className="min-h-dvh bg-[#F6F8FB] pb-16">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 pt-6 space-y-4">
        {/* ---------------- Cabeçalho + 5 seletores dinâmicos ---------------- */}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="bg-[#003A70] text-white p-2.5 rounded-xl shadow-xs">
              <TrendingUp className="w-6 h-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-[#003A70] tracking-tight">
                S&amp;OP | Planejamento Comercial
              </h1>
              <p className="text-sm text-slate-500">
                Metas construídas cliente a cliente a partir do histórico real {anosHist[0]}–
                {anosHist[anosHist.length - 1]} e do potencial de compra — exercício{' '}
                {selecao.anoPlanejamento}, versão {selecao.versao}.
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
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Atualizar
          </Button>
        </div>

        {/* Seleção geral do planejamento (fonte: motor sop2027_dinamico) */}
        <section
          aria-label="Seleção do planejamento"
          className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs"
        >
          <div className="space-y-1.5">
            <Label htmlFor="sel-ano" className="text-xs font-semibold text-slate-600">
              Ano de planejamento
            </Label>
            <select
              id="sel-ano"
              value={selecao.anoPlanejamento}
              onChange={(e) => setSel({ anoPlanejamento: Number(e.target.value) })}
              className="w-full h-9 rounded-md border border-input bg-transparent px-3 text-sm"
            >
              {ANOS_DISPONIVEIS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sel-hist-ini" className="text-xs font-semibold text-slate-600">
              Ano inicial do histórico
            </Label>
            <select
              id="sel-hist-ini"
              value={selecao.historicoInicio}
              onChange={(e) => setSel({ historicoInicio: Number(e.target.value) })}
              className="w-full h-9 rounded-md border border-input bg-transparent px-3 text-sm"
            >
              {ANOS_DISPONIVEIS.filter((a) => a <= selecao.historicoFim).map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sel-hist-fim" className="text-xs font-semibold text-slate-600">
              Ano final do histórico
            </Label>
            <select
              id="sel-hist-fim"
              value={selecao.historicoFim}
              onChange={(e) => setSel({ historicoFim: Number(e.target.value) })}
              className="w-full h-9 rounded-md border border-input bg-transparent px-3 text-sm"
            >
              {ANOS_DISPONIVEIS.filter(
                (a) => a >= selecao.historicoInicio && a < selecao.anoPlanejamento,
              ).map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sel-empresa" className="text-xs font-semibold text-slate-600">
              Empresa
            </Label>
            <select
              id="sel-empresa"
              value={selecao.empresa}
              onChange={(e) => setSel({ empresa: e.target.value })}
              className="w-full h-9 rounded-md border border-input bg-transparent px-3 text-sm"
            >
              <option value="ALL">Todas as empresas</option>
              {[...new Set(rows.map((r) => r.grupoEconomico).filter(Boolean))]
                .sort((a, b) => a.localeCompare(b, 'pt-BR'))
                .map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sel-versao" className="text-xs font-semibold text-slate-600">
              Versão do planejamento
            </Label>
            <select
              id="sel-versao"
              value={selecao.versao}
              onChange={(e) => setSel({ versao: Number(e.target.value) })}
              className="w-full h-9 rounded-md border border-input bg-transparent px-3 text-sm"
            >
              {[1, 2, 3].map((v) => (
                <option key={v} value={v}>
                  Versão {v}
                  {v === 1 ? ' (vigente)' : ''}
                </option>
              ))}
            </select>
          </div>
        </section>

        {/* ---------------- Navegação por abas (única, só na página) ---------------- */}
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
              Nenhum dado SAP/CRM disponível para o planejamento {selecao.anoPlanejamento}.
            </p>
            <p className="text-xs text-slate-500 max-w-xl mx-auto">
              O módulo deriva a base histórica exclusivamente dos datasets SAP/QLIK já importados no
              CRM. Importe a base de clientes e notas fiscais (Importação PE / Integração SAP) para
              que as metas sejam calculadas — nenhum valor é gerado artificialmente.
            </p>
          </div>
        )}

        {!loading && hasData && tab === 'dashboard' && kpis && (
          <SopDashboardPanel kpis={kpis} rows={filteredRows} selecao={selecao} />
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
          />
        )}

        {!loading && hasData && tab === 'representante' && (
          <SopRepresentantePanel
            selecao={selecao}
            config={config}
            rows={filteredRows}
            loading={loading}
            isAdmin={isAdmin}
          />
        )}

        {!loading && tab === 'parametros' && (
          <SopParametrosPanel
            selecao={selecao}
            isAdmin={isAdmin}
            config={config}
            onConfigChange={setConfigOverride}
          />
        )}

        {/* Trilha de auditoria acessível a gestores/admin (aba Metas por Cliente) */}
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
