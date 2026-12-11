// src/components/gestao-clientes/MetasSopResumoExecutivo.tsx
// Resumo Executivo da aba "Metas S&OP — Previsto x Realizado": 4 KPIs consolidados
// (clientes, meta, realizado, gap comercial) sobre a lista JÁ filtrada — clicar num
// cartão abre o drill-down com os clientes que compõem o número (mesma lista).

import { useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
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
import type { MetasSopAnoLinha, MetasSopClienteRow } from '@/services/metas_sop_service'

/** Campos de grandeza comuns às duas visões (mensal e anual) — evita cast inseguro. */
interface CamposComuns {
  realizado?: number | null
  gapComercial?: number | null
  gapComercialAnual?: number | null
  carteiraPrevistaPeriodo?: number | null
  carteiraPrevistaAcumulada?: number | null
}

type LinhaFiltravel = (MetasSopClienteRow | MetasSopAnoLinha) & CamposComuns

interface ResumoConfig {
  /** Visão ativa — define de qual lista o resumo é derivado. */
  visao: 'mensal' | 'anual'
  unidade: 'brl' | 't'
  totalLinhas: number
  somaMeta: number
  somaRealizado: number
  somaGapComercial: number
  somaCarteira: number
  atingimentoConsolidado: number | null
  formatValor: (v: number | null) => string
  formatPct: (v: number | null) => string
  /** Linhas JÁ filtradas (mesma lista renderizada nas tabelas). */
  linhas: LinhaFiltravel[]
}

interface ResumoCardCfg {
  id: string
  titulo: string
  valor: string
  destaque: boolean
  filtro: (r: LinhaFiltravel) => boolean
  desc: string
}

const baseCardClass =
  'text-left w-full h-auto min-h-[86px] p-4 rounded-lg border shadow-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary'

export function MetasSopResumoExecutivo(cfg: ResumoConfig) {
  const {
    visao,
    totalLinhas,
    somaMeta,
    somaRealizado,
    somaGapComercial,
    somaCarteira,
    atingimentoConsolidado,
    formatValor,
    formatPct,
    linhas,
  } = cfg

  const [drilldown, setDrilldown] = useState<{
    titulo: string
    linhas: LinhaFiltravel[]
  } | null>(null)
  const [buscaDrill, setBuscaDrill] = useState('')

  const cards: ResumoCardCfg[] = [
    {
      id: 'clientes',
      titulo: 'Clientes na meta',
      valor: String(totalLinhas),
      destaque: false,
      desc: 'Carteira com meta S&OP no período',
      filtro: () => true,
    },
    {
      id: 'meta',
      titulo: visao === 'mensal' ? 'Meta S&OP do mês' : 'Meta S&OP anual',
      valor: formatValor(somaMeta),
      destaque: false,
      desc: visao === 'mensal' ? 'Meta anual ÷ 12' : 'Meta oficial do exercício',
      filtro: () => true,
    },
    {
      id: 'realizado',
      titulo: visao === 'mensal' ? 'Realizado do mês' : 'Realizado acumulado',
      valor: formatValor(somaRealizado),
      destaque: false,
      desc: 'Faturamento SAP/QLIK',
      filtro: (r) => (r.realizado ?? 0) > 0,
    },
    {
      id: 'gap',
      titulo: 'Gap comercial',
      valor: formatValor(somaGapComercial),
      destaque: somaGapComercial > 0,
      desc: 'Meta − (realizado + carteira prevista)',
      filtro: (r) => (r.gapComercial ?? r.gapComercialAnual ?? 0) > 0,
    },
    {
      id: 'carteira',
      titulo: 'Carteira prevista',
      valor: formatValor(somaCarteira),
      destaque: false,
      desc: 'Saldo não faturado com previsão no período',
      filtro: (r) => (r.carteiraPrevistaPeriodo ?? r.carteiraPrevistaAcumulada ?? 0) > 0,
    },
    {
      id: 'atingimento',
      titulo: 'Atingimento',
      valor: formatPct(atingimentoConsolidado),
      destaque: (atingimentoConsolidado ?? 0) >= 100,
      desc: 'Realizado ÷ meta',
      filtro: () => true,
    },
  ]

  const abrirDrill = (card: ResumoCardCfg) => {
    const linhasFiltradas = linhas.filter(card.filtro)
    setDrilldown({ titulo: card.titulo, linhas: linhasFiltradas })
    setBuscaDrill('')
  }

  const linhasDrill = (drilldown?.linhas ?? []).filter((r) => {
    if (!buscaDrill.trim()) return true
    const q = buscaDrill.trim().toLowerCase()
    return r.nomeCliente.toLowerCase().includes(q) || r.codigoSap.toLowerCase().includes(q)
  })

  return (
    <>
      <div
        className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6"
        data-testid="metas-sop-resumo"
      >
        {cards.map((card) => (
          <button
            key={card.id}
            type="button"
            className={cn(
              baseCardClass,
              'hover:bg-muted/40',
              card.destaque && 'border-amber-300 bg-amber-50/60',
            )}
            onClick={() => abrirDrill(card)}
            aria-label={`Abrir detalhamento de ${card.titulo}`}
          >
            <span className="block text-xs font-medium text-muted-foreground">{card.titulo}</span>
            <span className="mt-1 block text-lg font-semibold tabular-nums">{card.valor}</span>
            <span className="mt-0.5 block text-[11px] leading-tight text-muted-foreground">
              {card.desc}
            </span>
          </button>
        ))}
      </div>

      <Dialog
        open={drilldown !== null}
        onOpenChange={(open) => {
          if (!open) setDrilldown(null)
        }}
      >
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{drilldown?.titulo} — clientes</DialogTitle>
            <DialogDescription>
              Clientes que compõem o número do cartão (mesma lista filtrada da aba).
            </DialogDescription>
          </DialogHeader>
          <Input
            value={buscaDrill}
            onChange={(e) => setBuscaDrill(e.target.value)}
            placeholder="Buscar cliente ou código SAP…"
            type="search"
            aria-label="Buscar no detalhamento"
          />
          <div className="max-h-[50vh] overflow-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Cliente</TableHead>
                  <TableHead className="text-right">Meta</TableHead>
                  <TableHead className="text-right">Realizado</TableHead>
                  <TableHead className="text-right">Atingimento</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {linhasDrill.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="py-6 text-center text-sm text-muted-foreground"
                    >
                      Nenhum cliente neste agrupamento.
                    </TableCell>
                  </TableRow>
                )}
                {linhasDrill.map((r) => {
                  const meta = 'metaAnual' in r ? r.metaAnual : r.meta
                  const realizado = 'realizadoAcumulado' in r ? r.realizadoAcumulado : r.realizado
                  const ating =
                    'atingimentoAcumuladoPercent' in r
                      ? r.atingimentoAcumuladoPercent
                      : r.atingimentoPercent
                  return (
                    <TableRow key={r.clienteId}>
                      <TableCell>
                        <span className="block text-sm font-medium">{r.nomeCliente}</span>
                        <span className="text-xs text-muted-foreground">SAP {r.codigoSap}</span>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{formatValor(meta)}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatValor(realizado)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{formatPct(ating)}</TableCell>
                      <TableCell>
                        <MetasSopStatusBadge status={r.status} />
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
