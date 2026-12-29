// src/pages/ReservasConsultaGeral.tsx
// Consulta geral de reservas — lista filtrável (empresa, centro, depósito, departamento,
// requisitante, material, tipo de movimento, período, status, prioridade).
// Recebe filtros iniciais via querystring (usado pelos cards do Dashboard).

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  reservasService,
  STATUS_LABEL,
  STATUS_CORES,
  saldoPendenteTotal,
} from '@/services/reservas_service'
import type {
  ReservaCabecalho,
  ReservaFiltros,
  ReservaItem,
  ReservasParametros,
} from '@/types/reservas'

const STATUS_TODOS = [
  'RASCUNHO',
  'AGUARDANDO_INTEGRACAO_SAP',
  'CRIADA_NO_SAP',
  'EM_SEPARACAO',
  'PARCIALMENTE_ATENDIDA',
  'DISPONIVEL_RETIRADA',
  'ATENDIDA',
  'CANCELADA',
  'AGUARDANDO_APROVACAO',
]

const PRIORIDADES = ['BAIXA', 'NORMAL', 'ALTA', 'URGENTE'] as const

function aplicarFiltros(
  reservas: ReservaCabecalho[],
  itensPorReserva: Map<string, ReservaItem[]>,
  f: Partial<ReservaFiltros>,
): ReservaCabecalho[] {
  return reservas.filter((r) => {
    if (f.status?.length && !f.status.includes(r.status)) return false
    if (f.empresa && r.empresa !== f.empresa) return false
    if (f.centro && r.centro !== f.centro) return false
    if (
      f.departamento &&
      !(r.requisitanteDepartamento || '').toLowerCase().includes(f.departamento.toLowerCase())
    )
      return false
    if (
      f.requisitante &&
      !(r.requisitanteNome || '').toLowerCase().includes(f.requisitante.toLowerCase())
    )
      return false
    if (f.tipoMovimento && r.tipoMovimento !== f.tipoMovimento) return false
    if (f.prioridade && r.prioridade !== f.prioridade) return false
    if (f.dataDe && r.dataSolicitacao < f.dataDe) return false
    if (f.dataAte && r.dataSolicitacao > f.dataAte) return false
    if (f.material) {
      const itens = itensPorReserva.get(r.id) || []
      const t = f.material.toLowerCase()
      const tem = itens.some(
        (i) =>
          i.materialCodigo.toLowerCase().includes(t) ||
          i.materialDescricao.toLowerCase().includes(t),
      )
      if (!tem) return false
    }
    if (f.deposito) {
      const itens = itensPorReserva.get(r.id) || []
      if (!itens.some((i) => i.deposito === f.deposito)) return false
    }
    return true
  })
}

export default function ReservasConsultaGeral() {
  const [searchParams] = useSearchParams()
  const [todas, setTodas] = useState<ReservaCabecalho[] | null>(null)
  const [itensPorReserva, setItensPorReserva] = useState<Map<string, ReservaItem[]>>(new Map())
  const [parametros, setParametros] = useState<ReservasParametros | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [filtros, setFiltros] = useState<Partial<ReservaFiltros>>(() => {
    const st = searchParams.get('status')
    return {
      status: st ? st.split(',') : undefined,
      dataDe: searchParams.get('dataDe') || undefined,
      dataAte: searchParams.get('dataAte') || undefined,
      empresa: searchParams.get('empresa') || undefined,
      centro: searchParams.get('centro') || undefined,
      deposito: searchParams.get('deposito') || undefined,
      departamento: searchParams.get('departamento') || undefined,
      requisitante: searchParams.get('requisitante') || undefined,
      material: searchParams.get('material') || undefined,
      tipoMovimento: searchParams.get('tipoMovimento') || undefined,
      prioridade: (searchParams.get('prioridade') as ReservaFiltros['prioridade']) || undefined,
    }
  })

  const carregar = useCallback(async () => {
    setCarregando(true)
    try {
      const [rs, p] = await Promise.all([
        reservasService.getReservas(),
        reservasService.getParametros(),
      ])
      setTodas(rs)
      setParametros(p)
      const map = new Map<string, ReservaItem[]>()
      await Promise.all(
        rs.map(async (r) => {
          map.set(r.id, await reservasService.getItens(r.id))
        }),
      )
      setItensPorReserva(map)
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    carregar()
  }, [carregar])

  const filtradas = useMemo(
    () => (todas ? aplicarFiltros(todas, itensPorReserva, filtros) : []),
    [todas, itensPorReserva, filtros],
  )

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Consulta geral de reservas</h1>
        <p className="text-sm text-muted-foreground">
          Todas as reservas do HUB (todas as requisições). Identificação interna HUB- — integração
          SAP pendente.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Filtros</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <Label htmlFor="cg-status">Status</Label>
            <select
              id="cg-status"
              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
              value={(filtros.status && filtros.status.length === 1 ? filtros.status[0] : '') || ''}
              onChange={(e) =>
                setFiltros((f) => ({ ...f, status: e.target.value ? [e.target.value] : undefined }))
              }
            >
              <option value="">Todos</option>
              {STATUS_TODOS.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s] || s}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="cg-empresa">Empresa</Label>
            <Input
              id="cg-empresa"
              value={filtros.empresa || ''}
              onChange={(e) => setFiltros((f) => ({ ...f, empresa: e.target.value || undefined }))}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cg-centro">Centro</Label>
            <select
              id="cg-centro"
              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
              value={filtros.centro || ''}
              onChange={(e) => setFiltros((f) => ({ ...f, centro: e.target.value || undefined }))}
            >
              <option value="">Todos</option>
              {parametros?.centros.map((c) => (
                <option key={c.codigo} value={c.codigo}>
                  {c.codigo} — {c.descricao}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="cg-deposito">Depósito</Label>
            <select
              id="cg-deposito"
              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
              value={filtros.deposito || ''}
              onChange={(e) => setFiltros((f) => ({ ...f, deposito: e.target.value || undefined }))}
            >
              <option value="">Todos</option>
              {parametros?.depositos.map((d) => (
                <option key={d.codigo} value={d.codigo}>
                  {d.codigo} — {d.descricao}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="cg-dep">Departamento</Label>
            <Input
              id="cg-dep"
              value={filtros.departamento || ''}
              onChange={(e) =>
                setFiltros((f) => ({ ...f, departamento: e.target.value || undefined }))
              }
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cg-req">Requisitante</Label>
            <Input
              id="cg-req"
              value={filtros.requisitante || ''}
              onChange={(e) =>
                setFiltros((f) => ({ ...f, requisitante: e.target.value || undefined }))
              }
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cg-material">Material</Label>
            <Input
              id="cg-material"
              placeholder="Código ou descrição"
              value={filtros.material || ''}
              onChange={(e) => setFiltros((f) => ({ ...f, material: e.target.value || undefined }))}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cg-tipo">Tipo de movimento</Label>
            <select
              id="cg-tipo"
              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
              value={filtros.tipoMovimento || ''}
              onChange={(e) =>
                setFiltros((f) => ({ ...f, tipoMovimento: e.target.value || undefined }))
              }
            >
              <option value="">Todos</option>
              {parametros?.tiposMovimento.map((t) => (
                <option key={t.codigo} value={`${t.codigo} - ${t.descricao}`}>
                  {t.codigo} — {t.descricao}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="cg-de">Período — de</Label>
            <Input
              id="cg-de"
              type="date"
              value={filtros.dataDe || ''}
              onChange={(e) => setFiltros((f) => ({ ...f, dataDe: e.target.value || undefined }))}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cg-ate">Período — até</Label>
            <Input
              id="cg-ate"
              type="date"
              value={filtros.dataAte || ''}
              onChange={(e) => setFiltros((f) => ({ ...f, dataAte: e.target.value || undefined }))}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cg-prio">Prioridade</Label>
            <select
              id="cg-prio"
              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
              value={filtros.prioridade || ''}
              onChange={(e) =>
                setFiltros((f) => ({
                  ...f,
                  prioridade: (e.target.value || undefined) as ReservaFiltros['prioridade'],
                }))
              }
            >
              <option value="">Todas</option>
              {PRIORIDADES.map((p) => (
                <option key={p} value={p}>
                  {p.charAt(0) + p.slice(1).toLowerCase()}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <Button variant="outline" onClick={() => setFiltros({})}>
              Limpar filtros
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Resultados ({filtradas.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {carregando ? (
            <div className="space-y-2">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          ) : filtradas.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Nenhuma reserva encontrada com os filtros atuais.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nº HUB</TableHead>
                    <TableHead>Data</TableHead>
                    <TableHead>Requisitante</TableHead>
                    <TableHead>Departamento</TableHead>
                    <TableHead>Materiais</TableHead>
                    <TableHead className="text-right">Saldo pendente</TableHead>
                    <TableHead>Prioridade</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtradas.map((r) => {
                    const itens = itensPorReserva.get(r.id) || []
                    return (
                      <TableRow key={r.id}>
                        <TableCell className="whitespace-nowrap font-mono text-xs font-medium">
                          {r.numeroHub}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {r.dataSolicitacao.split('-').reverse().join('/')}
                        </TableCell>
                        <TableCell>{r.requisitanteNome}</TableCell>
                        <TableCell>{r.requisitanteDepartamento || '—'}</TableCell>
                        <TableCell className="max-w-64 truncate">
                          {itens.map((i) => `${i.materialCodigo} (${i.quantidade})`).join(', ') ||
                            '—'}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {saldoPendenteTotal(itens)}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              r.prioridade === 'URGENTE'
                                ? 'destructive'
                                : r.prioridade === 'ALTA'
                                  ? 'default'
                                  : 'outline'
                            }
                          >
                            {r.prioridade}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge className={STATUS_CORES_SAFE(r.status)}>
                            {STATUS_LABEL[r.status] || r.status}
                          </Badge>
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
    </div>
  )
}
function STATUS_CORES_SAFE(status: string): string {
  return STATUS_CORES[status] || ''
}
