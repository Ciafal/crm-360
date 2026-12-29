// src/pages/ReservasNovaReserva.tsx
// Nova Reserva (equivalente MB21) — fatia 1.
// Requisitante vem do usuário autenticado; tipo de movimento vem de parametrização;
// tabela de itens editável (adicionar/excluir/duplicar); pesquisa de materiais em Dialog
// com estoque disponível e status verde/amarelo/vermelho (alerta, não bloqueio).
// Salvar rascunho (RASCUNHO) ou enviar como reserva final (AGUARDANDO_INTEGRACAO_SAP, sem nº SAP).

import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/hooks/use-auth'
import { useToast } from '@/hooks/use-toast'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Copy, Loader2, Plus, Save, Search, Send, Trash2, TriangleAlert } from 'lucide-react'
import {
  reservasService,
  calcularEstoqueDisponivel,
  classificarEstoque,
  SAP_INTEGRACAO_PENDENTE_MSG,
} from '@/services/reservas_service'
import type { ReservaCabecalhoEntrada } from '@/services/reservas_service'
import type {
  CatalogoMaterial,
  ReservaItem,
  ReservasParametros,
  ReservaPrioridade,
} from '@/types/reservas'

const PRIORIDADES: ReservaPrioridade[] = ['BAIXA', 'NORMAL', 'ALTA', 'URGENTE']

const LABELS_PRIORIDADE: Record<ReservaPrioridade, string> = {
  BAIXA: 'Baixa',
  NORMAL: 'Normal',
  ALTA: 'Alta',
  URGENTE: 'Urgente',
}

function novoItem(dataNecessidade: string): Omit<ReservaItem, 'id' | 'reservaId'> {
  return {
    numeroItem: 0,
    materialCodigo: '',
    materialDescricao: '',
    unidade: '',
    quantidade: 1,
    quantidadeAtendida: 0,
    deposito: '',
    dataNecessidade,
    centroCusto: '',
    destinatario: '',
    observacao: '',
  }
}

export default function ReservasNovaReserva() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const { user } = useAuth()

  const [parametros, setParametros] = useState<ReservasParametros | null>(null)
  const [catalogo, setCatalogo] = useState<CatalogoMaterial[]>([])
  const [itens, setItens] = useState<Array<Omit<ReservaItem, 'id' | 'reservaId'>>>([])
  const [salvando, setSalvando] = useState(false)
  const [erros, setErros] = useState<string[]>([])
  const [pesquisaAberta, setPesquisaAberta] = useState(false)
  const [itemAlvo, setItemAlvo] = useState<number | null>(null)
  const [termo, setTermo] = useState('')

  // Cabeçalho
  const [empresa, setEmpresa] = useState('')
  const [centro, setCentro] = useState('')
  const [dataNecessidade, setDataNecessidade] = useState('')
  const [tipoMovimento, setTipoMovimento] = useState('')
  const [centroCusto, setCentroCusto] = useState('')
  const [ordem, setOrdem] = useState('')
  const [justificativa, setJustificativa] = useState('')
  const [prioridade, setPrioridade] = useState<ReservaPrioridade>('NORMAL')
  const [observacoes, setObservacoes] = useState('')
  const materialInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    async function carregar() {
      const [p, cat] = await Promise.all([
        reservasService.getParametros(),
        reservasService.getCatalogo(),
      ])
      setParametros(p)
      setCatalogo(cat)
      setEmpresa(p.empresaPadrao)
      if (p.centros.length) setCentro(p.centros[0].codigo)
      if (p.depositos.length) setDepositoPadraoNosItens(p.depositos[0].codigo)
      if (p.tiposMovimento.length)
        setTipoMovimento(`${p.tiposMovimento[0].codigo} - ${p.tiposMovimento[0].descricao}`)
    }
    carregar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function setDepositoPadraoNosItens(codigo: string) {
    setItens((prev) => prev.map((i) => (i.deposito ? i : { ...i, deposito: codigo })))
  }

  const requisitante = useMemo(
    () =>
      reservasService.montarRequisitante({
        id: user?.id,
        name: (user as any)?.name || (user as any)?.email || '',
        department: (user as any)?.department || (user as any)?.departamento || '',
        cost_center: (user as any)?.cost_center || (user as any)?.centro_custo || '',
      }),
    [user],
  )

  function adicionarItem() {
    setItens((prev) => [...prev, novoItem(dataNecessidade)])
  }

  function duplicarItem(idx: number) {
    setItens((prev) => {
      const copia = [...prev]
      copia.splice(idx + 1, 0, { ...prev[idx] })
      return copia
    })
  }

  function excluirItem(idx: number) {
    setItens((prev) => prev.filter((_, i) => i !== idx))
  }

  function atualizarItem(
    idx: number,
    campo: keyof Omit<ReservaItem, 'id' | 'reservaId'>,
    valor: unknown,
  ) {
    setItens((prev) => prev.map((it, i) => (i === idx ? { ...it, [campo]: valor } : it)))
  }

  function escolherMaterial(mat: CatalogoMaterial) {
    if (itemAlvo !== null) {
      atualizarItem(itemAlvo, 'materialCodigo', mat.codigo)
      atualizarItem(itemAlvo, 'materialDescricao', mat.descricao)
      atualizarItem(itemAlvo, 'unidade', mat.unidade)
      if (!itens[itemAlvo]?.deposito && parametros?.depositos.length) {
        atualizarItem(itemAlvo, 'deposito', parametros.depositos[0].codigo)
      }
    }
    setPesquisaAberta(false)
    setItemAlvo(null)
  }

  function materialDeItem(
    item: Omit<ReservaItem, 'id' | 'reservaId'>,
  ): CatalogoMaterial | undefined {
    return catalogo.find((m) => m.codigo === item.materialCodigo)
  }

  async function salvar(final: boolean) {
    const cabecalho: ReservaCabecalhoEntrada = {
      status: 'RASCUNHO',
      prioridade,
      requisitanteId: requisitante.requisitanteId,
      requisitanteNome: requisitante.requisitanteNome,
      requisitanteDepartamento: requisitante.requisitanteDepartamento,
      criadoPorId: user?.id || '',
      criadoPorNome: (user as any)?.name || (user as any)?.email || '',
      empresa,
      centro,
      deposito: '',
      centroCusto,
      ordem,
      tipoMovimento,
      dataSolicitacao: new Date().toISOString().slice(0, 10),
      dataNecessidade,
      justificativa,
      observacoes,
      integracaoSapStatus: 'PENDENTE' as const,
      integracaoSapMensagem: final ? SAP_INTEGRACAO_PENDENTE_MSG : '',
    }
    const errosValid = reservasService.validar(cabecalho, itens, final)
    setErros(errosValid)
    if (errosValid.length) {
      toast({
        title: final ? 'Não foi possível enviar a reserva' : 'Não foi possível salvar o rascunho',
        description: errosValid[0],
        variant: 'destructive',
      })
      return
    }
    setSalvando(true)
    try {
      const resultado = await reservasService.salvarReserva({
        cabecalho,
        itens,
        final,
        usuario: { id: user?.id, name: (user as any)?.name || (user as any)?.email || '' },
      })
      if (resultado.ok) {
        toast({
          title: final ? 'Reserva enviada' : 'Rascunho salvo',
          description: final
            ? `Reserva ${resultado.numeroHub} criada com identificação interna do HUB (integração SAP pendente).`
            : `Rascunho ${resultado.numeroHub} salvo.`,
        })
        navigate('/crm360/suprimentos/reservas/minhas')
      } else {
        setErros(resultado.erros || [])
        toast({
          title: 'Erro ao salvar',
          description: resultado.erros?.[0],
          variant: 'destructive',
        })
      }
    } catch (e: any) {
      toast({
        title: 'Erro ao salvar',
        description: e?.message || 'Erro inesperado.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const materiaisFiltrados = useMemo(() => {
    const t = termo.trim().toLowerCase()
    if (!t) return catalogo.slice(0, 50)
    return catalogo
      .filter((m) => m.codigo.toLowerCase().includes(t) || m.descricao.toLowerCase().includes(t))
      .slice(0, 50)
  }, [catalogo, termo])

  if (!user) {
    return (
      <Alert variant="destructive">
        <TriangleAlert className="h-4 w-4" />
        <AlertTitle>Sessão expirada</AlertTitle>
        <AlertDescription>Faça login novamente para criar uma reserva.</AlertDescription>
      </Alert>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Nova Reserva de Materiais</h1>
          <p className="text-sm text-muted-foreground">
            Equivalente à MB21 — criação de reserva. Integração SAP pendente: a reserva recebe
            identificação interna do HUB (prefixo HUB-).
          </p>
        </div>
        <Badge variant="outline">Catálogo local do HUB</Badge>
      </div>

      <Alert variant="destructive">
        <TriangleAlert className="h-4 w-4" />
        <AlertTitle>Integração SAP pendente</AlertTitle>
        <AlertDescription>{SAP_INTEGRACAO_PENDENTE_MSG}</AlertDescription>
      </Alert>

      {/* Dados do requisitante (do usuário autenticado) */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Dados do requisitante</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="req-nome">Requisitante</Label>
            <Input id="req-nome" value={requisitante.requisitanteNome} readOnly />
          </div>
          <div className="space-y-1">
            <Label htmlFor="req-dep">Departamento</Label>
            <Input id="req-dep" value={requisitante.requisitanteDepartamento || '—'} readOnly />
          </div>
          <div className="space-y-1">
            <Label>Data de solicitação</Label>
            <Input value={new Date().toLocaleDateString('pt-BR')} readOnly />
          </div>
        </CardContent>
      </Card>

      {/* Cabeçalho */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Cabeçalho</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <Label htmlFor="cab-empresa">Empresa</Label>
            <Input id="cab-empresa" value={empresa} onChange={(e) => setEmpresa(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cab-centro">Centro</Label>
            <Select value={centro} onValueChange={setCentro}>
              <SelectTrigger id="cab-centro">
                <SelectValue placeholder="Selecione o centro" />
              </SelectTrigger>
              <SelectContent>
                {parametros?.centros.map((c) => (
                  <SelectItem key={c.codigo} value={c.codigo}>
                    {c.codigo} — {c.descricao}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="cab-necess">Data de necessidade</Label>
            <Input
              id="cab-necess"
              type="date"
              value={dataNecessidade}
              onChange={(e) => setDataNecessidade(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cab-tipo">Tipo de movimento</Label>
            <Select value={tipoMovimento} onValueChange={setTipoMovimento}>
              <SelectTrigger id="cab-tipo">
                <SelectValue placeholder="Selecione" />
              </SelectTrigger>
              <SelectContent>
                {parametros?.tiposMovimento.map((t) => (
                  <SelectItem key={t.codigo} value={`${t.codigo} - ${t.descricao}`}>
                    {t.codigo} — {t.descricao}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="cab-cc">Centro de custo</Label>
            <Input
              id="cab-cc"
              value={centroCusto}
              onChange={(e) => setCentroCusto(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cab-ordem">Ordem</Label>
            <Input id="cab-ordem" value={ordem} onChange={(e) => setOrdem(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cab-prio">Prioridade</Label>
            <Select value={prioridade} onValueChange={(v) => setPrioridade(v as ReservaPrioridade)}>
              <SelectTrigger id="cab-prio">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRIORIDADES.map((p) => (
                  <SelectItem key={p} value={p}>
                    {LABELS_PRIORIDADE[p]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1 sm:col-span-2 lg:col-span-4">
            <Label htmlFor="cab-just">
              Justificativa{' '}
              {erros.some((e) => e.includes('justificativa')) ? '(obrigatória p/ envio final)' : ''}
            </Label>
            <Textarea
              id="cab-just"
              value={justificativa}
              onChange={(e) => setJustificativa(e.target.value)}
              rows={2}
            />
          </div>
          <div className="space-y-1 sm:col-span-2 lg:col-span-4">
            <Label htmlFor="cab-obs">Observações</Label>
            <Textarea
              id="cab-obs"
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              rows={2}
            />
          </div>
        </CardContent>
      </Card>

      {/* Itens */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Itens da reserva</CardTitle>
          <Button type="button" size="sm" onClick={adicionarItem}>
            <Plus className="mr-1 h-4 w-4" /> Adicionar item
          </Button>
        </CardHeader>
        <CardContent>
          {itens.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Nenhum item adicionado. Clique em “Adicionar item” para começar.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12">Item</TableHead>
                    <TableHead className="min-w-56">Material</TableHead>
                    <TableHead className="w-20">Un.</TableHead>
                    <TableHead className="w-24">Qtd.</TableHead>
                    <TableHead className="w-28">Depósito</TableHead>
                    <TableHead className="w-36">Data neces.</TableHead>
                    <TableHead className="w-28">C. custo</TableHead>
                    <TableHead className="w-32">Destinatário</TableHead>
                    <TableHead className="min-w-32">Observação</TableHead>
                    <TableHead className="w-24">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {itens.map((it, idx) => {
                    const mat = materialDeItem(it)
                    const saldo = calcularEstoqueDisponivel(mat || null, it.deposito || undefined)
                    const cls = classificarEstoque(saldo)
                    return (
                      <TableRow key={idx}>
                        <TableCell className="tabular-nums">{(idx + 1) * 10}</TableCell>
                        <TableCell>
                          <button
                            type="button"
                            className="flex w-full items-center gap-2 rounded border px-2 py-1 text-left text-sm hover:bg-accent"
                            onClick={() => {
                              setItemAlvo(idx)
                              setPesquisaAberta(true)
                              setTimeout(() => materialInputRef.current?.focus(), 50)
                            }}
                          >
                            <Search className="h-3 w-3 shrink-0 text-muted-foreground" />
                            {it.materialCodigo
                              ? `${it.materialCodigo} — ${it.materialDescricao}`
                              : 'Pesquisar material…'}
                          </button>
                          {it.materialCodigo && (
                            <span
                              className={`ml-1 mt-1 inline-block h-2 w-2 rounded-full ${
                                cls === 'verde'
                                  ? 'bg-green-500'
                                  : cls === 'amarelo'
                                    ? 'bg-yellow-500'
                                    : 'bg-red-500'
                              }`}
                              aria-label={
                                cls === 'verde'
                                  ? `Estoque disponível: ${saldo}`
                                  : cls === 'amarelo'
                                    ? `Estoque baixo: ${saldo}`
                                    : 'Sem estoque disponível (alerta — não bloqueia a reserva)'
                              }
                            />
                          )}
                          {cls !== 'verde' && it.materialCodigo && (
                            <span className="ml-2 text-[10px] text-muted-foreground">
                              {cls === 'amarelo'
                                ? `Estoque baixo: ${saldo}`
                                : 'Sem estoque (alerta, não bloqueia)'}
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Input
                            aria-label={`Unidade do item ${idx + 1}`}
                            className="h-8"
                            value={it.unidade}
                            onChange={(e) => atualizarItem(idx, 'unidade', e.target.value)}
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            aria-label={`Quantidade do item ${idx + 1}`}
                            type="number"
                            min={1}
                            inputMode="numeric"
                            className="h-8"
                            value={it.quantidade}
                            onChange={(e) =>
                              atualizarItem(idx, 'quantidade', Number(e.target.value) || 0)
                            }
                          />
                        </TableCell>
                        <TableCell>
                          <Select
                            value={it.deposito || undefined}
                            onValueChange={(v) => atualizarItem(idx, 'deposito', v)}
                          >
                            <SelectTrigger
                              className="h-8"
                              aria-label={`Depósito do item ${idx + 1}`}
                            >
                              <SelectValue placeholder="—" />
                            </SelectTrigger>
                            <SelectContent>
                              {parametros?.depositos.map((d) => (
                                <SelectItem key={d.codigo} value={d.codigo}>
                                  {d.codigo}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <Input
                            aria-label={`Data de necessidade do item ${idx + 1}`}
                            type="date"
                            className="h-8"
                            value={it.dataNecessidade}
                            onChange={(e) => atualizarItem(idx, 'dataNecessidade', e.target.value)}
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            aria-label={`Centro de custo do item ${idx + 1}`}
                            className="h-8"
                            value={it.centroCusto}
                            onChange={(e) => atualizarItem(idx, 'centroCusto', e.target.value)}
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            aria-label={`Destinatário do item ${idx + 1}`}
                            className="h-8"
                            value={it.destinatario}
                            onChange={(e) => atualizarItem(idx, 'destinatario', e.target.value)}
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            aria-label={`Observação do item ${idx + 1}`}
                            className="h-8"
                            value={it.observacao}
                            onChange={(e) => atualizarItem(idx, 'observacao', e.target.value)}
                          />
                        </TableCell>
                        <TableCell>
                          <div className="flex gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              aria-label={`Duplicar item ${idx + 1}`}
                              onClick={() => duplicarItem(idx)}
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-destructive"
                              aria-label={`Excluir item ${idx + 1}`}
                              onClick={() => excluirItem(idx)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          {/* Pesquisa de materiais */}
          <Dialog
            open={pesquisaAberta}
            onOpenChange={(aberto) => {
              setPesquisaAberta(aberto)
              if (!aberto) setItemAlvo(null)
            }}
          >
            <DialogContent className="max-w-2xl">
              <DialogHeader>
                <DialogTitle>Pesquisar material</DialogTitle>
                <DialogDescription>
                  Busque por código ou descrição. O indicador mostra o estoque disponível (verde:
                  saudável, amarelo: baixo, vermelho: sem estoque — alerta, não bloqueia).
                </DialogDescription>
              </DialogHeader>
              <Input
                ref={materialInputRef}
                placeholder="Código ou descrição do material…"
                value={termo}
                onChange={(e) => setTermo(e.target.value)}
              />
              <div className="max-h-80 space-y-1 overflow-y-auto">
                {materiaisFiltrados.length === 0 ? (
                  <p className="py-4 text-center text-sm text-muted-foreground">
                    Nenhum material encontrado no catálogo local do HUB.
                  </p>
                ) : (
                  materiaisFiltrados.map((m) => {
                    const saldo = calcularEstoqueDisponivel(m)
                    const cls = classificarEstoque(saldo)
                    return (
                      <button
                        key={m.id}
                        type="button"
                        className="flex w-full items-center justify-between gap-3 rounded border px-3 py-2 text-left hover:bg-accent"
                        onClick={() => escolherMaterial(m)}
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium">
                            {m.codigo} — {m.descricao}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {m.grupoMateria || 'Sem grupo'} · un. {m.unidade}
                            {parametros?.depositos.map((d) => {
                              const q = m.estoqueDepositos.find(
                                (e) => e.deposito === d.codigo,
                              )?.quantidade
                              return ` · ${d.codigo}: ${q ?? 0}`
                            })}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                            cls === 'verde'
                              ? 'bg-green-100 text-green-800'
                              : cls === 'amarelo'
                                ? 'bg-yellow-100 text-yellow-800'
                                : 'bg-red-100 text-red-800'
                          }`}
                        >
                          {cls === 'verde'
                            ? `Disponível: ${saldo}`
                            : cls === 'amarelo'
                              ? `Baixo: ${saldo}`
                              : 'Sem estoque'}
                        </span>
                      </button>
                    )
                  })
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setPesquisaAberta(false)}>
                  Cancelar
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </CardContent>
      </Card>

      {erros.length > 0 && (
        <Alert variant="destructive">
          <TriangleAlert className="h-4 w-4" />
          <AlertTitle>Corrija os pontos abaixo antes de salvar</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {erros.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => salvar(false)} disabled={salvando}>
          {salvando ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Save className="mr-2 h-4 w-4" />
          )}
          Salvar rascunho
        </Button>
        <Button onClick={() => salvar(true)} disabled={salvando}>
          {salvando ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Send className="mr-2 h-4 w-4" />
          )}
          Enviar reserva (final)
        </Button>
      </div>
    </div>
  )
}
