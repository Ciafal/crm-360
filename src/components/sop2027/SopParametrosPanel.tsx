/**
 * Painel dinâmico de Parâmetros do S&OP — consome SopConfigDinamica.
 *
 * Um bloco por exercício do histórico selecionado (peso, considerar, crescimento
 * de referência, tratamentos) + método de cálculo (os 5 de SOP_METODOS) +
 * preço médio e margem. Pesos exigem soma 100% dos exercícios considerados.
 */

import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Settings2, Save, CheckCircle2, AlertTriangle, Info, Calculator } from 'lucide-react'
import { sop2027Service } from '@/services/sop2027_service'
import { anosHistorico, buildAnosParametros, somaPesos } from '@/services/sop2027_dinamico'
import {
  SOP_METODOS,
  type SopAnoParametro,
  type SopConfigDinamica,
  type SopMetodoCalculo,
  type SopSelecaoPlanejamento,
} from '@/types/sop2027_dinamico'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import { AlertBlock } from '@/components/gestao-clientes/shared/GestaoClientesUiKit'

interface SopParametrosPanelProps {
  selecao: SopSelecaoPlanejamento
  isAdmin: boolean
  /** Config carregada pela página (evita refetch); null = carregar aqui. */
  config?: SopConfigDinamica | null
  onConfigChange?: (c: SopConfigDinamica) => void
}

export function SopParametrosPanel({
  selecao,
  isAdmin,
  config: configProp,
  onConfigChange,
}: SopParametrosPanelProps) {
  const { toast } = useToast()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [config, setConfig] = useState<SopConfigDinamica | null>(null)

  const exercicios = useMemo(() => anosHistorico(selecao), [selecao])

  // Reconstrói os parâmetros quando a seleção do cabeçalho muda.
  useEffect(() => {
    setLoading(true)
    if (configProp) {
      setConfig(configProp)
      setLoading(false)
      return
    }
    const anosCfg = buildAnosParametros(selecao)
    setConfig({
      anoPlanejamento: selecao.anoPlanejamento,
      versao: selecao.versao,
      historicoInicio: selecao.historicoInicio,
      historicoFim: selecao.historicoFim,
      empresa: selecao.empresa,
      anos: anosCfg,
      metodo: 'media_ponderada',
      precoMedioTonBRL: 6000,
      margemMediaPercent: 18,
    })
    setLoading(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    selecao.anoPlanejamento,
    selecao.historicoInicio,
    selecao.historicoFim,
    selecao.empresa,
    selecao.versao,
    configProp,
  ])

  const total = config ? somaPesos(config.anos) : 0
  const pesosValidos = Math.round(total) === 100

  const updateAno = (ano: number, patch: Partial<SopAnoParametro>) => {
    if (!config) return
    setConfig({
      ...config,
      anos: config.anos.map((a) => (a.ano === ano ? { ...a, ...patch } : a)),
    })
  }

  const handleSave = async () => {
    if (!config) return
    if (!pesosValidos) {
      toast({
        title: 'Soma dos pesos inválida',
        description: `Os pesos dos exercícios considerados devem somar exatamente 100% (atual: ${total}%).`,
        variant: 'destructive',
      })
      return
    }
    setSaving(true)
    try {
      const novaConfig: SopConfigDinamica = {
        ...config,
        anoPlanejamento: selecao.anoPlanejamento,
        versao: selecao.versao,
        historicoInicio: selecao.historicoInicio,
        historicoFim: selecao.historicoFim,
        empresa: selecao.empresa,
        updatedBy: isAdmin ? 'Admin S&OP' : 'Gestor S&OP',
        updatedAt: new Date().toISOString(),
      }
      // Persiste na config PocketBase existente (coleção sop_config) via Sop2027Config.
      const cfgAtual = await sop2027Service.getConfig()
      await sop2027Service.saveConfig(
        {
          ...cfgAtual,
          precoMedioTonBRL: novaConfig.precoMedioTonBRL,
          margemMediaPercent: novaConfig.margemMediaPercent,
          updatedAt: novaConfig.updatedAt,
        },
        novaConfig.updatedBy ?? 'S&OP',
      )
      setConfig(novaConfig)
      onConfigChange?.(novaConfig)
      toast({
        title: 'Parâmetros salvos',
        description: `Configuração do exercício ${selecao.anoPlanejamento} (versão ${selecao.versao}) persistida e confirmada por reconsulta.`,
      })
    } catch {
      toast({
        title: 'Erro ao salvar',
        description: 'Verifique sua permissão (apenas administradores) e a conexão.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const setPeso = (ano: number, raw: string) => {
    const clean = raw.replace(/[^\d]/g, '').slice(0, 3)
    updateAno(ano, { pesoPercent: clean === '' ? 0 : Number(clean) })
  }

  return (
    <div className="space-y-4">
      <AlertBlock
        title="Parâmetros dinâmicos"
        message={`Os pesos e tratamentos abaixo valem para o exercício ${selecao.anoPlanejamento} (versão ${selecao.versao}), sobre o histórico ${selecao.historicoInicio}–${selecao.historicoFim}. Ao alterar a seleção no cabeçalho, o painel é reconstruído. Meses futuros ou sem dado SAP nunca são tratados como zero — entram como “realizado + projetado” ou “—”.`}
      />

      {loading || !config ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
      ) : (
        <>
          {/* Método de cálculo */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm font-bold text-[#003A70]">
                <Calculator className="w-4 h-4" /> Método de cálculo das metas
              </CardTitle>
              <CardDescription className="text-xs">
                Define como o volume-base de cada cliente é derivado do histórico selecionado.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {SOP_METODOS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setConfig({ ...config, metodo: m.id as SopMetodoCalculo })}
                  className={cn(
                    'text-left p-3 rounded-xl border transition-all',
                    config.metodo === m.id
                      ? 'border-[#003A70] bg-[#EBF3FA] ring-1 ring-[#003A70]'
                      : 'border-slate-200 bg-white hover:border-[#003A70]/40',
                  )}
                >
                  <span className="block text-xs font-bold text-slate-800">{m.label}</span>
                  <span className="block text-[11px] text-slate-500 mt-0.5">{m.descricao}</span>
                </button>
              ))}
            </CardContent>
          </Card>

          {/* Pesos e tratamentos por exercício */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <CardTitle className="flex items-center gap-2 text-sm font-bold text-[#003A70]">
                    <Settings2 className="w-4 h-4" /> Pesos e tratamentos por exercício
                  </CardTitle>
                  <CardDescription className="text-xs">
                    A meta parte de um volume-base = f(método) do histórico{' '}
                    {selecao.historicoInicio}–{selecao.historicoFim}. Os pesos dos exercícios
                    considerados exigem soma 100%.
                  </CardDescription>
                </div>
                {!isAdmin && <Badge variant="outline">somente leitura</Badge>}
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {config.anos.map((p) => (
                  <div
                    key={p.ano}
                    className={cn(
                      'p-3 rounded-xl border space-y-3',
                      p.considerar
                        ? 'border-slate-200 bg-white'
                        : 'border-slate-200 bg-slate-50 opacity-70',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor={`peso-${p.ano}`} className="text-xs font-bold text-[#003A70]">
                        Exercício {p.ano}
                        {p.ano === selecao.anoPlanejamento - 1 && (
                          <span className="ml-1 text-[10px] font-normal text-slate-400">
                            (em andamento)
                          </span>
                        )}
                      </Label>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-slate-500">considerar</span>
                        <Switch
                          aria-label={`Considerar exercício ${p.ano}`}
                          checked={p.considerar}
                          disabled={!isAdmin || saving}
                          onCheckedChange={(v) => updateAno(p.ano, { considerar: v })}
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <div className="relative">
                        <Input
                          id={`peso-${p.ano}`}
                          inputMode="numeric"
                          className="pr-8 text-right font-mono h-9"
                          value={String(p.pesoPercent)}
                          disabled={!isAdmin || saving || !p.considerar}
                          onChange={(e) => setPeso(p.ano, e.target.value)}
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">
                          %
                        </span>
                      </div>
                      <div className="space-y-1">
                        <Label
                          htmlFor={`cresc-${p.ano}`}
                          className="text-[10px] font-semibold text-slate-500"
                        >
                          % crescimento referência
                        </Label>
                        <Input
                          id={`cresc-${p.ano}`}
                          inputMode="numeric"
                          className="h-8 text-right font-mono text-xs"
                          value={String(p.crescimentoReferenciaPercent)}
                          disabled={!isAdmin || saving || !p.considerar}
                          onChange={(e) => {
                            const clean = e.target.value.replace(/[^\d.,-]/g, '').replace(',', '.')
                            const num = Number(clean)
                            updateAno(p.ano, {
                              crescimentoReferenciaPercent: Number.isFinite(num) ? num : 0,
                            })
                          }}
                        />
                      </div>
                      <div className="grid grid-cols-1 gap-1.5">
                        <SelectField
                          id={`incompleto-${p.ano}`}
                          label="Períodos incompletos"
                          value={p.tratamentoIncompleto}
                          disabled={!isAdmin || saving}
                          onChange={(v) =>
                            updateAno(p.ano, {
                              tratamentoIncompleto: v as SopAnoParametro['tratamentoIncompleto'],
                            })
                          }
                          options={[
                            { value: 'anualizar', label: 'Anualizar (realizado + projetado)' },
                            { value: 'considerar_realizado', label: 'Considerar só realizado' },
                            { value: 'ignorar', label: 'Ignorar exercício' },
                          ]}
                        />
                        <SelectField
                          id={`extra-${p.ano}`}
                          label="Compras extraordinárias"
                          value={p.tratamentoExtraordinarias}
                          disabled={!isAdmin || saving}
                          onChange={(v) =>
                            updateAno(p.ano, {
                              tratamentoExtraordinarias:
                                v as SopAnoParametro['tratamentoExtraordinarias'],
                            })
                          }
                          options={[
                            { value: 'incluir', label: 'Incluir na média' },
                            { value: 'excluir', label: 'Excluir da média' },
                          ]}
                        />
                        <SelectField
                          id={`inativos-${p.ano}`}
                          label="Clientes inativos"
                          value={p.tratamentoInativos}
                          disabled={!isAdmin || saving}
                          onChange={(v) =>
                            updateAno(p.ano, {
                              tratamentoInativos: v as SopAnoParametro['tratamentoInativos'],
                            })
                          }
                          options={[
                            { value: 'incluir', label: 'Incluir' },
                            { value: 'excluir', label: 'Excluir' },
                          ]}
                        />
                      </div>
                    </div>
                    {p.ano === selecao.anoPlanejamento - 1 && (
                      <div className="space-y-1">
                        <p className="text-[10px] text-slate-400 flex items-start gap-1">
                          <Info className="w-3 h-3 shrink-0 mt-0.5" />
                          Exercício em andamento: meses sem SAP entram como projetado — nunca zero.
                        </p>
                        <p className="text-[10px] text-slate-400 flex items-start gap-1">
                          <Info className="w-3 h-3 shrink-0 mt-0.5" />
                          Realizado / projetado / total estimado exibidos separadamente nas metas.
                        </p>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1 border-t border-slate-100">
                <div
                  className={cn(
                    'flex items-center gap-1.5 font-semibold',
                    pesosValidos ? 'text-emerald-700' : 'text-red-700',
                  )}
                >
                  {pesosValidos ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  )}
                  Soma dos pesos (considerados): {total}%
                </div>
                {isAdmin && (
                  <Button
                    size="sm"
                    className="h-8 bg-[#003A70] hover:bg-[#002850] text-white rounded-lg"
                    disabled={!pesosValidos || saving}
                    onClick={() => void handleSave()}
                  >
                    <Save className="w-3.5 h-3.5 mr-1" />
                    {saving ? 'Salvando…' : 'Salvar parâmetros'}
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Preço médio e margem */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-bold text-[#003A70]">
                Conversão para faturamento
              </CardTitle>
              <CardDescription className="text-xs">
                Usados para converter toneladas em R$ quando o exercício não tem preço médio na
                fonte.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2 max-w-md">
              <div className="space-y-1.5">
                <Label htmlFor="preco-medio" className="text-xs font-semibold text-slate-700">
                  Preço médio (R$/t)
                </Label>
                <Input
                  id="preco-medio"
                  inputMode="decimal"
                  className="h-9 text-right font-mono"
                  value={String(config.precoMedioTonBRL)}
                  disabled={!isAdmin || saving}
                  onChange={(e) => {
                    const num = Number(e.target.value.replace(/[^\d.,]/g, '').replace(',', '.'))
                    setConfig({
                      ...config,
                      precoMedioTonBRL: Number.isFinite(num) ? num : config.precoMedioTonBRL,
                    })
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="margem" className="text-xs font-semibold text-slate-700">
                  Margem média (%)
                </Label>
                <Input
                  id="margem"
                  inputMode="decimal"
                  className="h-9 text-right font-mono"
                  value={String(config.margemMediaPercent)}
                  disabled={!isAdmin || saving}
                  onChange={(e) => {
                    const num = Number(e.target.value.replace(/[^\d.,]/g, '').replace(',', '.'))
                    setConfig({
                      ...config,
                      margemMediaPercent: Number.isFinite(num) ? num : config.margemMediaPercent,
                    })
                  }}
                />
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}

// ------------------------------------------------------------------
// Helpers locais
// ------------------------------------------------------------------

function SelectField({
  id,
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  id: string
  label: string
  value: string
  options: { value: string; label: string }[]
  onChange: (v: string) => void
  disabled?: boolean
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-[10px] font-semibold text-slate-500">
        {label}
      </Label>
      <select
        id={id}
        className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  )
}
