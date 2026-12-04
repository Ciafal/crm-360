// src/components/gestao-clientes/MetasSopVisaoMensal.tsx
// Tabela analítica mensal por cliente da aba "Metas S&OP — Previsto x Realizado".

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { MetasSopStatusBadge } from './MetasSopStatusBadge'
import type { MetasSopClienteRow, MetasSopUnidade } from '@/services/metas_sop_service'

interface Props {
  linhas: MetasSopClienteRow[]
  totalLinhas: number
  pagina: number
  totalPaginas: number
  onPaginaChange: (p: number) => void
  unidade: MetasSopUnidade
  formatValor: (v: number | null) => string
  formatPct: (v: number | null) => string
}

export function MetasSopVisaoMensal({
  linhas,
  totalLinhas,
  pagina,
  totalPaginas,
  onPaginaChange,
  unidade,
  formatValor,
  formatPct,
}: Props) {
  return (
    <div className="space-y-2" data-testid="metas-sop-visao-mensal">
      <div className="rounded-xl border bg-white overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="bg-slate-50">
              <TableHead className="text-[11px] font-bold text-slate-600 whitespace-nowrap">
                Código SAP
              </TableHead>
              <TableHead className="text-[11px] font-bold text-slate-600">Cliente</TableHead>
              <TableHead className="text-[11px] font-bold text-slate-600">Representante</TableHead>
              <TableHead className="text-right text-[11px] font-bold text-slate-600 whitespace-nowrap">
                Meta S&OP
              </TableHead>
              <TableHead className="text-right text-[11px] font-bold text-slate-600 whitespace-nowrap">
                Meta esperada até hoje
              </TableHead>
              <TableHead className="text-right text-[11px] font-bold text-slate-600 whitespace-nowrap">
                Realizado
              </TableHead>
              <TableHead className="text-right text-[11px] font-bold text-slate-600 whitespace-nowrap">
                % Atingimento
              </TableHead>
              <TableHead className="text-right text-[11px] font-bold text-slate-600 whitespace-nowrap">
                Pedidos em carteira
              </TableHead>
              <TableHead className="text-right text-[11px] font-bold text-slate-600 whitespace-nowrap">
                Previsto p/ faturar no mês
              </TableHead>
              <TableHead className="text-right text-[11px] font-bold text-slate-600 whitespace-nowrap">
                Realizado + previsto
              </TableHead>
              <TableHead className="text-right text-[11px] font-bold text-slate-600 whitespace-nowrap">
                % Cobertura potencial
              </TableHead>
              <TableHead className="text-right text-[11px] font-bold text-slate-600 whitespace-nowrap">
                Gap p/ meta
              </TableHead>
              <TableHead className="text-right text-[11px] font-bold text-slate-600 whitespace-nowrap">
                Gap comercial
              </TableHead>
              <TableHead className="text-[11px] font-bold text-slate-600">Status da meta</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {linhas.length === 0 && (
              <TableRow>
                <TableCell colSpan={14} className="py-8 text-center text-sm text-muted-foreground">
                  Nenhum cliente com meta S&OP no período.
                </TableCell>
              </TableRow>
            )}
            {linhas.map((r) => (
              <TableRow key={r.clienteId} data-testid={`metas-sop-linha-${r.codigoSap}`}>
                <TableCell className="text-xs font-mono whitespace-nowrap">
                  {r.codigoSap || '—'}
                </TableCell>
                <TableCell
                  className="text-xs font-medium max-w-[220px] truncate"
                  title={r.nomeCliente}
                >
                  {r.nomeCliente}
                </TableCell>
                <TableCell
                  className="text-xs text-slate-600 max-w-[140px] truncate"
                  title={r.representanteNome}
                >
                  {r.representanteNome || '—'}
                </TableCell>
                <TableCell className="text-right text-xs font-semibold whitespace-nowrap">
                  {formatValor(r.meta)}
                </TableCell>
                <TableCell className="text-right text-xs whitespace-nowrap">
                  {formatValor(r.metaEsperadaAteHoje)}
                </TableCell>
                <TableCell className="text-right text-xs whitespace-nowrap">
                  {formatValor(r.realizado)}
                </TableCell>
                <TableCell
                  className={cn(
                    'text-right text-xs font-semibold whitespace-nowrap',
                    r.atingimentoPercent === null
                      ? 'text-slate-500'
                      : r.atingimentoPercent >= 100
                        ? 'text-emerald-700'
                        : r.atingimentoPercent >= 90
                          ? 'text-blue-700'
                          : r.atingimentoPercent >= 70
                            ? 'text-amber-700'
                            : 'text-red-700',
                  )}
                >
                  {formatPct(r.atingimentoPercent)}
                </TableCell>
                <TableCell className="text-right text-xs whitespace-nowrap">
                  {r.fonteCarteiraDisponivel ? formatValor(r.carteiraSaldo) : '—'}
                </TableCell>
                <TableCell className="text-right text-xs whitespace-nowrap">
                  {r.fonteCarteiraDisponivel ? formatValor(r.carteiraPrevistaPeriodo) : '—'}
                </TableCell>
                <TableCell className="text-right text-xs whitespace-nowrap">
                  {formatValor(r.coberturaPotencial)}
                </TableCell>
                <TableCell
                  className={cn(
                    'text-right text-xs whitespace-nowrap',
                    r.coberturaPercent === null
                      ? 'text-slate-500'
                      : r.coberturaPercent >= 100
                        ? 'text-emerald-700'
                        : r.coberturaPercent >= 70
                          ? 'text-amber-700'
                          : 'text-red-700',
                  )}
                >
                  {formatPct(r.coberturaPercent)}
                </TableCell>
                <TableCell className="text-right text-xs whitespace-nowrap">
                  {formatValor(r.gapParaMeta)}
                </TableCell>
                <TableCell className="text-right text-xs font-semibold whitespace-nowrap">
                  {formatValor(r.gapComercial)}
                </TableCell>
                <TableCell>
                  <MetasSopStatusBadge status={r.status} />
                  {!r.fonteCarteiraDisponivel && (
                    <div className="text-[9px] text-amber-700 mt-0.5 whitespace-nowrap">
                      Integração pendente — dados indisponíveis
                    </div>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {/* Paginação */}
      <div
        className="flex items-center justify-between text-xs text-muted-foreground"
        data-testid="metas-sop-paginacao"
      >
        <span>
          {totalLinhas} cliente(s) · página {pagina} de {totalPaginas}
        </span>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onPaginaChange(pagina - 1)}
            disabled={pagina <= 1}
          >
            Anterior
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onPaginaChange(pagina + 1)}
            disabled={pagina >= totalPaginas}
          >
            Próxima
          </Button>
        </div>
      </div>
    </div>
  )
}
