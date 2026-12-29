// src/pages/ReservasMinhasReservas.tsx
// Minhas Reservas — lista das reservas do usuário autenticado (perfil requisitante).
// Cards de contagem + tabela (número HUB, data, materiais, quantidades, saldo pendente,
// status, observações). Ações: duplicar, solicitar alteração, solicitar cancelamento,
// ver detalhes em Dialog. Integração SAP pendente: número SAP nunca é exibido como existente.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/use-auth'
import { useToast } from '@/hooks/use-toast'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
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
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Copy, Eye, Loader2, PackageSearch, PencilLine, XCircle } from 'lucide-react'
import {
  reservasService,
  saldoPendenteTotal,
  STATUS_LABEL,
  STATUS_CORES,
  SAP_INTEGRACAO_PENDENTE_MSG,
} from '@/services/reservas_service'
import type { ReservaCabecalho, ReservaItem } from '@/types/reservas'

function BadgeStatus({ status }: { status: string }) {
  return <Badge className={STATUS_CORES[status] || ''}>{STATUS_LABEL[status] || status}</Badge>
}

export default function ReservasMinhasReservas() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const { user } = useAuth()
  const [reservas, setReservas] = useState<ReservaCabecalho[] | null>(null)
  const [itensPorReserva, setItensPorReserva] = useState<Map<string, ReservaItem[]>>(new Map())
  const [carregando, setCarregando] = useState(true)
  const [detalhe, setDetalhe] = useState<{ cab: ReservaCabecalho; itens: ReservaItem[] } | null>(
    null,
  )
  const [cancelarAlvo, setCancelarAlvo] = useState<ReservaCabecalho | null>(null)
  const [motivoCancelamento, setMotivoCancelamento] = useState('')
  const [alterarAlvo, setAlterarAlvo] = useState<ReservaCabecalho | null>(null)
  const [descricaoAlteracao, setDescricaoAlteracao] = useState('')
  const [processando, setProcessando] = useState(false)

  const carregar = useCallback(async () => {
    setCarregando(true)
    try {
      if (!user?.id) {
        setReservas([])
        return
      }
      const minhas = await reservasService.getMinhasReservas(user.id)
      setReservas(minhas)
      const map = new Map<string, ReservaItem[]>()
      await Promise.all(
        minhas.map(async (r) => {
          map.set(r.id, await reservasService.getItens(r.id))
        }),
      )
      setItensPorReserva(map)
    } finally {
      setCarregando(false)
    }
  }, [user?.id])

  useEffect(() => {
    carregar()
  }, [carregar])

  const contagens = useMemo(() => {
    const r = reservas || []
    return [
      { label: 'Total', qtd: r.length },
      {
        label: 'Em aberto',
        qtd: r.filter((x) => x.status !== 'CANCELADA' && x.status !== 'ATENDIDA').length,
      },
      { label: 'Atendidas', qtd: r.filter((x) => x.status === 'ATENDIDA').length },
      { label: 'Canceladas', qtd: r.filter((x) => x.status === 'CANCELADA').length },
    ]
  }, [reservas])

  async function duplicar(r: ReservaCabecalho) {
    const itens = itensPorReserva.get(r.id) || []
    const resultado = await reservasService.duplicarReserva(r, itens, {
      id: user?.id,
      name: (user as any)?.name || (user as any)?.email || '',
    })
    if (resultado.ok) {
      toast({
        title: 'Reserva duplicada',
        description: `Nova reserva em rascunho: ${resultado.numeroHub}`,
      })
      carregar()
    } else {
      toast({
        title: 'Erro ao duplicar',
        description: resultado.erros?.[0],
        variant: 'destructive',
      })
    }
  }

  async function confirmarCancelamento() {
    if (!cancelarAlvo) return
    setProcessando(true)
    try {
      const ok = await reservasService.solicitarCancelamento(cancelarAlvo.id, motivoCancelamento, {
        id: user?.id,
        name: (user as any)?.name || (user as any)?.email || '',
      })
      if (ok) {
        toast({
          title: 'Solicitação de cancelamento registrada',
          description: `A reserva ${cancelarAlvo.numeroHub} foi marcada como CANCELADA (HUB). Integração SAP pendente — nenhuma baixa foi feita no SAP.`,
        })
        setCancelarAlvo(null)
        setMotivoCancelamento('')
        carregar()
      } else {
        toast({
          title: 'Erro ao cancelar',
          description: 'Não foi possível registrar a solicitação.',
          variant: 'destructive',
        })
      }
    } finally {
      setProcessando(false)
    }
  }

  async function enviarAlteracao() {
    if (!alterarAlvo) return
    setProcessando(true)
    try {
      const ok = await reservasService.solicitarAlteracao(alterarAlvo.id, descricaoAlteracao, {
        id: user?.id,
        name: (user as any)?.name || (user as any)?.email || '',
      })
      if (ok) {
        toast({
          title: 'Solicitação de alteração registrada',
          description: 'A solicitação foi anexada à trilha de auditoria da reserva.',
        })
        setAlterarAlvo(null)
        setDescricaoAlteracao('')
      } else {
        toast({
          title: 'Erro ao solicitar alteração',
          description: 'Não foi possível registrar a solicitação.',
          variant: 'destructive',
        })
      }
    } finally {
      setProcessando(false)
    }
  }

  if (!user?.id) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          Faça login para ver suas reservas.
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Minhas Reservas</h1>
          <p className="text-sm text-muted-foreground">
            Reservas solicitadas por você. Números internos do HUB (prefixo HUB-) — integração SAP
            pendente.
          </p>
        </div>
        <Button onClick={() => navigate('/crm360/suprimentos/reservas/nova')}>
          <PackageSearch className="mr-2 h-4 w-4" /> Nova reserva
        </Button>
      </div>

      {/* Cards de contagem */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {carregando && !reservas
          ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20" />)
          : contagens.map((c) => (
              <Card key={c.label}>
                <CardContent className="p-4">
                  <div className="text-2xl font-bold tabular-nums">{c.qtd}</div>
                  <div className="text-xs text-muted-foreground">{c.label}</div>
                </CardContent>
              </Card>
            ))}
      </div>

      {/* Tabela */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Reservas</CardTitle>
        </CardHeader>
        <CardContent>
          {carregando ? (
            <div className="space-y-2">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          ) : !reservas || reservas.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Você ainda não solicitou nenhuma reserva. Comece em “Nova reserva”.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nº HUB</TableHead>
                    <TableHead>Data</TableHead>
                    <TableHead>Materiais</TableHead>
                    <TableHead className="text-right">Qtd. itens</TableHead>
                    <TableHead className="text-right">Saldo pendente</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Observações</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {reservas.map((r) => {
                    const itens = itensPorReserva.get(r.id) || []
                    const resumo =
                      itens.map((i) => `${i.materialCodigo} (${i.quantidade})`).join(', ') || '—'
                    const saldo = saldoPendenteTotal(itens)
                    return (
                      <TableRow key={r.id}>
                        <TableCell className="whitespace-nowrap font-mono text-xs font-medium">
                          {r.numeroHub}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {r.dataSolicitacao.split('-').reverse().join('/')}
                        </TableCell>
                        <TableCell className="max-w-64 truncate" title={resumo}>
                          {resumo}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{itens.length}</TableCell>
                        <TableCell className="text-right tabular-nums">{saldo}</TableCell>
                        <TableCell>
                          <BadgeStatus status={r.status} />
                        </TableCell>
                        <TableCell className="max-w-48 truncate" title={r.observacoes}>
                          {r.observacoes || '—'}
                        </TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              aria-label={`Ver detalhes da reserva ${r.numeroHub}`}
                              onClick={() => setDetalhe({ cab: r, itens })}
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              aria-label={`Duplicar reserva ${r.numeroHub}`}
                              onClick={() => duplicar(r)}
                              disabled={processando}
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              aria-label={`Solicitar alteração da reserva ${r.numeroHub}`}
                              onClick={() => {
                                setAlterarAlvo(r)
                                setDescricaoAlteracao('')
                              }}
                              disabled={processando}
                            >
                              <PencilLine className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-destructive"
                              aria-label={`Solicitar cancelamento da reserva ${r.numeroHub}`}
                              onClick={() => setCancelarAlvo(r)}
                              disabled={
                                processando || r.status === 'CANCELADA' || r.status === 'ATENDIDA'
                              }
                            >
                              <XCircle className="h-3.5 w-3.5" />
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
        </CardContent>
      </Card>

      {/* Dialog de detalhes */}
      <Dialog open={!!detalhe} onOpenChange={(aberto) => !aberto && setDetalhe(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Reserva {detalhe?.cab.numeroHub}</DialogTitle>
            <DialogDescription>
              Solicitada em {detalhe?.cab.dataSolicitacao.split('-').reverse().join('/')} ·{' '}
              {detalhe && <BadgeStatus status={detalhe.cab.status} />}
            </DialogDescription>
          </DialogHeader>
          {detalhe && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                <div>
                  <span className="text-muted-foreground">Empresa:</span> {detalhe.cab.empresa}
                </div>
                <div>
                  <span className="text-muted-foreground">Centro:</span> {detalhe.cab.centro}
                </div>
                <div>
                  <span className="text-muted-foreground">C. custo:</span>{' '}
                  {detalhe.cab.centroCusto || '—'}
                </div>
                <div>
                  <span className="text-muted-foreground">Tipo mov.:</span>{' '}
                  {detalhe.cab.tipoMovimento || '—'}
                </div>
                <div>
                  <span className="text-muted-foreground">Necessidade:</span>{' '}
                  {detalhe.cab.dataNecessidade.split('-').reverse().join('/')}
                </div>
                <div>
                  <span className="text-muted-foreground">Prioridade:</span>{' '}
                  {detalhe.cab.prioridade}
                </div>
              </div>
              {detalhe.cab.justificativa && (
                <p className="text-sm">
                  <span className="text-muted-foreground">Justificativa:</span>{' '}
                  {detalhe.cab.justificativa}
                </p>
              )}
              {detalhe.cab.observacoes && (
                <p className="text-sm">
                  <span className="text-muted-foreground">Observações:</span>{' '}
                  {detalhe.cab.observacoes}
                </p>
              )}
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead>Material</TableHead>
                    <TableHead className="text-right">Qtd.</TableHead>
                    <TableHead className="text-right">Atendida</TableHead>
                    <TableHead className="text-right">Saldo</TableHead>
                    <TableHead>Dep.</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {detalhe.itens.map((i) => (
                    <TableRow key={i.id}>
                      <TableCell className="tabular-nums">{i.numeroItem}</TableCell>
                      <TableCell>
                        {i.materialCodigo} — {i.materialDescricao}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{i.quantidade}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {i.quantidadeAtendida}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {i.quantidade - i.quantidadeAtendida}
                      </TableCell>
                      <TableCell>{i.deposito}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <p className="text-xs text-muted-foreground">{SAP_INTEGRACAO_PENDENTE_MSG}</p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDetalhe(null)}>
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* AlertDialog de cancelamento */}
      <AlertDialog
        open={!!cancelarAlvo}
        onOpenChange={(aberto) => !aberto && setCancelarAlvo(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Solicitar cancelamento da reserva {cancelarAlvo?.numeroHub}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              A reserva passará ao status CANCELADA no HUB. Integração SAP pendente: nenhuma
              reversão será feita no SAP por enquanto. Descreva o motivo — ele ficará na trilha de
              auditoria.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1">
            <Label htmlFor="motivo-cancel">Motivo do cancelamento</Label>
            <Textarea
              id="motivo-cancel"
              value={motivoCancelamento}
              onChange={(e) => setMotivoCancelamento(e.target.value)}
              rows={2}
              placeholder="Ex.: material não será mais necessário na ordem X"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={processando}>Voltar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault()
                confirmarCancelamento()
              }}
              disabled={processando}
            >
              {processando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Confirmar cancelamento
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Dialog de solicitar alteração */}
      <Dialog open={!!alterarAlvo} onOpenChange={(aberto) => !aberto && setAlterarAlvo(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Solicitar alteração — {alterarAlvo?.numeroHub}</DialogTitle>
            <DialogDescription>
              Descreva a alteração desejada. A solicitação é registrada na trilha de auditoria da
              reserva (a edição de itens integradas ao SAP será feita em fatia futura).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1">
            <Label htmlFor="desc-alter">Descrição da alteração</Label>
            <Textarea
              id="desc-alter"
              value={descricaoAlteracao}
              onChange={(e) => setDescricaoAlteracao(e.target.value)}
              rows={3}
              placeholder="Ex.: aumentar quantidade do item 10 para 5 un."
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAlterarAlvo(null)} disabled={processando}>
              Cancelar
            </Button>
            <Button onClick={enviarAlteracao} disabled={processando || !descricaoAlteracao.trim()}>
              {processando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Enviar solicitação
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
