// src/components/gestao-clientes/CoberturaDrillDownSheet.tsx
// FATIA 1a — Drill-down dos cards de Cobertura da Carteira (Gestão de Clientes).
// Abre um Sheet lateral com a LISTA EXATA de clientes que compõem o indicador do card.
// A contagem da lista É o número do card (mesma fonte: customer_management_service) — sem base paralela.
import { useMemo, useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Search,
  ArrowUpDown,
  Download,
  X,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  MessageSquarePlus,
  ClipboardList,
  Target,
  FileText,
  ChevronDown,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { StatusBadge } from './shared/GestaoClientesUiKit'
import { exportarCsvExcel } from './shared/exportarCsvExcel'
import { customerManagementService } from '@/services/customer_management_service'
import type { CustomerManagementItem, ClassificationType } from '@/types/customer_management'
import { toast } from 'sonner'
import { createTask } from '@/services/tasks'
import pb from '@/lib/pocketbase/client'

export type CoberturaDrillDownKey =
  | 'cobertura-geral'
  | 'sem-cobertura'
  | 'estrategicos'
  | 'clientes-ativos'
  | 'em-risco'
  | 'prospects'

interface CoberturaDrillDownSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  drillKey: CoberturaDrillDownKey
  /** Mesma lista pós-RBAC que alimenta os cards — garante conciliação card ↔ drill-down */
  clientes: CustomerManagementItem[]
  /** Título exibido no cabeçalho do sheet (nome completo do indicador) */
  titulo: string
  /** Total do card — conferido contra a lista para conciliação */
  totalCard: number
  onOpenCliente360: (clienteId: string) => void
}

type SortField =
  | 'razaoSocial'
  | 'diasSemContato'
  | 'diasSemCompra'
  | 'faturamento12m'
  | 'toneladas12m'
  | 'classificacao'

const PAGE_SIZE = 10

const CLASS_LABEL: Record<ClassificationType, string> = {
  ESTRATEGICO: 'Estratégico',
  CLIENTE_A: 'Cliente A',
  CLIENTE_B: 'Cliente B',
  CLIENTE_C: 'Cliente C',
  PROSPECT: 'Prospect',
  EM_RISCO: 'Em Risco',
}

/** Seleciona os registros que compõem o indicador — MESMA lógica dos KPIs do serviço.
 * Exportada para que a página calcule o totalCard da MESMA fonte (conciliação card ↔ lista). */
export function selecionarClientes(
  clientes: CustomerManagementItem[],
  drillKey: CoberturaDrillDownKey,
): CustomerManagementItem[] {
  switch (drillKey) {
    case 'cobertura-geral':
      return clientes
    case 'sem-cobertura':
      return clientes.filter((c) => !c.coberto)
    case 'estrategicos':
      return clientes.filter((c) => c.classificacao === 'ESTRATEGICO')
    case 'clientes-ativos':
      return clientes.filter((c) => !c.status.includes('Inativo') && !c.status.includes('Perdido'))
    case 'em-risco':
      return clientes.filter((c) => c.classificacao === 'EM_RISCO')
    case 'prospects':
      return clientes.filter((c) => c.classificacao === 'PROSPECT')
    default:
      return clientes
  }
}

function statusClienteLabel(c: CustomerManagementItem): string {
  if (c.status.includes('Inativo')) return 'Inativo'
  if (c.status.includes('Perdido')) return 'Perdido'
  if (c.status.includes('Sem Compra')) return 'Sem Compra'
  if (c.status.includes('Sem Contato')) return 'Sem Contato'
  if (c.status.includes('Pedido em Carteira')) return 'Pedido em Carteira'
  if (c.status.includes('Faturado')) return 'Faturado'
  return c.status[0] || '—'
}

function riscoVariant(c: CustomerManagementItem): 'default' | 'warning' | 'critical' | 'positive' {
  if (c.alertaCobertura === 'critico' || c.alertaCobertura === 'vencido') return 'critical'
  if (c.alertaCobertura === 'proximo_vencimento') return 'warning'
  if (c.coberto) return 'positive'
  return 'default'
}

function fmtBRL(v: number): string {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
}

export function CoberturaDrillDownSheet({
  open,
  onOpenChange,
  drillKey,
  clientes,
  titulo,
  totalCard,
  onOpenCliente360,
}: CoberturaDrillDownSheetProps) {
  const [busca, setBusca] = useState('')
  const [sortField, setSortField] = useState<SortField>('diasSemContato')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')
  const [filterClass, setFilterClass] = useState<string>('TODAS')
  const [filterVendedor, setFilterVendedor] = useState<string>('TODOS')
  const [page, setPage] = useState(1)
  const [expandedRow, setExpandedRow] = useState<string | null>(null)
  const [criandoTarefa, setCriandoTarefa] = useState<string | null>(null)
  const voltarFocoRef = useRef<HTMLButtonElement | null>(null)
  const navigate = useNavigate()

  // Registros que compõem o indicador — derivados da MESMA lista dos cards
  const registros = useMemo(() => selecionarClientes(clientes, drillKey), [clientes, drillKey])

  // Reset de paginação/busca ao abrir/trocar de indicador
  useEffect(() => {
    if (open) {
      setBusca('')
      setFilterClass('TODAS')
      setFilterVendedor('TODOS')
      setPage(1)
      setExpandedRow(null)
    }
  }, [open, drillKey])

  // Devolve o foco ao botão do card que abriu o sheet (acessibilidade)
  useEffect(() => {
    if (!open) voltarFocoRef.current?.focus()
  }, [open])

  const vendedores = useMemo(
    () => Array.from(new Set(registros.map((c) => c.vendedorNome))).sort(),
    [registros],
  )

  const filtrados = useMemo(() => {
    const t = busca.trim().toLowerCase()
    let out = registros
    if (t) {
      out = out.filter(
        (c) =>
          c.razaoSocial.toLowerCase().includes(t) ||
          c.nomeFantasia.toLowerCase().includes(t) ||
          c.codigo.toLowerCase().includes(t) ||
          c.cnpj.includes(t) ||
          c.vendedorNome.toLowerCase().includes(t) ||
          c.regiao.toLowerCase().includes(t),
      )
    }
    if (filterClass !== 'TODAS') out = out.filter((c) => c.classificacao === filterClass)
    if (filterVendedor !== 'TODOS') out = out.filter((c) => c.vendedorNome === filterVendedor)
    return out
  }, [registros, busca, filterClass, filterVendedor])

  const ordenados = useMemo(() => {
    const arr = [...filtrados]
    arr.sort((a, b) => {
      let cmp = 0
      if (sortField === 'razaoSocial') {
        cmp = a.razaoSocial.localeCompare(b.razaoSocial, 'pt-BR')
      } else if (sortField === 'classificacao') {
        cmp = a.classificacao.localeCompare(b.classificacao)
      } else {
        cmp = (a[sortField] as number) - (b[sortField] as number)
      }
      return sortDir === 'asc' ? cmp : -cmp
    })
    return arr
  }, [filtrados, sortField, sortDir])

  const totalPages = Math.max(1, Math.ceil(ordenados.length / PAGE_SIZE))
  const pageSafe = Math.min(page, totalPages)
  const paginados = ordenados.slice((pageSafe - 1) * PAGE_SIZE, pageSafe * PAGE_SIZE)

  const alternarSort = (f: SortField) => {
    if (sortField === f) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortField(f)
      setSortDir(f === 'razaoSocial' ? 'asc' : 'desc')
    }
    setPage(1)
  }

  const handleExport = () => {
    exportarCsvExcel(
      [
        'Código SAP',
        'Razão Social',
        'Nome Fantasia',
        'CNPJ',
        'Representante',
        'Região',
        'Segmento',
        'Classificação',
        'Última Compra',
        'Último Contato',
        'Dias sem Contato',
        'Dias sem Compra',
        'Faturamento 12m',
        'Toneladas 12m',
        'Status',
        'Alerta Cobertura',
        'Próxima Ação',
      ],
      ordenados.map((c) => [
        c.codigo,
        c.razaoSocial,
        c.nomeFantasia,
        c.cnpj,
        c.vendedorNome,
        c.regiao,
        c.segmento,
        CLASS_LABEL[c.classificacao] || c.classificacao,
        c.ultimaCompraData,
        c.ultimoContatoData,
        c.diasSemContato,
        c.diasSemCompra,
        c.faturamento12m,
        c.toneladas12m,
        statusClienteLabel(c),
        c.alertaCobertura,
        c.proximaAcao || '',
      ]),
      `drilldown_${titulo.toLowerCase().replace(/\s+/g, '-')}`,
    )
  }

  const handleCriarTarefa = async (c: CustomerManagementItem) => {
    setCriandoTarefa(c.id)
    try {
      await createTask({
        account_id: pb.authStore.record?.account_id,
        user_id: pb.authStore.record?.id,
        title: `Contato com ${c.nomeFantasia || c.razaoSocial} — cobrir carteira`,
        description: `Tarefa originada do drill-down de "${titulo}" (Gestão de Clientes & Cobertura).\nCliente: ${c.razaoSocial} (SAP ${c.codigo})\nPróxima ação sugerida: ${c.proximaAcao || 'Recontato comercial dentro da janela de cobertura'}.`,
        status: 'pendente',
        priority: c.alertaCobertura === 'critico' ? 'alta' : 'media',
        customer_id: c.id,
        customer_name: c.razaoSocial,
        source_type: 'RELACIONAMENTO',
        source_id: c.id,
      })
      toast.success('Tarefa criada', {
        description: `${c.nomeFantasia || c.razaoSocial} — acompanhe em Tarefas.`,
      })
    } catch {
      toast.error('Não foi possível criar a tarefa')
    } finally {
      setCriandoTarefa(null)
    }
  }

  const handleCriarOportunidade = (c: CustomerManagementItem) => {
    onOpenChange(false)
    navigate('/crm360/crm', {
      state: {
        novaOportunidadeCliente: {
          id: c.id,
          sapCode: c.codigo,
          razaoSocial: c.razaoSocial,
          nomeFantasia: c.nomeFantasia,
          cnpj: c.cnpj,
        },
      },
    })
  }

  const handleGerarCotacao = (c: CustomerManagementItem) => {
    onOpenChange(false)
    navigate('/crm360/cotacoes/nova', {
      state: {
        clienteId: c.id,
        codigoSap: c.codigo,
        razaoSocial: c.razaoSocial,
        nomeFantasia: c.nomeFantasia,
        cnpj: c.cnpj,
        vendedorNome: c.vendedorNome,
      },
    })
  }

  const handleRegistrarContato = (c: CustomerManagementItem) => {
    const atualizado = customerManagementService.registerCommercialContact(
      c.id,
      'Telefone',
      `Contato rápido registrado via drill-down de "${titulo}"`,
      c.proximaAcao || 'Reagendar follow-up conforme janela de cobertura',
    )
    if (atualizado) {
      toast.success('Contato registrado', {
        description: `${c.nomeFantasia || c.razaoSocial} agora está dentro da janela de cobertura.`,
      })
    } else {
      toast.error('Cliente não encontrado na base de cobertura')
    }
  }

  const totalBadge = registros.length
  const conciliado = totalBadge === totalCard

  void onOpenCliente360

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-3xl lg:max-w-4xl p-0 flex flex-col bg-[#F7F9FC] border-l border-slate-200"
      >
        <SheetHeader className="p-4 sm:p-5 border-b border-slate-200 bg-white shrink-0 space-y-0">
          <div className="flex items-start justify-between gap-3 pr-8">
            <div className="min-w-0">
              <SheetTitle className="font-serif text-base sm:text-lg font-bold text-[#003A70] tracking-tight truncate">
                {titulo}
              </SheetTitle>
              <SheetDescription className="text-xs text-slate-500 mt-0.5">
                Clientes que compõem o indicador · {totalBadge}{' '}
                {totalBadge === 1 ? 'registro' : 'registros'}
                {!conciliado && (
                  <span className="text-amber-700 font-semibold">
                    {' '}
                    · difere do card ({totalCard})
                  </span>
                )}
              </SheetDescription>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                ref={voltarFocoRef}
                variant="outline"
                size="sm"
                onClick={handleExport}
                className="h-8 text-xs rounded-xl gap-1.5 border-slate-200 bg-white text-[#003A70] hover:bg-[#EBF3FA]"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Exportar Excel</span>
              </Button>
            </div>
          </div>
        </SheetHeader>

        {/* Barra de busca, filtros e ordenação */}
        <div className="p-3 sm:p-4 bg-white border-b border-slate-200 space-y-2.5 shrink-0">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <Input
                value={busca}
                onChange={(e) => {
                  setBusca(e.target.value)
                  setPage(1)
                }}
                placeholder="Buscar por razão social, SAP, CNPJ, vendedor, região..."
                className="h-9 pl-9 pr-8 bg-white border-slate-200 text-xs rounded-xl"
                aria-label="Buscar clientes no desdobramento"
              />
              {busca && (
                <button
                  type="button"
                  aria-label="Limpar busca"
                  onClick={() => {
                    setBusca('')
                    setPage(1)
                  }}
                  className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <Select
              value={filterClass}
              onValueChange={(v) => {
                setFilterClass(v)
                setPage(1)
              }}
            >
              <SelectTrigger className="h-9 w-full sm:w-44 text-xs rounded-xl bg-white border-slate-200">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="TODAS">Todas as classificações</SelectItem>
                {(Object.keys(CLASS_LABEL) as ClassificationType[]).map((k) => (
                  <SelectItem key={k} value={k}>
                    {CLASS_LABEL[k]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={filterVendedor}
              onValueChange={(v) => {
                setFilterVendedor(v)
                setPage(1)
              }}
            >
              <SelectTrigger className="h-9 w-full sm:w-48 text-xs rounded-xl bg-white border-slate-200">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="TODOS">Todos os vendedores</SelectItem>
                {vendedores.map((v) => (
                  <SelectItem key={v} value={v}>
                    {v}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={`${sortField}:${sortDir}`}
              onValueChange={(v) => {
                const [f, d] = v.split(':')
                setSortField(f as SortField)
                setSortDir(d as 'asc' | 'desc')
                setPage(1)
              }}
            >
              <SelectTrigger className="h-9 w-full sm:w-52 text-xs rounded-xl bg-white border-slate-200 gap-1.5">
                <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="diasSemContato:desc">Mais dias sem contato</SelectItem>
                <SelectItem value="diasSemContato:asc">Menos dias sem contato</SelectItem>
                <SelectItem value="diasSemCompra:desc">Mais dias sem compra</SelectItem>
                <SelectItem value="faturamento12m:desc">Maior faturamento 12m</SelectItem>
                <SelectItem value="toneladas12m:desc">Maior volume 12m (t)</SelectItem>
                <SelectItem value="razaoSocial:asc">Razão social (A–Z)</SelectItem>
                <SelectItem value="classificacao:asc">Classificação</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <p className="text-[11px] text-slate-500">
            Exibindo <strong className="text-slate-700">{ordenados.length}</strong> de{' '}
            {registros.length} registros · fonte: Cobertura da Carteira (mesma base dos cards)
          </p>
        </div>

        {/* Lista paginada */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2">
          {paginados.length === 0 && (
            <div className="p-8 text-center bg-white rounded-2xl border border-dashed border-slate-200">
              <p className="text-xs font-bold text-slate-800">Nenhum cliente encontrado</p>
              <p className="text-[11px] text-slate-500 mt-1">
                Ajuste a busca ou os filtros do desdobramento.
              </p>
            </div>
          )}
          {paginados.map((c) => {
            const expandido = expandedRow === c.id
            return (
              <div
                key={c.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden"
              >
                <div className="p-3 sm:p-3.5 flex flex-col lg:flex-row lg:items-center gap-3">
                  {/* Identificação */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-slate-900 truncate max-w-full">
                        {c.nomeFantasia || c.razaoSocial}
                      </span>
                      <StatusBadge
                        label={CLASS_LABEL[c.classificacao] || c.classificacao}
                        variant={c.classificacao === 'EM_RISCO' ? 'warning' : 'default'}
                      />
                      <StatusBadge label={statusClienteLabel(c)} variant={riscoVariant(c)} />
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      SAP <span className="font-mono font-semibold">{c.codigo}</span> · CNPJ{' '}
                      <span className="font-mono">{c.cnpj}</span> · {c.regiao} · {c.segmento}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {c.razaoSocial !== c.nomeFantasia ? `${c.razaoSocial} · ` : ''}
                      Vendedor: {c.vendedorNome}
                    </p>
                  </div>

                  {/* Indicadores numéricos */}
                  <div className="grid grid-cols-4 gap-2 lg:gap-3 shrink-0 text-center">
                    <div>
                      <p className="text-[10px] text-slate-400 font-bold uppercase">s/ contato</p>
                      <p
                        className={cn(
                          'text-sm font-bold font-mono',
                          c.diasSemContato > c.frequenciaEsperadaDias
                            ? 'text-red-700'
                            : 'text-slate-800',
                        )}
                      >
                        {c.diasSemContato}d
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-400 font-bold uppercase">s/ compra</p>
                      <p className="text-sm font-bold font-mono text-slate-800">
                        {c.diasSemCompra}d
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-400 font-bold uppercase">Fat. 12m</p>
                      <p className="text-sm font-bold font-mono text-slate-800">
                        {fmtBRL(c.faturamento12m)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-400 font-bold uppercase">Volume 12m</p>
                      <p className="text-sm font-bold font-mono text-slate-800">
                        {c.toneladas12m.toLocaleString('pt-BR')} t
                      </p>
                    </div>
                  </div>

                  {/* Ações rápidas */}
                  <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onOpenCliente360(c.id)}
                      title="Abrir Cliente 360º"
                      className="h-7 px-2 text-[11px] rounded-lg border-slate-200 bg-white text-[#003A70] hover:bg-[#EBF3FA] gap-1"
                    >
                      <ExternalLink className="w-3 h-3" />
                      360º
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleRegistrarContato(c)}
                      title="Registrar contato"
                      className="h-7 px-2 text-[11px] rounded-lg border-slate-200 bg-white text-emerald-700 hover:bg-emerald-50 gap-1"
                    >
                      <MessageSquarePlus className="w-3 h-3" />
                      Contato
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleCriarTarefa(c)}
                      disabled={criandoTarefa === c.id}
                      title="Criar tarefa"
                      className="h-7 px-2 text-[11px] rounded-lg border-slate-200 bg-white text-[#003A70] hover:bg-[#EBF3FA] gap-1"
                    >
                      <ClipboardList className="w-3 h-3" />
                      Tarefa
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleCriarOportunidade(c)}
                      title="Criar oportunidade"
                      className="h-7 px-2 text-[11px] rounded-lg border-slate-200 bg-white text-[#003A70] hover:bg-[#EBF3FA] gap-1"
                    >
                      <Target className="w-3 h-3" />
                      Oport.
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleGerarCotacao(c)}
                      title="Gerar cotação"
                      className="h-7 px-2 text-[11px] rounded-lg border-slate-200 bg-white text-[#003A70] hover:bg-[#EBF3FA] gap-1"
                    >
                      <FileText className="w-3 h-3" />
                      Cotação
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setExpandedRow(expandido ? null : c.id)}
                      aria-expanded={expandido}
                      title={expandido ? 'Recolher detalhes' : 'Ver detalhes'}
                      className="h-7 w-7 p-0 rounded-lg text-slate-500 hover:text-[#003A70]"
                    >
                      <ChevronDown
                        className={cn(
                          'w-3.5 h-3.5 transition-transform',
                          expandido && 'rotate-180',
                        )}
                      />
                    </Button>
                  </div>
                </div>

                {/* Linha expandida: metadados completos (sem inventar campo — só o que o serviço expõe) */}
                {expandido && (
                  <div className="px-3 sm:px-3.5 pb-3.5 pt-1 border-t border-slate-100 bg-slate-50/60 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2 text-[11px]">
                    <div>
                      <p className="text-slate-400 font-bold uppercase text-[10px]">
                        Última compra
                      </p>
                      <p className="text-slate-700 font-semibold">
                        {c.ultimaCompraData} ({c.diasSemCompra}d)
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400 font-bold uppercase text-[10px]">
                        Último contato
                      </p>
                      <p className="text-slate-700 font-semibold">
                        {c.ultimoContatoData} · {c.ultimoContatoCanal} ({c.diasSemContato}d)
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400 font-bold uppercase text-[10px]">
                        Janela de cobertura
                      </p>
                      <p className="text-slate-700 font-semibold">
                        {c.frequenciaEsperadaDias}d ·{' '}
                        {c.coberturaVencidaDias > 0
                          ? `vencida ${c.coberturaVencidaDias}d`
                          : 'em dia'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400 font-bold uppercase text-[10px]">Próxima ação</p>
                      <p className="text-slate-700 font-semibold">{c.proximaAcao || '—'}</p>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {/* Paginação */}
        {totalPages > 1 && (
          <div className="p-3 border-t border-slate-200 bg-white flex items-center justify-between shrink-0">
            <p className="text-[11px] text-slate-500">
              Página {pageSafe} de {totalPages}
            </p>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={pageSafe <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-8 rounded-xl border-slate-200 bg-white text-slate-700"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Anterior
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={pageSafe >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-8 rounded-xl border-slate-200 bg-white text-slate-700"
              >
                Próxima
                <ChevronRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
