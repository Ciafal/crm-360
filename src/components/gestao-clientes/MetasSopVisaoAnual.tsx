// Visão anual matricial da aba "Metas S&OP — Previsto x Realizado".
// Colunas Jan–Dez + Total anual por cliente; linhas expansíveis com meta,
// realizado, % atingimento, carteira prevista, gap para meta, gap comercial e projeção.
// Meses futuros mostram meta e projeção — nunca faturamento simulado.

import { Fragment } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { MetasSopStatusBadge } from './MetasSopStatusBadge'
import type { MetasSopAnoLinha, MetasSopUnidade } from '@/services/metas_sop_service'

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']

interface Props {
  linhas: MetasSopAnoLinha[]
  expandido: Set<string>
  onToggle: (clienteId: string) => void
  unidade: MetasSopUnidade
  ano: number
  formatValor: (v: number | null) => string
  formatPct: (v: number | null) => string
}

type Celula = {
  meta: number | null
  realizado: number | null
  futuro: boolean
}

function CelulaAno({ c, formatValor }: { c: Celula; formatValor: (v: number | null) => string }) {
  const temMeta = c.meta !== null && c.meta > 0
  return (
    <div className="min-w-[64px] text-right leading-tight">
      {temMeta ? (
        <>
          <div className="text-[11px] font-semibold">{formatValor(c.meta)}</div>
          <div
            className={cn(
              'text-[10px]',
              c.futuro
                ? 'text-slate-400 italic'
                : c.realizado !== null
                  ? 'text-emerald-700'
                  : 'text-slate-400',
            )}
          >
            {c.futuro ? '—' : formatValor(c.realizado)}
          </div>
        </>
      ) : (
        <span className="text-[11px] text-slate-300">—</span>
      )}
    </div>
  )
}

export function MetasSopVisaoAnual({
  linhas,
  expandido,
  onToggle,
  ano,
  formatValor,
  formatPct,
}: Props) {
  if (linhas.length === 0) {
    return (
      <Card data-testid="metas-sop-visao-anual">
        <CardContent className="py-8 text-center text-sm text-muted-foreground">
          Nenhum cliente com metas S&OP no ano {ano}.
        </CardContent>
      </Card>
    )
  }

  return (
    <Card data-testid="metas-sop-visao-anual">
      <CardContent className="pt-4">
        <div className="rounded-lg border overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50">
                <TableHead className="text-[11px] font-bold text-slate-600 sticky left-0 bg-slate-50 z-10 min-w-[220px]">
                  Cliente
                </TableHead>
                {MESES.map((m) => (
                  <TableHead
                    key={m}
                    className="text-right text-[11px] font-bold text-slate-600 whitespace-nowrap"
                  >
                    {m}
                  </TableHead>
                ))}
                <TableHead className="text-right text-[11px] font-bold text-[#003A70] whitespace-nowrap">
                  Total {ano}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {linhas.map((r) => {
                const aberto = expandido.has(r.clienteId)
                return (
                  <Fragment key={r.clienteId}>
                    <TableRow
                      className="cursor-pointer hover:bg-slate-50"
                      data-testid={`metas-sop-ano-${r.codigoSap}`}
                    >
                      <TableCell className="sticky left-0 bg-white z-10">
                        <button
                          type="button"
                          onClick={() => onToggle(r.clienteId)}
                          aria-expanded={aberto}
                          aria-label={`${aberto ? 'Recolher' : 'Expandir'} detalhes anuais de ${r.nomeCliente}`}
                          className="flex items-center gap-1.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary rounded"
                        >
                          {aberto ? (
                            <ChevronDown
                              className="h-3.5 w-3.5 shrink-0 text-slate-500"
                              aria-hidden
                            />
                          ) : (
                            <ChevronRight
                              className="h-3.5 w-3.5 shrink-0 text-slate-500"
                              aria-hidden
                            />
                          )}
                          <span className="block">
                            <span
                              className="block text-xs font-medium max-w-[200px] truncate"
                              title={r.nomeCliente}
                            >
                              {r.nomeCliente}
                            </span>
                            <span className="block text-[10px] font-mono text-slate-400">
                              {r.codigoSap || '—'}
                            </span>
                          </span>
                        </button>
                      </TableCell>
                      {r.metaMensal.map((meta, i) => (
                        <TableCell key={i} className="px-1.5">
                          <CelulaAno
                            c={{
                              meta,
                              realizado: r.realizadoMensal[i] ?? null,
                              futuro: r.mesFuturo[i],
                            }}
                            formatValor={formatValor}
                          />
                        </TableCell>
                      ))}
                      <TableCell className="bg-[#003A70]/5 px-2">
                        <div className="text-right leading-tight">
                          <div className="text-[11px] font-bold text-[#003A70]">
                            {formatValor(r.metaAnual)}
                          </div>
                          <div className="text-[10px] text-emerald-700 font-semibold">
                            {formatValor(r.realizadoAcumulado)}
                          </div>
                          <div className="text-[10px] font-semibold">
                            {formatPct(r.atingimentoAcumuladoPercent)}
                          </div>
                        </div>
                      </TableCell>
                    </TableRow>
                    {aberto && (
                      <TableRow key={`${r.clienteId}-detalhe`} className="bg-slate-50/60">
                        <TableCell className="sticky left-0 bg-slate-50/95 z-10" />
                        <TableCell colSpan={13}>
                          <div className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-1.5 py-1 text-[11px]">
                            <div>
                              <span className="text-slate-500">Meta anual aprovada:</span>{' '}
                              <span className="font-semibold">{formatValor(r.metaAnual)}</span>
                            </div>
                            <div>
                              <span className="text-slate-500">Realizado acumulado:</span>{' '}
                              <span className="font-semibold text-emerald-700">
                                {formatValor(r.realizadoAcumulado)}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500">Atingimento acumulado:</span>{' '}
                              <span className="font-semibold">
                                {formatPct(r.atingimentoAcumuladoPercent)}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500">Status:</span>{' '}
                              <MetasSopStatusBadge status={r.status} />
                            </div>
                            <div>
                              <span className="text-slate-500">
                                Carteira prevista (restante do ano):
                              </span>{' '}
                              <span className="font-semibold">
                                {formatValor(r.carteiraPrevistaAcumulada)}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500">Gap para meta (acum.):</span>{' '}
                              <span className="font-semibold text-red-700">
                                {formatValor(r.gapAnualParaMeta)}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500">Gap comercial (acum.):</span>{' '}
                              <span className="font-semibold text-red-700">
                                {formatValor(r.gapComercialAnual)}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500">Projeção fim do ano:</span>{' '}
                              <span className="font-semibold italic">
                                {formatValor(r.projecaoAnual)}
                              </span>
                            </div>
                          </div>
                          <p className="text-[10px] text-slate-400 mt-1">
                            Meses futuros exibem apenas meta e projeção — sem faturamento simulado.
                          </p>
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                )
              })}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  )
}
