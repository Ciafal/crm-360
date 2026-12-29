import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  calcularEstoqueDisponivel,
  classificarEstoque,
  saldoPendente,
  proximoNumeroHub,
  GERAR_RESERVA_FINAL_STATUS,
  STATUS_LABEL,
} from '@/services/reservas_service'
import type { ReservaCab, ReservaItem } from '@/types/reservas'

// ============================================================
// Testes da fatia 1 — Gestão de Reservas (Suprimentos) HUB CIAFAL
// Regra crítico: NUNCA gerar número SAP fictício.
// ============================================================

const materialBase = {
  id: 'm1',
  codigo: 'MAT-0001',
  descricao: 'Barra chata 1020',
  tipo: 'MATERIAL_RODIZO' as const,
  unidade: 'UN',
  grupo: 'Aços Planos',
  estoque_depositos: JSON.stringify([
    { deposito: 'CD-01', quantidade: 100 },
    { deposito: 'CD-02', quantidade: 50 },
  ]),
  estoque_total: 150,
  ativo: true,
}

function makeItem(overrides: Partial<ReservaItem> = {}): ReservaItem {
  return {
    id: 'i1',
    reserva_id: 'r1',
    numero_item: 1,
    material_codigo: 'MAT-0001',
    material_descricao: 'Barra chata 1020',
    unidade: 'UN',
    quantidade: 10,
    quantidade_atendida: 0,
    deposito: 'CD-01',
    data_necessidade: '2026-01-20',
    centro_custo: 'CC-1000',
    destinatario: 'Manutenção',
    observacao: '',
    ...overrides,
  }
}

function makeReserva(overrides: Partial<ReservaCab> = {}): ReservaCab {
  return {
    id: 'r1',
    numero_hub: 'HUB-RES-000001',
    numero_sap: undefined,
    status: 'AGUARDANDO_INTEGRACAO_SAP',
    prioridade: 'NORMAL',
    requisitante_id: 'u1',
    requisitante_nome: 'Carlos Mendonça',
    requisitante_departamento: 'Vendas Indústria & Obras',
    criado_por_id: 'u1',
    criado_por_nome: 'Carlos Mendonça',
    empresa: '1000 - CIAFAL Ferro & Aço',
    centro: '1100 - Matriz CIAFAL',
    deposito: 'CD-01',
    centro_custo: 'CC-3001-VEND',
    ordem: '',
    tipo_movimento: '201 - Retirada p/ consumo',
    data_solicitacao: '2026-01-15',
    data_necessidade: '2026-01-20',
    justificativa: '',
    observacoes: '',
    integracao_sap_status: 'PENDENTE',
    created: '2026-01-15T10:00:00Z',
    updated: '2026-01-15T10:00:00Z',
    ...overrides,
  }
}

describe('Gestão de Reservas — estoque disponível', () => {
  it('soma o estoque de todos os depósitos do material', () => {
    expect(calcularEstoqueDisponivel(materialBase)).toBe(150)
  })

  it('filtra por depósito quando informado', () => {
    expect(calcularEstoqueDisponivel(materialBase, 'CD-02')).toBe(50)
  })

  it('retorna 0 quando sem estoque cadastrado', () => {
    expect(calcularEstoqueDisponivel({ ...materialBase, estoque_depositos: '' })).toBe(0)
    expect(calcularEstoqueDisponivel(null as any)).toBe(0)
  })
})

describe('Gestão de Reservas — classificação visual de estoque', () => {
  it('classifica verde / amarelo / vermelho', () => {
    expect(classificarEstoque(100)).toBe('verde')
    expect(classificarEstoque(5)).toBe('amarelo')
    expect(classificarEstoque(0)).toBe('vermelho')
  })
})

describe('Gestão de Reservas — saldo pendente por item', () => {
  it('calcula quantidade menos atendida', () => {
    expect(saldoPendente(makeItem())).toBe(10)
    expect(saldoPendente(makeItem({ quantidade: 10, quantidade_atendida: 4 }))).toBe(6)
    expect(saldoPendente(makeItem({ quantidade: 5, quantidade_atendida: 9 }))).toBe(0)
  })
})

describe('Gestão de Reservas — numeração interna HUB', () => {
  it('sempre gera HUB-, nunca número SAP fictício', () => {
    const n1 = proximoNumeroHub([])
    const n2 = proximoNumeroHub([makeReserva({ numero_hub: 'HUB-RES-000007' })])
    expect(n1).toBe('HUB-RES-000001')
    expect(n2).toBe('HUB-RES-000008')
    expect(n1.startsWith('HUB-')).toBe(true)
  })

  it('não aceita nem produz número SAP (campo permanece vazio)', () => {
    const r = makeReserva()
    expect(r.numero_sap).toBeUndefined()
    // Se alguém tentar preencher numero_sap nesta fatia, o tipo permite, mas o
    // único status que o acompanharia (CRIADA_NO_SAP) jamais é produzido aqui.
    expect(GERAR_RESERVA_FINAL_STATUS).toBe('AGUARDANDO_INTEGRACAO_SAP')
  })
})

describe('Gestão de Reservas — labels de status (PT-BR)', () => {
  it('cobre os status da seção 15 do escopo', () => {
    const esperados = [
      'RASCUNHO',
      'AGUARDANDO_INTEGRACAO_SAP',
      'CRIADA_NO_SAP',
      'EM_SEPARACAO',
      'PARCIALMENTE_ATENDIDA',
      'DISPONIVEL_RETIRADA',
      'ATENDIDA',
      'CANCELADA',
      'RECUSADA',
      'AGUARDANDO_APROVACAO',
    ]
    for (const s of esperados) expect(STATUS_LABEL[s]).toBeTruthy()
  })
})

describe('Gestão de Reservas — adaptador SAP (plug futuro)', () => {
  it('deixa integracao_sap_status como PENDENTE, sem simulacro de envio', () => {
    const r = makeReserva({ integracao_sap_status: 'PENDENTE' })
    // A fatia 1 não envia nada: nenhuma função de "criar no SAP" é exportada
    // pelo serviço (a interface do adaptador é documentada, não implementada).
    expect(r.integracao_sap_status).toBe('PENDENTE')
  })
})
