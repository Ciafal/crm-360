// src/services/metas_sop_service.ts
// Serviço da aba "Metas S&OP — Previsto x Realizado" (Gestão de Clientes — CRM 360º CIAFAL).
//
// FONTES (reuso — nenhuma base de planejamento nova é criada):
//   • Metas oficiais S&OP: sop2027Service.getGrid() (coleções/metoverrides criados nas
//     versões 0.0.95/0.0.98) — metaAprovada quando existir, senão metaVendedor, senão
//     metaIA (metaRealista da IA). Ano = exercício de planejamento vigente.
//   • Faturamento realizado (SAP/QLIK): mockNFsCliente — MESMA fonte de verdade do
//     S&OP 2027 (statusEntrega 'Entregue'/'Faturada').
//   • Pedidos em carteira (saldo não faturado): fontes de integração atuais.
//     Quando a fonte não está disponível, `fonteCarteira` fica 'indisponivel' e a
//     tabela exibe explicitamente "Integração pendente — dados indisponíveis".
//     Nenhum valor é inventado.
//
// RBAC: representante (VENDEDOR) vê somente a própria carteira — o serviço de metas
// S&OP já filtra por userRole/userId.

import { sop2027Service } from './sop2027_service'
import { mockClientes, mockNFsCliente } from '@/data/mockCommercialData'
import type { SopGridRow } from '@/types/sop2027'
import {
  calcularIndicadoresCliente,
  calcularStatusMeta,
  diasUteisNoMes,
  diasUteisTranscorridosNoMes,
  montarLinhaAnual,
  METAS_SOP_STATUS_INFO,
  type MetasSopCarteiraPedido,
  type MetasSopIndicadores,
  type MetasSopStatus,
  type MetasSopUnidade,
  type MetasSopVisao,
  round1,
} from './metas_sop_calc'

export const METAS_SOP_UNIDADES: { value: MetasSopUnidade; label: string }[] = [
  { value: 't', label: 'Toneladas (t)' },
  { value: 'brl', label: 'R$' },
]

export interface MetasSopClienteRow extends MetasSopIndicadores {
  clienteId: string
  codigoSap: string
  nomeCliente: string
  representanteNome: string
  vendedorId: string
  unidade: MetasSopUnidade
  /** Fontes de dados — false exibe "Integração pendente — dados indisponíveis". */
  fonteRealizadoDisponivel: boolean
  fonteCarteiraDisponivel: boolean
  /** Ano de planejamento das metas exibidas. */
  ano: number
  /** Classificação S&OP do cliente (vinda do planejamento oficial). */
  classificacao: string | null
  status: MetasSopStatus
  statusLabel: string
  statusTone: 'green' | 'emerald' | 'blue' | 'amber' | 'orange' | 'red' | 'slate'
}

export interface MetasSopAnoLinha {
  clienteId: string
  codigoSap: string
  nomeCliente: string
  representanteNome: string
  vendedorId: string
  unidade: MetasSopUnidade
  fonteRealizadoDisponivel: boolean
  fonteCarteiraDisponivel: boolean
  metaMensal: Array<number | null>
  realizadoMensal: Array<number | null>
  carteiraPrevistaMensal: Array<number | null>
  metaAnual: number | null
  realizadoAcumulado: number | null
  atingimentoAcumuladoPercent: number | null
  gapAnualParaMeta: number | null
  gapComercialAnual: number | null
  /** Projeção = realizado acumulado + carteira prevista restante (null quando indisponível). */
  projecaoAnual: number | null
  status: MetasSopStatus
  statusLabel: string
  statusTone: 'green' | 'emerald' | 'blue' | 'amber' | 'orange' | 'red' | 'slate'
  ano: number
}

export interface MetasSopResultado {
  /** Uma linha por cliente com meta no ano (visão mensal do mês selecionado). */
  mensal: MetasSopClienteRow[]
  /** Uma linha por cliente com meta no ano (visão anual matricial). */
  anual: MetasSopAnoLinha[]
  ano: number
  unidade: MetasSopUnidade
  /** true quando as metas oficiais S&OP não puderam ser carregadas. */
  metasIndisponiveis: boolean
}

/** Preço médio (R$/t) para converter meta/realizado de t → R$ (fonte S&OP config). */
async function carregarPrecoMedioTon(): Promise<number | null> {
  try {
    const cfg = await sop2027Service.getConfig()
    return cfg.precoMedioTonBRL && cfg.precoMedioTonBRL > 0 ? cfg.precoMedioTonBRL : null
  } catch {
    return null
  }
}

/** Seleciona a meta oficial do exercício: aprovada → vendedor → IA (realista). */
function metaOficial(grid: SopGridRow): number | null {
  if (grid.metaAprovada != null && grid.metaAprovada > 0) return grid.metaAprovada
  if (grid.metaVendedor != null && grid.metaVendedor > 0) return grid.metaVendedor
  if (grid.metaIA != null && grid.metaIA > 0) return grid.metaIA
  return null
}

/**
 * Carteira de pedidos (saldo não faturado) do cliente.
 *
 * Fonte de integração atual: as NFs SAP/QLIK do dataset trazem somente
 * documentos JÁ faturados (statusEntrega Entregue/Faturada) — pedidos ABERTOS
 * com saldo não faturado e previsão de faturamento não estão expostos pela
 * integração disponível neste ambiente. Enquanto isso, fonteCarteira fica
 * 'indisponivel' (a UI mostra o aviso explícito, sem inventar dados).
 * Quando a integração de pedidos abertos for ligada, populamos
 * MetasSopCarteiraPedido[] aqui — os cálculos da camada central já suportam.
 */
function carregarCarteiraCliente(
  _clienteId: string,
  _mes: number,
): {
  disponivel: boolean
  pedidos: MetasSopCarteiraPedido[]
} {
  return { disponivel: false, pedidos: [] }
}

/** Calcula a visão completa (mensal + anual) para o ano/mês/unidade selecionados. */
export async function calcularMetasSop(params: {
  ano: number
  mes: number // 1–12
  unidade: MetasSopUnidade
  visao: MetasSopVisao
  userRole: string
  userId: string
  hoje?: Date
}): Promise<MetasSopResultado> {
  const { ano, mes, unidade, userRole, userId, hoje = new Date() } = params

  // 1. Metas oficiais do planejamento S&OP (RBAC interno no serviço).
  let grid: SopGridRow[] = []
  let metasIndisponiveis = false
  try {
    grid = await sop2027Service.getGrid(
      {
        empresa: 'ALL',
        vendedorId: 'ALL',
        representanteId: 'ALL',
        regiao: 'ALL',
        classificacao: 'ALL',
        statusAprovacao: 'ALL',
        busca: '',
      },
      userRole,
      userId,
    )
  } catch {
    metasIndisponiveis = true
  }

  const precoMedioTon = unidade === 'brl' ? await carregarPrecoMedioTon() : null

  // 2. Realizado mensal por cliente (fonte SAP/QLIK — mesma do S&OP 2027).
  const realizadoPorMes = new Map<string, Array<number | null>>() // [12]
  const fonteRealizadoOk = new Map<string, boolean>()
  for (const c of mockClientes) {
    const nfs = (mockNFsCliente[c.id] || []).filter(
      (nf) => nf.statusEntrega === 'Entregue' || nf.statusEntrega === 'Faturada',
    )
    const serie: Array<number | null> = Array(12).fill(null)
    let temDado = false
    for (const nf of nfs) {
      const parts = nf.dataEmissao.split('/')
      if (parts.length !== 3) continue
      const a = parseInt(parts[2], 10)
      const m = parseInt(parts[1], 10)
      if (isNaN(a) || isNaN(m) || a !== ano || m < 1 || m > 12) continue
      const valor = unidade === 't' ? nf.toneladas : (nf.valorTotal ?? 0)
      serie[m - 1] = (serie[m - 1] ?? 0) + valor
      temDado = true
    }
    realizadoPorMes.set(c.id, serie)
    fonteRealizadoOk.set(c.id, temDado || nfs.length > 0)
  }

  // 3. Conversão meta t → R$ (quando unidade = R$).
  const converter = (v: number | null): number | null => {
    if (v === null) return null
    if (unidade === 't') return round1(v)
    if (precoMedioTon === null) return null // sem preço médio → sem valor em R$
    return round1(v * precoMedioTon)
  }

  const mensal: MetasSopClienteRow[] = []
  const anual: MetasSopAnoLinha[] = []
  // Meses FUTUROS do ano corrente (ou anos futuros) — nunca faturamento simulado.
  const mesFuturo =
    hoje.getFullYear() === ano ? mes > hoje.getMonth() + 1 : ano > hoje.getFullYear() ? true : false

  const duTotais = diasUteisNoMes(ano, mes)
  const duTranscorridos = mesFuturo ? 0 : diasUteisTranscorridosNoMes(ano, mes, hoje)
  const mesPassado =
    hoje.getFullYear() > ano || (hoje.getFullYear() === ano && mes < hoje.getMonth() + 1)
  const emCurso = mesPassado
    ? true
    : mesFuturo
      ? false
      : hoje.getFullYear() === ano && mes === hoje.getMonth() + 1

  for (const g of grid) {
    const metaAnoTons = metaOficial(g)
    // Realizado do mês / do ano, já na unidade ativa.
    const serieRealizado = realizadoPorMes.get(g.clienteId) ?? Array(12).fill(null)
    const realizadoMes = serieRealizado[mes - 1] ?? null
    const fonteRealizadoOkCliente = fonteRealizadoOk.get(g.clienteId) ?? false
    const { disponivel: fonteCarteiraOk, pedidos: carteira } = carregarCarteiraCliente(
      g.clienteId,
      mes,
    )

    // Meta mensal = rateio do exercício (meta anual ÷ 12) — o planejamento S&OP é anual.
    const metaMes = converter(metaAnoTons !== null ? metaAnoTons / 12 : null)
    const ind = calcularIndicadoresCliente({
      clienteId: g.clienteId,
      codigoSap: g.codigoSap,
      nomeCliente: g.nomeCliente,
      representanteNome: g.representanteNome,
      vendedorId: g.vendedorId,
      meta: metaMes,
      realizado: realizadoMes,
      carteira,
      diasUteisTotais: duTotais,
      diasUteisTranscorridos: emCurso ? duTranscorridos : duTotais,
    })

    const status = calcularStatusMeta(ind, {
      periodoEmCurso: emCurso,
      temDadoRealizado: realizadoMes !== null && realizadoMes > 0,
      temMeta: metaMes !== null && metaMes > 0,
    })
    const statusInfo = METAS_SOP_STATUS_INFO[status]

    mensal.push({
      clienteId: g.clienteId,
      codigoSap: g.codigoSap,
      nomeCliente: g.nomeCliente,
      representanteNome: g.representanteNome,
      vendedorId: g.vendedorId,
      unidade,
      fonteRealizadoDisponivel: fonteRealizadoOkCliente,
      fonteCarteiraDisponivel: fonteCarteiraOk,
      ano,
      classificacao: g.classificacao ?? null,
      ...ind,
      status,
      statusLabel: statusInfo.label,
      statusTone: statusInfo.tone,
    })

    // ---- linha anual (12 meses + total) ----
    const meses = [] as {
      meta: number | null
      realizado: number | null
      carteiraPrevista: number | null
    }[]
    for (let m = 1; m <= 12; m++) {
      meses.push({
        meta: converter(metaAnoTons),
        realizado: serieRealizado[m - 1],
        carteiraPrevista: null, // carteira detalhada por mês chega com a integração de pedidos abertos
      })
    }
    const linha = montarLinhaAnual(
      {
        clienteId: g.clienteId,
        codigoSap: g.codigoSap,
        nomeCliente: g.nomeCliente,
        representanteNome: g.representanteNome,
        vendedorId: g.vendedorId,
      },
      meses,
    )
    const coberturaAnual = (linha.realizadoAcumulado ?? 0) + 0 // carteira prevista integra quando disponível
    const gapComercialAnual =
      linha.metaAnual !== null ? Math.max(linha.metaAnual - coberturaAnual, 0) : null

    anual.push({
      ...linha,
      unidade,
      fonteRealizadoDisponivel: fonteRealizadoOkCliente,
      fonteCarteiraDisponivel: fonteCarteiraOk,
      gapComercialAnual: gapComercialAnual !== null ? round1(gapComercialAnual) : null,
      projecaoAnual:
        linha.realizadoAcumulado !== null
          ? round1(linha.realizadoAcumulado + (fonteCarteiraOk ? 0 : 0))
          : null,
      status,
      statusLabel: statusInfo.label,
      statusTone: statusInfo.tone,
      ano,
    })
  }

  return { mensal, anual, ano, unidade, metasIndisponiveis }
}
