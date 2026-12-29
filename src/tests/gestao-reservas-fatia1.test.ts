import { describe, it, expect } from 'vitest'
import {
  calcularEstoqueDisponivel,
  classificarEstoque,
  saldoPendente,
  saldoPendenteTotal,
  proximoNumeroHub,
  GERAR_RESERVA_FINAL_STATUS,
  STATUS_LABEL,
  STATUS_CORES,
  SAP_INTEGRACAO_PENDENTE_MSG,
  reservasService,
} from '@/services/reservas_service'
import type { ReservaCabecalho, ReservaItem } from '@/types/reservas'

// ============================================================
// Testes da fatia 1 — Gestão de Reservas (Suprimentos) HUB CIAFAL
// Regra crítica: NUNCA gerar número SAP fictício.
// ============================================================

const materialBase = {
  id: 'm1',
  codigo: 'MAT-0001',
  descricao: 'Barra chata 1020',
  tipo: 'MATERIAL_RODIZO',
  unidade: 'UN',
  grupoMateria: 'Aços Planos',
  estoqueDepositos: [
    { deposito: 'CD-01', quantidade: 100 },
    { deposito: 'CD-02', quantidade: 50 },
  ],
  estoqueTotal: 150,
}

function makeItem(overrides: Partial<ReservaItem> = {}): ReservaItem {
  return {
    id: 'i1',
    reservaId: 'r1',
    numeroItem: 10,
    materialCodigo: 'MAT-0001',
    materialDescricao: 'Barra chata 1020',
    unidade: 'UN',
    quantidade: 10,
    quantidadeAtendida: 0,
    deposito: 'CD-01',
    dataNecessidade: '2026-01-20',
    centroCusto: 'CC-1000',
    destinatario: 'Manutenção',
    observacao: '',
    ...overrides,
  }
}

function makeReserva(overrides: Partial<ReservaCabecalho> = {}): ReservaCabecalho {
  return {
    id: 'r1',
    numeroHub: 'HUB-RES-000001',
    numeroSap: '',
    status: 'AGUARDANDO_INTEGRACAO_SAP',
    prioridade: 'NORMAL',
    requisitanteId: 'u1',
    requisitanteNome: 'Carlos Mendonça',
    requisitanteDepartamento: 'Vendas Indústria & Obras',
    criadoPorId: 'u1',
    criadoPorNome: 'Carlos Mendonça',
    empresa: '1000 - CIAFAL Ferro & Aço',
    centro: '1100 - Matriz CIAFAL',
    deposito: 'CD-01',
    centroCusto: 'CC-3001-VEND',
    ordem: '',
    tipoMovimento: '201 - Retirada p/ consumo',
    dataSolicitacao: '2026-01-15',
    dataNecessidade: '2026-01-20',
    justificativa: '',
    observacoes: '',
    integracaoSapStatus: 'PENDENTE',
    integracaoSapMensagem: '',
    canceladoPor: '',
    canceladoEm: '',
    cancelamentoMotivo: '',
    alteracaoSolicitadaPor: '',
    alteracaoSolicitadaEm: '',
    criadoEm: '2026-01-15T10:00:00Z',
    atualizadoEm: '2026-01-15T10:00:00Z',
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
    expect(calcularEstoqueDisponivel({ ...materialBase, estoqueDepositos: [] })).toBe(0)
    expect(calcularEstoqueDisponivel(null)).toBe(0)
  })
})

describe('Gestão de Reservas — classificação visual de estoque', () => {
  it('classifica verde / amarelo / vermelho', () => {
    expect(classificarEstoque(100)).toBe('verde')
    expect(classificarEstoque(5)).toBe('amarelo')
    expect(classificarEstoque(0)).toBe('vermelho')
  })
})

describe('Gestão de Reservas — saldo pendente', () => {
  it('calcula quantidade menos atendida por item (nunca negativo)', () => {
    expect(saldoPendente(makeItem())).toBe(10)
    expect(saldoPendente(makeItem({ quantidade: 10, quantidadeAtendida: 4 })).valueOf()).toBe(6)
    expect(saldoPendente(makeItem({ quantidade: 5, quantidadeAtendida: 9 }))).toBe(0)
  })

  it('somatoria de saldo pendente via saldoPendenteTotal', () => {
    const itens = [
      makeItem({ quantidade: 10, quantidadeAtendida: 4 }),
      makeItem({ id: 'i2', quantidade: 5, quantidadeAtendida: 0 }),
      makeItem({ id: 'i3', quantidade: 3, quantidadeAtendida: 3 }),
    ]
    expect(saldoPendenteTotal(itens)).toBe(11)
    expect(saldoPendenteTotal([])).toBe(0)
  })
})

describe('Gestão de Reservas — numeração interna HUB', () => {
  it('sempre gera identificação com prefixo HUB-, nunca número SAP', () => {
    const n = proximoNumeroHub()
    expect(n.startsWith('HUB-RES-')).toBe(true)
    expect(n.length).toBeGreaterThan('HUB-RES-'.length)
  })

  it('não produz número SAP (campo permanece vazio nesta fatia)', () => {
    const r = makeReserva()
    expect(r.numeroSap).toBe('')
    expect(GERAR_RESERVA_FINAL_STATUS).toBe('AGUARDANDO_INTEGRACAO_SAP')
  })
})

describe('Gestão de Reservas — labels e cores de status (PT-BR)', () => {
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
    for (const s of esperados) {
      expect(STATUS_LABEL[s]).toBeTruthy()
      expect(STATUS_CORES[s]).toBeTruthy()
    }
  })
})

describe('Gestão de Reservas — serviço (API usada pelas telas)', () => {
  it('validar() retorna erros para cabeçalho incompleto no envio final', () => {
    const erros = reservasService.validar(
      {
        status: 'AGUARDANDO_INTEGRACAO_SAP',
        prioridade: 'NORMAL',
        requisitanteId: 'u1',
        requisitanteNome: 'Carlos',
        requisitanteDepartamento: 'Vendas',
        criadoPorId: 'u1',
        criadoPorNome: 'Carlos',
        empresa: '1000 - CIAFAL Ferro & Aço',
        centro: '1100 - Matriz CIAFAL',
        deposito: 'CD-01',
        centroCusto: '',
        ordem: '',
        tipoMovimento: '201 - Retirada p/ consumo',
        dataSolicitacao: '2026-01-15',
        dataNecessidade: '2026-01-20',
        justificativa: '',
        observacoes: '',
        integracaoSapStatus: 'PENDENTE',
        integracaoSapMensagem: '',
      },
      [makeItem()],
      true,
    )
    expect(erros).toContain('Informe a justificativa da reserva.')
  })

  it('validar() exige item com material, quantidade e depósito', () => {
    const erros = reservasService.validar(
      makeReserva() as any,
      [makeItem({ materialCodigo: '', quantidade: 0, deposito: '' })],
      true,
    )
    expect(erros.some((e) => e.includes('material'))).toBe(true)
    expect(erros.some((e) => e.includes('quantidade'))).toBe(true)
    expect(erros.some((e) => e.includes('depósito'))).toBe(true)
  })

  it('montarRequisitante extrai identidade do usuário autenticado', () => {
    const req = reservasService.montarRequisitante({
      id: 'u1',
      name: 'Carlos Mendonça',
      department: 'Vendas Indústria & Obras',
      cost_center: 'CC-3001-VEND',
    })
    expect(req.requisitanteId).toBe('u1')
    expect(req.requisitanteNome).toBe('Carlos Mendonça')
    expect(req.requisitanteDepartamento).toBe('Vendas Indústria & Obras')
  })

  it('mensagem de integração SAP pendente é fixa e honesta', () => {
    expect(SAP_INTEGRACAO_PENDENTE_MSG).toContain('Integração SAP pendente')
 expect(SAP_INTEGRACAO_PENDENTE_MSG).not.toContain('simulado')
  })
})
