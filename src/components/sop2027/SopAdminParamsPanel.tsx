import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Settings2, Save, CheckCircle2, AlertTriangle, RefreshCw } from 'lucide-react'
import { sop2027Service } from '@/services/sop2027_service'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'

interface SopAdminParamsPanelProps {
  isAdmin: boolean
}

const PESOS_DEFAULT = { 2023: 10, 2024: 20, 2025: 30, 2026: 40 }

/** Painel de parametrização dos pesos da média ponderada da meta 2027 (somente admin). */
export function SopAdminParamsPanel({ isAdmin }: SopAdminParamsPanelProps) {
  const { toast } = useToast()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const [pesos, setPesos] = useState<Record<string, number>>(
    PESOS_DEFAULT as unknown as Record<string, number>,
  )

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const cfg = await sop2027Service.getParametros()
        if (!cancelled) {
          setPesos({ ...PESOS_DEFAULT, ...(cfg?.pesosAnuais as unknown as Record<string, number>) })
          setLoaded(true)
        }
      } catch {
        if (!cancelled) setLoaded(true)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [])

  const total = Object.values(pesos).reduce((s, v) => s + (Number(v) || 0), 0)

  const setPeso = (ano: string, raw: string) => {
    const clean = raw.replace(/[^\d]/g, '').slice(0, 3)
    setPesos((p) => ({ ...p, [ano]: clean === '' ? 0 : Number(clean) }))
  }

  const handleSave = async () => {
    if (total !== 100) {
      toast({
        title: 'Soma inválida',
        description: `A soma dos pesos deve ser exatamente 100% (atual: ${total}%).`,
        variant: 'destructive',
      })
      return
    }
    setSaving(true)
    try {
      const cfg = await sop2027Service.salvarParametros({ pesosAnuais: pesos })
      // confirmação por reconsulta
      const recheck = await sop2027Service.getParametros()
      const ok = recheck?.id && recheck.id === cfg?.id
      toast({
        title: ok ? 'Parâmetros salvos' : 'Parâmetros possivelmente salvos',
        description: ok
          ? 'Pesos da média ponderada atualizados e confirmados por reconsulta.'
          : 'Não foi possível confirmar a persistência — reabra o painel para verificar.',
        variant: ok ? 'default' : 'destructive',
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

  return (
    <Card className="border-slate-200 shadow-sm">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2 text-sm font-bold text-[#003A70]">
              <Settings2 className="w-4 h-4" /> Pesos da média ponderada (volume-base)
            </CardTitle>
            <CardDescription className="text-xs">
              A meta 2027 parte de um volume-base = média ponderada do realizado 2023–2026. Os pesos
              abaixo são aplicados a todos os clientes e exigem soma 100%.
            </CardDescription>
          </div>
          {!isAdmin && <Badge variant="outline">somente leitura</Badge>}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-16 rounded-lg" />
            ))}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {['2023', '2024', '2025', '2026'].map((ano) => (
                <div key={ano} className="space-y-1.5">
                  <Label htmlFor={`peso-${ano}`} className="text-xs font-semibold text-slate-700">
                    {ano}
                    {ano === '2026' && (
                      <span className="ml-1 text-[10px] font-normal text-slate-400">
                        (realizado + projetado)
                      </span>
                    )}
                  </Label>
                  <div className="relative">
                    <Input
                      id={`peso-${ano}`}
                      inputMode="numeric"
                      className="pr-8 text-right font-mono h-9"
                      value={String(pesos[ano] ?? 0)}
                      disabled={!isAdmin || saving}
                      onChange={(e) => setPeso(ano, e.target.value)}
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">
                      %
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div
                className={cn(
                  'flex items-center gap-1.5 font-semibold',
                  total === 100 ? 'text-emerald-700' : 'text-red-700',
                )}
              >
                {total === 100 ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5" />
                )}
                Soma dos pesos: {total}%
              </div>
              {!loaded && (
                <span className="flex items-center gap-1 text-slate-400">
                  <RefreshCw className="w-3 h-3 animate-spin" /> usando pesos default (10/20/30/40)
                </span>
              )}
              {isAdmin && (
                <Button
                  size="sm"
                  className="h-8 bg-[#003A70] hover:bg-[#002850] text-white rounded-lg"
                  disabled={total !== 100 || saving}
                  onClick={handleSave}
                >
                  <Save className="w-3.5 h-3.5 mr-1" />
                  {saving ? 'Salvando…' : 'Salvar pesos'}
                </Button>
              )}
            </div>
          </>
        )}
        {errors.length > 0 && <p className="text-xs text-red-700">{errors.join('; ')}</p>}
      </CardContent>
    </Card>
  )
}
