// src/services/metas_sop_calc.ts
// CAMADA DE CÁLCULO CENTRALIZADA — aba "Metas S&OP — Previsto x Realizado" (Gestão de Clientes).
// Funções PURAS — nenhuma fonte de dados aqui: os indicadores são determinísticos sobre
// o snapshot MetasSopMes (meta oficial S&OP + realizado + carteira), montado pela aba.
//
// Regras fundamentais (definidas pelo usuário — P0):
//   • atingimento % = faturamento realizado ÷ meta S&OP × 100
//   • gap para meta = max(meta − realizado, 0)
//   • cobertura potencial = realizado + saldo de pedidos elegíveis com previsão de
//     faturamento DENTRO do período (carteira prevista)
//   • cobertura % = cobertura potencial ÷ meta × 100
//   • gap comercial = max(meta − cobertura potencial, 0)
//   • Pedido em carteira NÃO é faturamento realizado — grandezas sempre separadas.
//     Somente saldo NÃO faturado entra na cobertura; pedidos parcialmente faturados
//     contribuem apenas com o saldo restante (nunca contabilizados duas vezes).
//   • Meta zerada / cliente sem meta / ausência de dado → null + status apropriado.
//     Nunca NaN, nunca Infinity, nunca divisão por zero.

import type { MetasSopClienteRow } from './metas_sop_service'

/** Unidade dos indicadores — R$ (faturamento em reais) ou t (toneladas). */
export type MetasSopUnidade = 'brl' | 't'
/** Visão selecionada — mês específico ou acumulado do ano. */
export type MetasSopVisao = 'mensal' | 'anual'

/** Status possível da meta — calculado automaticamente (nunca digitado). */
export type MetasSopStatus =
  | 'META_SUPERADA'
  | 'META_ATINGIDA'
  | 'EM_LINHA'
  | 'POTENCIALMENTE_COBERTA'
  | 'NECESSITA_ACAO_COMERCIAL'
  | 'NECESSITA_ACAO_OPERACIONAL'
  | 'ATENCAO'
  | 'CRITICO'
  | 'SEM_FATURAMENTO'
  | 'SEM_META_DEFINIDA'
  | 'NAO_AVALIADO'

export interface MetasSopStatusInfo {
  status: MetasSopStatus
  label: string
  /** Classe de cor do badge (Tailwind) — coerente com o kit visual CIAFAL. */
  tone: 'green' | 'emerald' | 'blue' | 'amber' | 'orange' | 'red' | 'slate'
}

/** Rótulos das unidades exibidos nos filtros/indicadores da aba. */
export const METAS_SOP_UNIDADES_LABELS: Record<MetasSopUnidade, string> = {
  t: 'Toneladas (t)',
  brl: 'R$',
}

export const METAS_SOP_STATUS_INFO: Record<MetasSopStatus, MetasSopStatusInfo> = {
  META_SUPERADA: { status: 'META_SUPERADA', label: 'Meta superada', tone: 'green' },
  META_ATINGIDA: { status: 'META_ATINGIDA', label: 'Atingida', tone: 'emerald' },
  EM_LINHA: { status: 'EM_LINHA', label: 'Em linha', tone: 'blue' },
  POTENCIALMENTE_COBERTA: {
    status: 'POTENCIALMENTE_COBERTA',
    label: 'Potencialmente coberta',
    tone: 'blue',
  },
  NECESSITA_ACAO_COMERCIAL: {
    status: 'NECESSITA_ACAO_COMERCIAL',
    label: 'Necessita ação comercial',
    tone: 'amber',
  },
  NECESSITA_ACAO_OPERACIONAL: {
    status: 'NECESSITA_ACAO_OPERACIONAL',
    label: 'Necessita ação operacional',
    tone: 'orange',
  },
  ATENCAO: { status: 'ATENCAO', label: 'Atenção', tone: 'amber' },
  CRITICO: { status: 'CRITICO', label: 'Crítico', tone: 'red' },
  SEM_FATURAMENTO: { status: 'SEM_FATURAMENTO', label: 'Sem faturamento', tone: 'red' },
  SEM_META_DEFINIDA: { status: 'SEM_META_DEFINIDA', label: 'Sem meta definida', tone: 'slate' },
  NAO_AVALIADO: { status: 'NAO_AVALIADO', label: 'Não avaliado', tone: 'slate' },
}

// ---------------------------------------------------------------------------
// Utilidades seguras
// ---------------------------------------------------------------------------

/** Divisão segura: retorna null quando denominador ≤ 0 (nunca NaN/Infinity). */
export function razaoSegura(
  numerador: number | null | undefined,
  denominador: number | null | undefined,
): number | null {
  if (numerador === null || numerador === undefined || !isFinite(numerador)) return null
  if (denominador === null || denominador === undefined || !isFinite(denominador)) return null
  if (denominador <= 0) return null
  return (numerador / denominador) * 100
}

/** Arredonda a 1 casa decimal — evita ruído de ponto flutuante nos % e volumes. */
export function round1(v: number | null): number | null {
  if (v === null || !isFinite(v)) return null
  return Math.round(v * 10) / 10
}

/** max(a − b, 0) seguro — null em qualquer entrada. */
export function gapPositivo(
  meta: number | null | undefined,
  realizado: number | null | undefined,
): number | null {
  if (meta === null || meta === undefined || !isFinite(meta)) return null
  const r = realizado ?? 0
  if (!isFinite(r)) return null
  return Math.max(meta - r, 0)
}

// ---------------------------------------------------------------------------
// Indicadores centrais de um cliente em um período
// ---------------------------------------------------------------------------

export interface MetasSopIndicadores {
  meta: number | null
  /** Meta esperada até a data atual (rateio por dias úteis) — null em período fechado/futuro. */
  metaEsperadaAteHoje: number | null
  realizado: number | null
  /** % atingimento — realizado ÷ meta × 100 (null quando sem meta). */
  atingimentoPercent: number | null
  /** Pedidos em carteira (saldo não faturado, total do período). */
  carteiraSaldo: number | null
  /** Parcela da carteira com previsão de faturamento DENTRO do período. */
  carteiraPrevistaPeriodo: number | null
  /** Parcela da carteira com previsão de faturamento FORA do período (meses seguintes). */
  carteiraPrevistaFutura: number | null
  /** Parcela da carteira ATRASADA (data prevista já venceu, ainda não faturada). */
  carteiraAtrasada: number | null
  /** Cobertura potencial = realizado + carteiraPrevistaPeriodo (saldo não faturado). */
  coberturaPotencial: number | null
  /** Cobertura % = cobertura potencial ÷ meta × 100 (null quando sem meta). */
  coberturaPercent: number | null
  /** Gap para meta = max(meta − realizado, 0). */
  gapParaMeta: number | null
  /** Gap comercial = max(meta − cobertura potencial, 0). */
  gapComercial: number | null
  /** Dias úteis do período / transcorridos (andamento do mês). */
  diasUteisTotais: number | null
  diasUteisTranscorridos: number | null
}

export interface MetasSopClienteInput {
  clienteId: string
  codigoSap: string
  nomeCliente: string
  representanteNome: string
  vendedorId: string
  /** Meta S&OP oficial do período (aprovada quando existir). */
  meta: number | null
  /** Faturamento realizado no período (fonte SAP/QLIK). */
  realizado: number | null
  /** Pedidos em carteira (saldo não faturado) com previsão por mês de faturamento. */
  carteira: MetasSopCarteiraPedido[]
  /** Contexto de andamento — null quando o período não está em curso. */
  diasUteisTotais: number | null
  diasUteisTranscorridos: number | null
  /** Mês de referência do período (1–12) — separa carteira prevista dentro/fora dele. */
  mesReferencia?: number
}

/** Pedido em carteira — saldo não faturado de um pedido SAP aberto. */
export interface MetasSopCarteiraPedido {
  pedidoNumero: string
  /** Saldo ainda não faturado do pedido (grandeza da unidade ativa). */
  saldo: number
  /** Mês (1–12) da previsão de faturamento do saldo. */
  mesPrevisaoFaturamento: number
  /** true quando a data prevista já venceu e o saldo segue não faturado. */
  atrasado: boolean
  /** true quando parte do pedido já foi faturada — saldo aqui é só o restante. */
  parcialmenteFaturado: boolean
}

/**
 * Núcleo de cálculo de um cliente em um período. Todas as grandezas chegam já
 * convertidas para a unidade ativa (R$ ou t) — esta função não converte.
 */
export function calcularIndicadoresCliente(input: MetasSopClienteInput): MetasSopIndicadores {
  const meta = input.meta !== null && isFinite(input.meta) ? input.meta : null
  const realizado = input.realizado !== null && isFinite(input.realizado) ? input.realizado : null

  // Carteira: soma somente saldos válidos, separando mês da previsão.
  let saldoTotal = 0
  let previstoPeriodo = 0
  let previstoFuturo = 0
  let atrasada = 0
  let temCarteira = false
  for (const p of input.carteira ?? []) {
    const mesRef = input.mesReferencia
    if (!p || !isFinite(p.saldo) || p.saldo <= 0) continue
    temCarteira = true
    saldoTotal += p.saldo
    if (mesRef !== undefined && p.mesPrevisaoFaturamento === mesRef) previstoPeriodo += p.saldo
    else previstoFuturo += p.saldo
    if (p.atrasado) atrasada += p.saldo
  }

  const temMeta = meta !== null && meta > 0
  const temRealizado = realizado !== null && realizado > 0

  const atingimentoPercent = temMeta ? razaoSegura(realizado ?? 0, meta) : null
  const coberturaPotencial = (realizado ?? 0) + previstoPeriodo
  const coberturaPercent = temMeta ? razaoSegura(coberturaPotencial, meta) : null
  const gapParaMeta = temMeta ? gapPositivo(meta, realizado ?? 0) : null
  const gapComercial = temMeta ? gapPositivo(meta, coberturaPotencial) : null

  // Meta esperada até hoje: rateio linear por dias úteis transcorridos.
  // null quando período fechado (transcorridos = totais → própria meta) ou futuro.
  const duTot = input.diasUteisTotais
  const duTrans = input.diasUteisTranscorridos
  let metaEsperadaAteHoje: number | null = null
  if (temMeta && duTot !== null && duTrans !== null && duTot > 0 && duTrans >= 0) {
    metaEsperadaAteHoje = duTrans >= duTot ? meta : round1((meta * duTrans) / duTot)
  }

  return {
    meta,
    metaEsperadaAteHoje,
    realizado,
    atingimentoPercent: round1(atingimentoPercent),
    carteiraSaldo: temCarteira ? round1(saldoTotal) : null,
    carteiraPrevistaPeriodo: previstoPeriodo > 0 ? round1(previstoPeriodo) : null,
    carteiraPrevistaFutura: previstoFuturo > 0 ? round1(previstoFuturo) : null,
    carteiraAtrasada: atrasada > 0 ? round1(atrasada) : null,
    coberturaPotencial: round1(coberturaPotencial),
    coberturaPercent: round1(coberturaPercent),
    gapParaMeta: gapParaMeta !== null ? round1(gapParaMeta) : null,
    gapComercial: gapComercial !== null ? round1(gapComercial) : null,
    diasUteisTotais: duTot,
    diasUteisTranscorridos: duTrans,
  }
}

/**
 * Status da meta — automático, considerando andamento do mês (dias úteis
 * transcorridos/restantes) e não apenas o % realizado.
 */
export function calcularStatusMeta(
  ind: MetasSopIndicadores,
  ctx: { periodoEmCurso: boolean; temDadoRealizado: boolean; temMeta: boolean },
): MetasSopStatus {
  if (!ctx.temMeta || ind.meta === null || ind.meta <= 0) return 'SEM_META_DEFINIDA'
  if (!ctx.temDadoRealizado && (ind.carteiraPrevistaPeriodo ?? 0) <= 0) return 'SEM_FATURAMENTO'

  const ating = ind.atingimentoPercent ?? 0
  const cob = ind.coberturaPercent ?? 0
  const atrasada = ind.carteiraAtrasada ?? 0

  // Sem andamento (período fechado/futuro): julga só pelo realizado/cobertura.
  if (!ctx.periodoEmCurso) {
    if (ating >= 100) return 'META_SUPERADA'
    if (ating >= 99) return 'META_ATINGIDA'
    if (cob >= 95) return 'POTENCIALMENTE_COBERTA'
    if (cob >= 70) return 'ATENCAO'
    return 'CRITICO'
  }

  // Período em curso — pondera o estágio do mês via meta esperada até hoje.
  const esperada = ind.metaEsperadaAteHoje ?? 0
  if (ating >= 100) return 'META_SUPERADA'
  if (ating >= 99) return 'META_ATINGIDA'
  // No ritmo (realizado ≥ esperado até hoje e cobertura ≥ esperado).
  if (cob >= 100) return 'POTENCIALMENTE_COBERTA'
  if (cob >= esperada && esperada > 0 && cob >= 60) return 'EM_LINHA'
  if (ating >= esperada && esperada > 0) return 'EM_LINHA'
  // Atrasada + cobertura insuficiente: depende de quem resolve.
  if (atrasada > 0 && cob < 80) return 'NECESSITA_ACAO_OPERACIONAL'
  if (cob >= 70) return 'NECESSITA_ACAO_COMERCIAL'
  return 'CRITICO'
}

/** Projeção = realizado + carteira prevista do período (+ futura, na visão anual). */
export function calcularProjecao(
  realizado: number | null,
  carteiraPrevistaPeriodo: number | null,
  carteiraPrevistaFutura?: number | null,
  visao: MetasSopVisao = 'mensal',
): number | null {
  const r = realizado ?? 0
  if (!isFinite(r)) return null
  const p = carteiraPrevistaPeriodo ?? 0
  if (!isFinite(p)) return null
  if (visao === 'anual') {
    const f = carteiraPrevistaFutura ?? 0
    if (!isFinite(f)) return null
    return round1(r + p + f)
  }
  return round1(r + p)
}

// ---------------------------------------------------------------------------
// Dias úteis (seg–sex, sem feriados nesta fatia) — rateio da meta
// ---------------------------------------------------------------------------

export function diasUteisNoMes(ano: number, mes: number): number {
  const ultimoDia = new Date(ano, mes, 0).getDate()
  let total = 0
  for (let d = 1; d <= ultimoDia; d++) {
    const dow = new Date(ano, mes - 1, d).getDay()
    if (dow >= 1 && dow <= 5) total++
  }
  return total
}

/** Dias úteis transcorridos até `hoje` (inclusivo) dentro do mês. */
export function diasUteisTranscorridosNoMes(ano: number, mes: number, hoje: Date): number {
  const ultimoDia = new Date(ano, mes, 0).getDate()
  const limite =
    hoje.getFullYear() === ano && hoje.getMonth() + 1 === mes
      ? hoje.getDate()
      : hoje > new Date(ano, mes - 1, ultimoDia)
        ? ultimoDia
        : 0
  let total = 0
  for (let d = 1; d <= limite; d++) {
    const dow = new Date(ano, mes - 1, d).getDay()
    if (dow >= 1 && dow <= 5) total++
  }
  return total
}

// ---------------------------------------------------------------------------
// Conversão de unidade (t ↔ R$) — somente onde há preço médio conhecido
// ---------------------------------------------------------------------------

/** Converte toneladas → R$ usando preço médio por tonelada (null quando desconhecido). */
export function tonsParaBRL(tons: number | null, precoMedioTonBRL: number | null): number | null {
  if (tons === null || !isFinite(tons) || precoMedioTonBRL === null || precoMedioTonBRL <= 0)
    return null
  return Math.round(tons * precoMedioTonBRL * 100) / 100
}

// ---------------------------------------------------------------------------
// Agregação anual (visão matriz Jan–Dez)
// ---------------------------------------------------------------------------

export interface MetasSopLinhaAnual {
  clienteId: string
  codigoSap: string
  nomeCliente: string
  representanteNome: string
  vendedorId: string
  /** Meta S&OP por mês (1–12) — null quando o cliente não tem meta no mês. */
  metaMensal: Array<number | null>
  /** Realizado por mês (1–12) — null = mês sem faturamento (futuro: sempre null). */
  realizadoMensal: Array<number | null>
  /** Carteira prevista para faturar no mês (saldo não faturado). */
  carteiraPrevistaMensal: Array<number | null>
  metaAnual: number | null
  realizadoAcumulado: number | null
  atingimentoAcumuladoPercent: number | null
  gapAnualParaMeta: number | null
}

/** Monta a linha anual de um cliente a partir dos meses já calculados. */
export function montarLinhaAnual(
  base: Pick<
    MetasSopClienteRow,
    'clienteId' | 'codigoSap' | 'nomeCliente' | 'representanteNome' | 'vendedorId'
  >,
  meses: { meta: number | null; realizado: number | null; carteiraPrevista: number | null }[],
): MetasSopLinhaAnual {
  const metaMensal = meses.map((m) => m.meta)
  const realizadoMensal = meses.map((m) => m.realizado)
  const carteiraPrevistaMensal = meses.map((m) => m.carteiraPrevista)

  const somaMeta = metaMensal.reduce<number | null>((acc, v) => {
    if (v === null) return acc
    return (acc ?? 0) + v
  }, null)
  const somaRealizado = realizadoMensal.reduce<number | null>((acc, v) => {
    if (v === null) return acc
    return (acc ?? 0) + v
  }, null)
  const gapAnual = somaMeta !== null ? gapPositivo(somaMeta, somaRealizado ?? 0) : null

  return {
    clienteId: base.clienteId,
    codigoSap: base.codigoSap,
    nomeCliente: base.nomeCliente,
    representanteNome: base.representanteNome,
    vendedorId: base.vendedorId,
    metaMensal,
    realizadoMensal,
    carteiraPrevistaMensal,
    metaAnual: somaMeta,
    realizadoAcumulado: somaRealizado,
    atingimentoAcumuladoPercent: round1(razaoSegura(somaRealizado ?? 0, somaMeta)),
    gapAnualParaMeta: gapAnual !== null ? round1(gapAnual) : null,
  }
}
