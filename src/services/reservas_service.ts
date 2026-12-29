// src/services/reservas_service.ts
// Gestão de Reservas (Suprimentos) — fatia 1.
// Persistência própria no PocketBase + ADAPTADOR de integração SAP como ponto de plug futuro.
// NUNCA gerar número fictício de reserva SAP: reservas não integradas têm identificação
// interna do HUB (prefixo HUB-) e status próprio (AGUARDANDO_INTEGRACAO_SAP).

import pb from '@/lib/pocketbase/client'
import type {
  ReservaCabecalho,
  ReservaItem,
  ReservaFiltros,
  ReservasCardContagem,
  CatalogoMaterial,
  ReservasParametros,
  ReservaAcaoResultado,
  EvolucaoPonto,
  DepartamentoContagem,
} from '@/types/reservas'

/** Cores dos badges por status (Tailwind) — usado em Minhas Reservas, Consulta Geral e Histórico. */
export const STATUS_CORES: Record<string, string> = {
  RASCUNHO: 'bg-slate-100 text-slate-700 border-slate-200',
  AGUARDANDO_INTEGRACAO_SAP: 'bg-amber-100 text-amber-800 border-amber-200',
  CRIADA_NO_SAP: 'bg-sky-100 text-sky-800 border-sky-200',
  EM_SEPARACAO: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  PARCIALMENTE_ATENDIDA: 'bg-violet-100 text-violet-800 border-violet-200',
  DISPONIVEL_RETIRADA: 'bg-cyan-100 text-cyan-800 border-cyan-200',
  ATENDIDA: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  CANCELADA: 'bg-rose-100 text-rose-800 border-rose-200',
  RECUSADA: 'bg-rose-100 text-rose-800 border-rose-200',
  AGUARDANDO_APROVACAO: 'bg-yellow-100 text-yellow-800 border-yellow-200',
}

/** Rótulos PT-BR dos status (seção 15 do escopo). */
export const STATUS_LABEL: Record<string, string> = {
  RASCUNHO: 'Rascunho',
  AGUARDANDO_INTEGRACAO_SAP: 'Aguardando integração SAP',
  CRIADA_NO_SAP: 'Criada no SAP',
  EM_SEPARACAO: 'Em separação',
  PARCIALMENTE_ATENDIDA: 'Parcialmente atendida',
  DISPONIVEL_RETIRADA: 'Disponível p/ retirada',
  ATENDIDA: 'Atendida',
  CANCELADA: 'Cancelada',
  RECUSADA: 'Recusada',
  AGUARDANDO_APROVACAO: 'Aguardando aprovação',
}

/** Status usado ao "salvar como reserva final" (sem número SAP nesta fatia). */
export const GERAR_RESERVA_FINAL_STATUS = 'AGUARDANDO_INTEGRACAO_SAP'

/** Estoque disponível do material (total ou por depósito). */
export function calcularEstoqueDisponivel(
  material: CatalogoMaterial | null | undefined,
  deposito?: string,
): number {
  if (!material) return 0
  if (deposito) {
    return material.estoqueDepositos
      .filter((e) => e.deposito === deposito)
      .reduce((acc, e) => acc + (e.quantidade ?? 0), 0)
  }
  return material.estoqueDepositos.reduce((acc, e) => acc + (e.quantidade ?? 0), 0)
}

/** Classificação visual do estoque: verde (saudável), amarelo (baixo), vermelho (sem estoque). */
export function classificarEstoque(quantidade: number): 'verde' | 'amarelo' | 'vermelho' {
  if (quantidade <= 0) return 'vermelho'
  if (quantidade < 10) return 'amarelo'
  return 'verde'
}

/** Saldo pendente de atendimento de um item (nunca negativo). */
export function saldoPendente(
  item: Pick<ReservaItem, 'quantidade' | 'quantidadeAtendida'>,
): number {
  return Math.max(0, (item.quantidade ?? 0) - (item.quantidadeAtendida ?? 0))
}

/**
 * Saldo pendente total de um conjunto de itens de uma reserva (função de módulo,
 * usada por Minhas Reservas e Consulta Geral).
 */
export function saldoPendenteTotal(
  itens: Array<Pick<ReservaItem, 'quantidade' | 'quantidadeAtendida'>> | ReservaItem[],
): number {
  if (!Array.isArray(itens)) return 0
  return itens.reduce(
    (acc, i) => acc + Math.max(0, (i?.quantidade ?? 0) - (i?.quantidadeAtendida ?? 0)),
    0,
  )
}

export const SAP_INTEGRACAO_PENDENTE_MSG =
  'Integração SAP pendente — dados indisponíveis (reserva com identificação interna do HUB)'

const STATUS_ABERTOS = [
  'AGUARDANDO_INTEGRACAO_SAP',
  'CRIADA_NO_SAP',
  'EM_SEPARACAO',
  'PARCIALMENTE_ATENDIDA',
  'DISPONIVEL_RETIRADA',
]

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function hojeISO(): string {
  return new Date().toISOString().slice(0, 10)
}

function parseListaChaveValor(valor?: string): Array<{ codigo: string; descricao: string }> {
  if (!valor) return []
  return valor
    .split(';')
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const [codigo, ...resto] = p.split(':')
      return { codigo: codigo.trim(), descricao: resto.join(':').trim() }
    })
}

export function proximoNumeroHub(): string {
  // Identificação interna do HUB — nunca um número SAP.
  const rand = Math.random().toString(36).substring(2, 8).toUpperCase()
  return `HUB-RES-${Date.now().toString().slice(-6)}${rand}`
}

// ---------------------------------------------------------------------------
// Adaptador de integração SAP — PONTO DE PLUG FUTURO
// ---------------------------------------------------------------------------
/**
 * Interface que uma integração SAP ECC real (BAPIs MB21/MB22/MB23/MB25/MB26/MIGO/MBVR)
 * deverá implementar. Nesta fatia NÃO há backend SAP: o adaptador padrão apenas registra
 * a tentativa na trilha de auditoria (com chave de idempotência) e devolve "pendente".
 */
export interface SapReservasAdapter {
  nome: string
  /** Envia a reserva ao SAP. Implementação futura: BAPI_RESERVATION_CREATE1 (MB21). */
  criarReservaSap(
    reserva: ReservaCabecalho,
    itens: ReservaItem[],
  ): Promise<{ ok: boolean; numeroSap?: string; mensagem: string }>
  /** MB22 — alteração. */
  alterarReservaSap(numeroSap: string, payload: unknown): Promise<{ ok: boolean; mensagem: string }>
  /** MB23 — exibição. */
  exibirReservaSap(numeroSap: string): Promise<{ ok: boolean; dados?: unknown; mensagem: string }>
  /** MB25/MB26/MIGO/MBVR — atendimento/retirada. */
  atenderReservaSap(numeroSap: string, payload: unknown): Promise<{ ok: boolean; mensagem: string }>
}

class SapAdapterPendente implements SapReservasAdapter {
  nome = 'SAP ECC (pendente de integração)'
  async criarReservaSap(): Promise<{ ok: boolean; numeroSap?: string; mensagem: string }> {
    return { ok: false, mensagem: SAP_INTEGRACAO_PENDENTE_MSG }
  }
  async alterarReservaSap(): Promise<{ ok: boolean; mensagem: string }> {
    return { ok: false, mensagem: SAP_INTEGRACAO_PENDENTE_MSG }
  }
  async exibirReservaSap(): Promise<{ ok: boolean; dados?: unknown; mensagem: string }> {
    return { ok: false, mensagem: SAP_INTEGRACAO_PENDENTE_MSG }
  }
  async atenderReservaSap(): Promise<{ ok: boolean; mensagem: string }> {
    return { ok: false, mensagem: SAP_INTEGRACAO_PENDENTE_MSG }
  }
}

export let sapAdapter: SapReservasAdapter = new SapAdapterPendente()

/** Registra a tentativa de integração na trilha de auditoria (idempotente por chave). */
async function registrarAuditoria(
  entidade: string,
  entidadeId: string,
  acao: string,
  usuario?: { id?: string; name?: string },
  detalhes?: unknown,
  idempotenciaChave?: string,
): Promise<void> {
  try {
    await pb.collection('reservas_audit').create({
      entidade,
      entidade_id: entidadeId,
      acao,
      usuario_id: usuario?.id ?? '',
      usuario_nome: usuario?.name ?? '',
      detalhes: detalhes ? JSON.stringify(detalhes) : '',
      idempotencia_chave: idempotenciaChave ?? '',
    })
  } catch (err: any) {
    // Violação de índice único de idempotência = chamada repetida: ignorar (é o objetivo).
    const status = err?.status ?? err?.response?.status
    if (status !== 400) console.warn('[reservas] auditoria não registrada', err)
  }
}

// ---------------------------------------------------------------------------
// Serviço
// ---------------------------------------------------------------------------
class ReservasService {
  // ----- Parametrizações ---------------------------------------------------
  async getParametros(): Promise<ReservasParametros> {
    try {
      const recs = await pb.collection('reservas_parametros').getList(1, 100, {
        filter: 'ativo = true',
      })
      const map = new Map<string, string>()
      for (const r of recs.items) map.set(r.chave, r.valor || '')
      return {
        tiposMovimento: parseListaChaveValor(map.get('RESERVAS_TIPOS_MOVIMENTO')),
        empresaPadrao: map.get('RESERVAS_EMPRESA_PADRAO') || '1000 - CIAFAL Ferro & Aço',
        centros: parseListaChaveValor(map.get('RESERVAS_CENTROS')),
        depositos: parseListaChaveValor(map.get('RESERVAS_DEPOSITOS')),
        integracaoSapStatus: map.get('RESERVAS_INTEGRACAO_SAP') || 'PENDENTE',
      }
    } catch {
      return {
        tiposMovimento: [],
        empresaPadrao: '1000 - CIAFAL Ferro & Aço',
        centros: [],
        depositos: [],
        integracaoSapStatus: 'PENDENTE',
      }
    }
  }

  // ----- Catálogo de materiais (catálogo local do HUB) ----------------------
  async getCatalogo(): Promise<CatalogoMaterial[]> {
    try {
      const recs = await pb.collection('catalogo_materiais').getFullList({
        filter: 'ativo = true',
        sort: 'codigo',
      })
      return recs.map((r) => ({
        id: r.id,
        codigo: r.codigo,
        descricao: r.descricao,
        tipo: r.tipo || 'OUTROS',
        unidade: r.unidade,
        grupoMateria: r.grupo_materia || '',
        estoqueDepositos: this.parseEstoques(r.estoque_depositos),
        estoqueTotal: r.estoque_total ?? 0,
      }))
    } catch {
      return []
    }
  }

  private parseEstoques(json?: string): Array<{ deposito: string; quantidade: number }> {
    if (!json) return []
    try {
      const parsed = JSON.parse(json)
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }

  // ----- Cabeçalhos ---------------------------------------------------------
  async getReservas(filtros?: ReservaFiltros): Promise<ReservaCabecalho[]> {
    const conds: string[] = []
    if (filtros?.status?.length) {
      conds.push(`(${filtros.status.map((s) => `status="${s}"`).join(' || ')})`)
    }
    if (filtros?.empresa) conds.push(`empresa="${filtros.empresa}"`)
    if (filtros?.centro) conds.push(`centro="${filtros.centro}"`)
    if (filtros?.deposito) conds.push(`deposito="${filtros.deposito}"`)
    if (filtros?.departamento) conds.push(`requisitante_departamento="${filtros.departamento}"`)
    if (filtros?.requisitanteId) conds.push(`requisitante_id="${filtros.requisitanteId}"`)
    if (filtros?.tipoMovimento) conds.push(`tipo_movimento="${filtros.tipoMovimento}"`)
    if (filtros?.prioridade) conds.push(`prioridade="${filtros.prioridade}"`)
    if (filtros?.dataDe) conds.push(`data_solicitacao >= "${filtros.dataDe}"`)
    if (filtros?.dataAte) conds.push(`data_solicitacao <= "${filtros.dataAte}"`)
    // Filtro por material aplica-se em nível de itens (resolvido pelo chamador via ids)
    let candidatos: ReservaCabecalho[] = []
    if (filtros?.material) {
      const itens = await pb.collection('reservas_itens').getFullList({
        filter: `material_codigo ~ "${filtros.material}" || material_descricao ~ "${filtros.material}"`,
      })
      const ids = Array.from(new Set(itens.map((i) => i.reserva_id)))
      if (ids.length === 0) return []
      candidatos = await Promise.all(ids.map((id) => this.buscarPorId(id).catch(() => null)))
      candidatos = candidatos.filter(Boolean) as ReservaCabecalho[]
    } else {
      const recs = await pb.collection('reservas_cab').getFullList({
        ...(conds.length ? { filter: conds.join(' && ') } : {}),
        sort: '-created',
      })
      candidatos = recs.map((r) => this.mapCabecalho(r))
    }
    if (filtros?.somenteMinhas && filtros?.usuarioId) {
      candidatos = candidatos.filter((r) => r.requisitanteId === filtros.usuarioId)
    }
    return candidatos
  }

  private mapCabecalho(r: any): ReservaCabecalho {
    return {
      id: r.id,
      numeroHub: r.numero_hub,
      numeroSap: r.numero_sap || '',
      status: r.status,
      prioridade: r.prioridade,
      requisitanteId: r.requisitante_id,
      requisitanteNome: r.requisitante_nome,
      requisitanteDepartamento: r.requisitante_departamento || '',
      criadoPorId: r.criado_por_id,
      criadoPorNome: r.criado_por_nome,
      empresa: r.empresa,
      centro: r.centro,
      deposito: r.deposito || '',
      centroCusto: r.centro_custo || '',
      ordem: r.ordem || '',
      tipoMovimento: r.tipo_movimento,
      dataSolicitacao: (r.data_solicitacao || '').slice(0, 10),
      dataNecessidade: (r.data_necessidade || '').slice(0, 10),
      justificativa: r.justificativa || '',
      observacoes: r.observacoes || '',
      integracaoSapStatus: r.integracao_sap_status || 'PENDENTE',
      integracaoSapMensagem: r.integracao_sap_mensagem || '',
      canceladoPor: r.cancelado_por || '',
      canceladoEm: r.cancelado_em || '',
      cancelamentoMotivo: r.cancelamento_motivo || '',
      alteracaoSolicitadaPor: r.alteracao_solicitada_por || '',
      alteracaoSolicitadaEm: r.alteracao_solicitada_em || '',
      criadoEm: r.created,
      atualizadoEm: r.updated,
    }
  }

  async buscarPorId(id: string): Promise<ReservaCabecalho | null> {
    const r = await pb.collection('reservas_cab').getOne(id)
    return this.mapCabecalho(r)
  }

  async getItens(reservaId: string): Promise<ReservaItem[]> {
    const recs = await pb.collection('reservas_itens').getFullList({
      filter: `reserva_id="${reservaId}"`,
      sort: 'numero_item',
    })
    return recs.map((i) => ({
      id: i.id,
      reservaId: i.reserva_id,
      numeroItem: i.numero_item,
      materialCodigo: i.material_codigo,
      materialDescricao: i.material_descricao,
      unidade: i.unidade,
      quantidade: i.quantidade ?? 0,
      quantidadeAtendida: i.quantidade_atendida ?? 0,
      deposito: i.deposito || '',
      dataNecessidade: (i.data_necessidade || '').slice(0, 10),
      centroCusto: i.centro_custo || '',
      destinatario: i.destinatario || '',
      observacao: i.observacao || '',
    }))
  }

  async getReservaCompleta(
    id: string,
  ): Promise<{ cabecalho: ReservaCabecalho; itens: ReservaItem[] } | null> {
    const cab = await this.buscarPorId(id)
    if (!cab) return null
    const itens = await this.getItens(id)
    return { cabecalho: cab, itens }
  }

  /** Salva rascunho ou envia como reserva final (status AGUARDANDO_INTEGRACAO_SAP).
   */
  async salvarReserva(payload: {
    cabecalho: Omit<
      ReservaCabecalho,
      'id' | 'numeroHub' | 'numeroSap' | 'criadoEm' | 'atualizadoEm'
    >
    itens: Omit<ReservaItem, 'id' | 'reservaId'>[]
    final: boolean
    usuario: { id?: string; name?: string }
    reservaIdExistente?: string
  }): Promise<ReservaAcaoResultado> {
    const erros = this.validar(payload.cabecalho, payload.itens, payload.final)
    if (erros.length) return { ok: false, erros }
    const status = payload.final ? 'AGUARDANDO_INTEGRACAO_SAP' : 'RASCUNHO'
    const usuario = { id: payload.usuario.id, name: payload.usuario.name }
    const dadosCab = this.toDadosCab(payload.cabecalho, usuario, status)
    try {
      // ----- Atualização de reserva existente (rascunho) ----------------------
      if (payload.reservaIdExistente) {
        const reservaId = payload.reservaIdExistente
        await pb.collection('reservas_cab').update(reservaId, dadosCab)
        await this.recriarItens(reservaId, payload.itens)
        await registrarAuditoria(
          'reservas_cab',
          reservaId,
          payload.final ? 'ENVIAR' : 'EDITAR_RASCUNHO',
          usuario,
          { status },
        )
        const existente = await this.buscarPorId(reservaId)
        return { ok: true, reservaId, numeroHub: existente?.numeroHub }
      }
      // ----- Criação ---------------------------------------------------------
      const numeroHub = proximoNumeroHub()
      const rec = await pb.collection('reservas_cab').create({
        ...dadosCab,
        numero_hub: numeroHub,
        numero_sap: '', // NUNCA gerar número SAP fictício
      })
      await this.recriarItens(rec.id, payload.itens)
      await registrarAuditoria(
        'reservas_cab',
        rec.id,
        payload.final ? 'ENVIAR' : 'SALVAR_RASCUNHO',
        usuario,
        { numeroHub },
      )
      // Tentativa de integração via adaptador (registra pendência real, sem simular SAP)
      if (payload.final) {
        const resultado = await sapAdapter.criarReservaSap(
          { ...payload.cabecalho, id: rec.id, numeroHub, numeroSap: '' } as ReservaCabecalho,
          payload.itens as ReservaItem[],
        )
        await registrarAuditoria(
          'reservas_cab',
          rec.id,
          'SAP_TENTATIVA_INTEGRACAO',
          usuario,
          { adapter: sapAdapter.nome, resultado },
          `sap_create:${rec.id}:${payload.cabecalho.dataSolicitacao || hojeISO()}`,
        )
        if (resultado.ok && resultado.numeroSap) {
          await pb.collection('reservas_cab').update(rec.id, {
            numero_sap: resultado.numeroSap,
            status: 'CRIADA_NO_SAP',
            integracao_sap_status: 'OK',
            integracao_sap_mensagem: '',
          })
        }
      }
      return { ok: true, reservaId: rec.id, numeroHub }
    } catch (err: any) {
      console.error('[reservas] erro ao salvar reserva', err)
      return { ok: false, erros: [err?.message || 'Erro ao salvar a reserva no HUB.'] }
    }
  }

  private toDadosCab(
    cab: Omit<ReservaCabecalho, 'id' | 'numeroHub' | 'numeroSap' | 'criadoEm' | 'atualizadoEm'>,
    usuario: { id?: string; name?: string },
    status: string,
  ): Record<string, unknown> {
    return {
      status,
      prioridade: cab.prioridade,
      requisitante_id: cab.requisitanteId,
      requisitante_nome: cab.requisitanteNome,
      requisitante_departamento: cab.requisitanteDepartamento,
      criado_por_id: usuario.id ?? cab.requisitanteId,
      criado_por_nome: usuario.name ?? cab.requisitanteNome,
      empresa: cab.empresa,
      centro: cab.centro,
      deposito: cab.deposito,
      centro_custo: cab.centroCusto,
      ordem: cab.ordem,
      tipo_movimento: cab.tipoMovimento,
      data_solicitacao: cab.dataSolicitacao || hojeISO(),
      data_necessidade: cab.dataNecessidade,
      justificativa: cab.justificativa,
      observacoes: cab.observacoes,
      integracao_sap_status: 'PENDENTE',
      integracao_sap_mensagem:
        status === 'AGUARDANDO_INTEGRACAO_SAP' ? SAP_INTEGRACAO_PENDENTE_MSG : '',
    }
  }

  private async recriarItens(reservaId: string, itens: Omit<ReservaItem, 'id' | 'reservaId'>[]) {
    // Recria itens (simples e consistente para a fatia 1)
    const erros = this.validar(payload.cabecalho, payload.itens, payload.final)
    if (erros.length) return { ok: false, erros }

    const status = payload.final ? 'AGUARDANDO_INTEGRACAO_SAP' : 'RASCUNHO'
    let reservaId = payload.reservaIdExistente
    let numeroHub: string

    const dadosCab: Record<string, unknown> = {
      status,
      prioridade: payload.cabecalho.prioridade,
      requisitante_id: payload.cabecalho.requisitanteId,
      requisitante_nome: payload.cabecalho.requisitanteNome,
      requisitante_departamento: payload.cabecalho.requisitanteDepartamento,
      criado_por_id: payload.usuario.id ?? payload.cabecalho.requisitanteId,
      criado_por_nome: payload.usuario.name ?? payload.cabecalho.requisitanteNome,
      empresa: payload.cabecalho.empresa,
      centro: payload.cabecalho.centro,
      deposito: payload.cabecalho.deposito,
      centro_custo: payload.cabecalho.centroCusto,
      ordem: payload.cabecalho.ordem,
      tipo_movimento: payload.cabecalho.tipoMovimento,
      data_solicitacao: payload.cabecalho.dataSolicitacao || hojeISO(),
      data_necessidade: payload.cabecalho.dataNecessidade,
      justificativa: payload.cabecalho.justificativa,
      observacoes: payload.cabecalho.observacoes,
      integracao_sap_status: 'PENDENTE',
      integracao_sap_mensagem: payload.final ? SAP_INTEGRACAO_PENDENTE_MSG : '',
    }

    if (reservaId) {
      const existente = await pb.collection('reservas_cab').getOne(reservaId)
      numeroHub = existente.numero_hub
      await pb.collection('reservas_cab').update(reservaId, dadosCab)
      // Recria itens (simples e consistente para a fatia 1)
      const antigos = await pb.collection('reservas_itens').getFullList({
        filter: `reserva_id="${reservaId}"`,
      })
      for (const antigo of antigos) await pb.collection('reservas_itens').delete(antigo.id)
      await registrarAuditoria(
        'reservas_cab',
        reservaId,
        payload.final ? 'ENVIAR' : 'EDITAR_RASCUNHO',
        payload.usuario,
        { status },
      )
    } else {
      numeroHub = proximoNumeroHub()
      const rec = await pb.collection('reservas_cab').create({
        ...dadosCab,
        numero_hub: numeroHub,
        numero_sap: '', // NUNCA gerar número SAP fictício
      })
      reservaId = rec.id
      await registrarAuditoria(
        'reservas_cab',
        reservaId,
        payload.final ? 'ENVIAR' : 'SALVAR_RASCUNHO',
        payload.usuario,
        { numeroHub },
      )
    }

    for (let idx = 0; idx < payload.itens.length; idx++) {
      const it = payload.itens[idx]
      await pb.collection('reservas_itens').create({
        reserva_id: reservaId,
        numero_item: (idx + 1) * 10,
        material_codigo: it.materialCodigo,
        material_descricao: it.materialDescricao,
        unidade: it.unidade,
        quantidade: it.quantidade,
        quantidade_atendida: 0,
        deposito: it.deposito,
        data_necessidade: it.dataNecessidade || payload.cabecalho.dataNecessidade,
        centro_custo: it.centroCusto,
        destinatario: it.destinatario,
        observacao: it.observacao,
      })
    }

    // Tentativa de integração via adaptador (registra pendência real, sem simular SAP)
    if (payload.final) {
      const resultado = await sapAdapter.criarReservaSap(
        { ...payload.cabecalho, id: reservaId, numeroHub, numeroSap: '' } as ReservaCabecalho,
        payload.itens as ReservaItem[],
      )
      await registrarAuditoria(
        'reservas_cab',
        reservaId,
        'SAP_TENTATIVA_INTEGRACAO',
        payload.usuario,
        { adapter: sapAdapter.nome, resultado },
        `sap_create:${reservaId}:${payload.cabecalho.dataSolicitacao || hojeISO()}`,
      )
      if (resultado.ok && resultado.numeroSap) {
        await pb.collection('reservas_cab').update(reservaId, {
          numero_sap: resultado.numeroSap,
          status: 'CRIADA_NO_SAP',
          integracao_sap_status: 'OK',
          integracao_sap_mensagem: '',
        })
      }
    }

    return { ok: true, reservaId, numeroHub }
  }

  // ----- Ações --------------------------------------------------------------
  async duplicarReserva(
    id: string,
    usuario: { id?: string; name?: string },
  ): Promise<ReservaAcaoResultado> {
    const completa = await this.getReservaCompleta(id)
    if (!completa) return { ok: false, erros: ['Reserva não encontrada.'] }
    const { cabecalho, itens } = completa
    return this.salvarReserva({
      cabecalho: {
        ...cabecalho,
        dataSolicitacao: hojeISO(),
        status: 'RASCUNHO',
        observacoes: cabecalho.observacoes
          ? `${cabecalho.observacoes} (duplicada de ${cabecalho.numeroHub})`
          : `Duplicada de ${cabecalho.numeroHub}`,
      },
      itens: itens.map(({ id: _i, reservaId: _r, ...rest }) => rest),
      final: false,
      usuario,
    })
  }

  async solicitarAlteracao(
    id: string,
    usuario: { id?: string; name?: string },
  ): Promise<ReservaAcaoResultado> {
    await pb.collection('reservas_cab').update(id, {
      alteracao_solicitada_por: usuario.name || '',
      alteracao_solicitada_em: new Date().toISOString(),
    })
    await registrarAuditoria('reservas_cab', id, 'SOLICITAR_ALTERACAO', usuario)
    return { ok: true, reservaId: id }
  }

  async solicitarCancelamento(
    id: string,
    usuario: { id?: string; name?: string },
    motivo: string,
  ): Promise<ReservaAcaoResultado> {
    if (!motivo?.trim()) return { ok: false, erros: ['Informe o motivo do cancelamento.'] }
    await pb.collection('reservas_cab').update(id, {
      status: 'CANCELADA',
      cancelado_por: usuario.name || '',
      cancelado_em: new Date().toISOString(),
      cancelamento_motivo: motivo,
      integracao_sap_mensagem: SAP_INTEGRACAO_PENDENTE_MSG,
    })
    await registrarAuditoria('reservas_cab', id, 'CANCELAR', usuario, { motivo })
    return { ok: true, reservaId: id }
  }

  // ----- Contagens do Dashboard ----------------------------------------------
  private estaVencida(r: ReservaCabecalho): boolean {
    return STATUS_ABERTOS.includes(r.status) && r.dataNecessidade < hojeISO()
  }

  private saldoPendenteTotal(r: ReservaCabecalho, itens: ReservaItem[]): number {
    return itens
      .filter((i) => i.reservaId === r.id)
      .reduce((acc, i) => acc + Math.max(0, (i.quantidade ?? 0) - (i.quantidadeAtendida ?? 0)), 0)
  }

  async getContagens(usuarioId?: string): Promise<ReservasCardContagem[]> {
    const todas = await this.getReservas()
    // Carrega todos os itens de uma vez e agrupa por reserva (evita N+1)
    const itensPorReserva = new Map<string, ReservaItem[]>()
    try {
      const todosItens = await pb.collection('reservas_itens').getFullList()
      for (const i of todosItens) {
        const lista = itensPorReserva.get(i.reserva_id) || []
        lista.push({
          id: i.id,
          reservaId: i.reserva_id,
          numeroItem: i.numero_item,
          materialCodigo: i.material_codigo,
          materialDescricao: i.material_descricao,
          unidade: i.unidade,
          quantidade: i.quantidade ?? 0,
          quantidadeAtendida: i.quantidade_atendida ?? 0,
          deposito: i.deposito || '',
          dataNecessidade: (i.data_necessidade || '').slice(0, 10),
          centroCusto: i.centro_custo || '',
          destinatario: i.destinatario || '',
          observacao: i.observacao || '',
        })
        itensPorReserva.set(i.reserva_id, lista)
      }
    } catch {
      // Sem itens: contagens de saldo caem para 0
    }
    const comSaldo = (r: ReservaCabecalho) =>
      (itensPorReserva.get(r.id) || []).some((i) => saldoPendente(i) > 0)
    const emAberto = (r: ReservaCabecalho) => STATUS_ABERTOS.includes(r.status)

    const contagemDefinicoes = new Map<
      string,
      { label: string; teste: (r: ReservaCabecalho, itens: ReservaItem[]) => boolean }
    >()
    const def = (
      chave: string,
      label: string,
      teste: (r: ReservaCabecalho, itens: ReservaItem[]) => boolean,
    ) => contagemDefinicoes.set(chave, { label, teste })

    def('TOTAL_ABERTO', 'Total em aberto', (r) => STATUS_ABERTOS.includes(r.status))
    def('CRIADAS_HOJE', 'Criadas hoje', (r) => r.dataSolicitacao === hojeISO())
    def('AGUARDANDO_ATENDIMENTO', 'Aguardando atendimento', (r) =>
      ['AGUARDANDO_INTEGRACAO_SAP', 'CRIADA_NO_SAP'].includes(r.status),
    )
    def(
      'AGUARDANDO_SEPARACAO',
      'Aguardando separação',
      (r) => ['CRIADA_NO_SAP', 'DISPONIVEL_RETIRADA'].includes(r.status) && comSaldo(r),
    )
    def('EM_SEPARACAO', 'Em separação', (r) => r.status === 'EM_SEPARACAO')
    def(
      'PARCIALMENTE_ATENDIDAS',
      'Parcialmente atendidas',
      (r) =>
        r.status === 'PARCIALMENTE_ATENDIDA' ||
        (emAberto(r) &&
          (itensPorReserva.get(r.id) || []).some(
            (i) => i.quantidadeAtendida > 0 && saldoPendente(i) > 0,
          )),
    )
    def('DISPONIVEL_RETIRADA', 'Disponível p/ retirada', (r) => r.status === 'DISPONIVEL_RETIRADA')
    def('ATENDIDAS', 'Atendidas', (r) => r.status === 'ATENDIDA')
    def('VENCIDAS', 'Vencidas', (r) => this.estaVencida(r))
    def('CANCELADAS', 'Canceladas', (r) => r.status === 'CANCELADA')
    def('SEM_ESTOQUE', 'Sem estoque disponível', (r) => emAberto(r) && !comSaldo(r))
    // Aguardando aprovação quando aplicável (não há fluxo de aprovação nesta fatia)
    def('AGUARDANDO_APROVACAO', 'Aguardando aprovação', () => false)

    const avaliar = (r: ReservaCabecalho) =>
      Array.from(contagemDefinicoes.entries()).map(([chave, d]) => ({
        chave,
        label: d.label,
        quantidade: d.teste(r, itensPorReserva.get(r.id) || []) ? 1 : 0,
      }))

    const escopo = usuarioId ? todas.filter((r) => r.requisitanteId === usuarioId) : todas
    const contagem: ReservasCardContagem[] = escopo.length
      ? avaliar(escopo[0]).map(({ chave, label }, idx) => ({
          chave,
          label,
          quantidade: escopo.reduce((acc, r) => acc + avaliar(r)[idx].quantidade, 0),
        }))
      : Array.from(contagemDefinicoes.entries()).map(([chave, d]) => ({
          chave,
          label: d.label,
          quantidade: 0,
        }))
    return contagem
  }

  async getEvolucao(): Promise<EvolucaoPonto[]> {
    const todas = await this.getReservas()
    const porDia = new Map<string, number>()
    for (let i = 13; i >= 0; i--) {
      const d = new Date()
      d.setDate(d.getDate() - i)
      porDia.set(d.toISOString().slice(0, 10), 0)
    }
    for (const r of todas) {
      if (porDia.has(r.dataSolicitacao))
        porDia.set(r.dataSolicitacao, (porDia.get(r.dataSolicitacao) || 0) + 1)
    }
    return Array.from(porDia.entries()).map(([data, quantidade]) => ({ data, quantidade }))
  }

  async getPorDepartamento(): Promise<DepartamentoContagem[]> {
    const todas = await this.getReservas()
    const map = new Map<string, number>()
    for (const r of todas) {
      const dep = r.requisitanteDepartamento || 'Sem departamento'
      map.set(dep, (map.get(dep) || 0) + 1)
    }
    return Array.from(map.entries())
      .map(([departamento, quantidade]) => ({ departamento, quantidade }))
      .sort((a, b) => b.quantidade - a.quantidade)
      .slice(0, 8)
  }

  // ----- Informações do usuário autenticado (requisitante) --------------------
  montarRequisitante(user: {
    id?: string
    name?: string
    department?: string
    cost_center?: string
  }): { requisitanteId: string; requisitanteNome: string; requisitanteDepartamento: string } {
    return {
      requisitanteId: user.id || '',
      requisitanteNome: user.name || '',
      requisitanteDepartamento: user.department || '',
    }
  }
}

export const reservasService = new ReservasService()
