// src/services/metas_sop_service.ts
// Serviço da aba "Metas S&OP — Previsto x Realizado" (Gestão de Clientes — CRM 360º CIAFAL).
//
// FONTES (reuso — nenhuma base de planejamento nova é criada):
//   • Metas oficiais S&OP: sop2027Service.getGrid() (coleções/metoverrides já existentes) —
//     metaAprovada quando existir, senão metaVendedor, senão metaIA (metaRealista da IA).
//     A meta do planejamento é ANUAL e é distribuída ÷12 por mês (regra oficial do S&OP).
//   • Faturamento realizado (SAP/QLIK): mockNFsCliente — MESMA fonte de verdade do S&OP 2027
//     (statusEntrega 'Entregue'/'Faturada').
//   • Pedidos em carteira (saldo não faturado): a integração disponível expõe somente
//     documentos JÁ faturados — enquanto pedidos abertos não chegarem, fonteCarteira fica
//     indisponível e a UI exibe "Integração pendente — dados indisponíveis".
//     Nenhum valor é inventado.
//
// RBAC: representante (VENDEDOR / REPRESENTANTE_EXTERNO) vê somente a própria carteira —
// o serviço de metas S&OP 2027 já filtra por userRole/userId.

import { sop2027Service } from './sop2027_service'
import { mockClientes, mockNFsCliente } from '@/data/mockCommercialData'
import type { SopGridRow } from '@/types/sop2027'
import {
  calcularIndicadoresCliente,
  calcularProjecao,
  calcularStatusMeta,
  diasUteisNoMes,
  diasUteisTranscorridosNoMes,
  montarLinhaAnual,
  METAS_SOP_STATUS_INFO,
  round1,
  type MetasSopCarteiraPedido,
  type MetasSopIndicadores,
  type MetasSopStatus,
  type MetasSopUnidade,
  type MetasSopVisao,
} from './metas_sop_calc'

// Reexporta os tipos da camada de cálculo — a UI importa daqui (fonte única de tipos).
export type {
  MetasSopCarteiraPedido,
  MetasSopClienteInput,
  MetasSopIndicadores,
  MetasSopStatus,
  MetasSopStatusInfo,
  MetasSopUnidade,
  MetasSopVisao,
} from './metas_sop_calc'
export { METAS_SOP_STATUS_INFO, METAS_SOP_UNIDADES_LABELS } from './metas_sop_calc'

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
  classificacao: string | null
  /** Meta S&OP do mês (1–12) — meta anual ÷ 12; null quando o cliente não tem meta. */
  metaMensal: Array<number | null>
  /** Realizado por mês (1–12) — null = mês sem faturamento (futuro: sempre null). */
  realizadoMensal: Array<number | null>
  /** Carteira prevista para faturar no mês (saldo não faturado) — null quando indisponível. */
  carteiraPrevistaMensal: Array<number | null>
  /** true quando o mês é futuro (nunca há faturamento simulado). */
  mesFuturo: Array<boolean>
  metaAnual: number | null
  realizadoAcumulado: number | null
  atingimentoAcumuladoPercent: number | null
  /** Carteira prevista ainda pendente de faturamento no restante do ano. */
  carteiraPrevistaAcumulada: number | null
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
  /** Uma linha por cliente com meta no ano (visão anual matricial Jan–Dez). */
  anual: MetasSopAnoLinha[]
  /** Lista única de representantes presentes no resultado (filtro da aba). */
  representantes: string[]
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
 * indisponível (a UI mostra o aviso explícito, sem inventar dados).
 * Quando a integração de pedidos abertos for ligada, populamos
 * MetasSopCarteiraPedido[] aqui — os cálculos da camada central já suportam.
 */
function carregarCarteiraCliente(
  _clienteId: string,
  _mes: number,
): { disponivel: boolean; pedidos: MetasSopCarteiraPedido[] } {
  return { disponivel: false, pedidos: [] }
}

/** Distribui a meta anual em 12 parcelas mensais (÷12), ajustando o resíduo em dezembro. */
function distribuirMetaMensal(metaAnual: number | null): Array<number | null> {
  if (metaAnual === null || !isFinite(metaAnual) || metaAnual <= 0) return Array(12).fill(null)
  const parcela = metaAnual / 12
  const serie: number[] = []
  for (let m = 0; m < 12; m++) {
    serie.push(m < 11 ? parcela : metaAnual - parcela * 11)
  }
  return serie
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

  // 3. Conversão meta t → R$ (quando unidade = R$). Sem preço médio → sem valor em R$.
  const converter = (v: number | null): number | null => {
    if (v === null) return null
    if (unidade === 't') return round1(v)
    if (precoMedioTon === null) return null
    return round1(v * precoMedioTon)
  }

  const mensal: MetasSopClienteRow[] = []
  const anual: MetasSopAnoLinha[] = []
  const representantes = new Set<string>()

  // Meses FUTUROS do ano corrente (ou anos futuros) — nunca faturamento simulado.
  const anoFuturo = ano > hoje.getFullYear()
  const mesFuturoSelecionado = hoje.getFullYear() === ano ? mes > hoje.getMonth() + 1 : anoFuturo
  const mesPassado =
    hoje.getFullYear() > ano || (hoje.getFullYear() === ano && mes < hoje.getMonth() + 1)

  const duTotais = diasUteisNoMes(ano, mes)
  const duTranscorridos = mesFuturoSelecionado ? 0 : diasUteisTranscorridosNoMes(ano, mes, hoje)
  const emCurso = !mesPassado && !mesFuturoSelecionado && hoje.getFullYear() === ano

  // Mês corrente em 1–12 (para separar carteira/projeção do restante do ano).
  const mesCorrente = hoje.getFullYear() === ano ? hoje.getMonth() + 1 : anoFuturo ? 0 : 13

  for (const g of grid) {
    const metaAnoTons = metaOficial(g)
    if (g.representanteNome) representantes.add(g.representanteNome)

    const serieRealizado = realizadoPorMes.get(g.clienteId) ?? Array(12).fill(null)
    const realizadoMes = serieRealizado[mes - 1] ?? null
    const fonteRealizadoOkCliente = fonteRealizadoOk.get(g.clienteId) ?? false
    const { disponivel: fonteCarteiraOk, pedidos: carteira } = carregarCarteiraCliente(
      g.clienteId,
      mes,
    )

    // Meta mensal = meta anual oficial ÷ 12 (regra oficial do S&OP).
    const metaSerieTons = distribuirMetaMensal(metaAnoTons)
    const metaMes = converter(metaSerieTons[mes - 1] ?? null)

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
      mesReferencia: mes,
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

    // ---- linha anual (12 meses + totais) ----
    const metaMensalConvertida = metaSerieTons.map((v) => converter(v))
    const realizadoMensal = serieRealizado
    const carteiraPrevistaMensal: Array<number | null> = Array(12).fill(
      fonteCarteiraOk ? null : null,
    ) // detalhamento por mês chega com a integração de pedidos abertos
    const mesFuturoFlag = metaSerieTons.map((_, i) => {
      if (anoFuturo) return true
      if (hoje.getFullYear() !== ano) return false
      return i + 1 > hoje.getMonth() + 1
    })

    const base = {
      clienteId: g.clienteId,
      codigoSap: g.codigoSap,
      nomeCliente: g.nomeCliente,
      representanteNome: g.representanteNome,
      vendedorId: g.vendedorId,
    }
    const meses = metaMensalConvertida.map((meta, i) => ({
      meta,
      realizado: mesFuturoFlag[i] ? null : (realizadoMensal[i] ?? null),
      carteiraPrevista: carteiraPrevistaMensal[i],
    }))
    const linha = montarLinhaAnual(base, meses)

    // Carteira prevista restante no ano (meses >= corrente) — hoje indisponível (null).
    const carteiraRestante =
      fonteCarteiraOk && carteiraPrevistaMensal.some((v) => v !== null)
        ? round1(
            carteiraPrevistaMensal.reduce<number>(
              (acc, v, i) => acc + (v !== null && i + 1 >= mesCorrente ? v : 0),
              0,
            ),
          )
        : null

    const coberturaAnual = (linha.realizadoAcumulado ?? 0) + (carteiraRestante ?? 0)
    const gapComercialAnual =
      linha.metaAnual !== null ? Math.max(linha.metaAnual - coberturaAnual, 0) : null

    // Status anual: avalia o acumulado do ano (em curso quando é o ano corrente).
    const indAnual = calcularIndicadoresCliente({
      ...base,
      meta: linha.metaAnual,
      realizado: linha.realizadoAcumulado,
      carteira: [],
      diasUteisTotais: null,
      diasUteisTranscorridos: null,
      mesReferencia: undefined,
    })
    const statusAnual = calcularStatusMeta(indAnual, {
      periodoEmCurso: hoje.getFullYear() === ano,
      temDadoRealizado: (linha.realizadoAcumulado ?? 0) > 0,
      temMeta: (linha.metaAnual ?? 0) > 0,
    })
    const statusAnualInfo = METAS_SOP_STATUS_INFO[statusAnual]

    anual.push({
      ...linha,
      unidade,
      fonteRealizadoDisponivel: fonteRealizadoOkCliente,
      fonteCarteiraDisponivel: fonteCarteiraOk,
      classificacao: g.classificacao ?? null,
      mesFuturo: mesFuturoFlag,
      carteiraPrevistaAcumulada: carteiraRestante,
      gapComercialAnual: gapComercialAnual !== null ? round1(gapComercialAnual) : null,
      projecaoAnual: calcularProjecao(linha.realizadoAcumulado, carteiraRestante, null, 'mensal'),
      status: statusAnual,
      statusLabel: statusAnualInfo.label,
      statusTone: statusAnualInfo.tone,
      ano,
    })
  }

  return {
    mensal,
    anual,
    representantes: Array.from(representantes).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    ano,
    unidade,
    metasIndisponiveis,
  }
}
