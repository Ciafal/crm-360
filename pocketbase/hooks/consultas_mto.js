/// <reference path="../pb_data/types.d.ts" />
//
// Consultas MTO — rotas backend (fatia 1):
//   POST /backend/v1/consultas-mto                — cria consulta com código atômico CONS-MTO-AA/XXXX
//   GET  /backend/v1/consultas-mto/proximo-codigo — pré-visualiza o próximo código (sem reservar)
//   POST /backend/v1/consultas-mto/{id}/analise   — reexecuta o motor de análise técnica
//   POST /backend/v1/consultas-mto/premissas/importar — importação CSV/TSV de premissas (admin técnico)
//
// ATENÇÃO (JSVM): callbacks executam em pool de VMs separado — TODA função auxiliar
// (motor de análise, parse CSV, geração de código) deve viver DENTRO do callback,
// nunca no escopo top-level do arquivo.
//
// O código CONS-MTO-AA/XXXX é gerado em transação (runInTransaction) com reinício
// por ano. Os defaults dimensionais abaixo são apenas os valores oficiais do
// MANUAL do Filtro de Consultas (CNF PGQ 8.2.001); premissas comerciais entram
// pelo banco via importação do app (coleção consultas_mto_params).

routerAdd(
  'POST',
  '/backend/v1/consultas-mto',
  (e) => {
    const L1_DEFAULT = {
      REDONDO: { min: 9.53, max: 76.2 },
      QUADRADO: { min: 12.7, max: 50.8 },
      BARRA_CHATA_D1: { min: 18.0, max: 101.6 },
      CANTONEIRA_D1: { min: 19.05, max: 50.8 },
      BARRA_CHATA_AREA_MIN: 84.375,
      BARRA_CHATA_AREA_MAX: 1935.48,
      BARRA_CHATA_ESPESSURA_ESPECIAL: 7.94,
      BARRA_CHATA_LARGURA_MIN_ESPECIAL: 25.4,
    }
    const CNF_PGQ = 'PGQ 8.2.001 — Condição Normal de Fornecimento'

    function asMap(v) {
      if (!v) return {}
      if (typeof v === 'string') {
        try {
          return JSON.parse(v)
        } catch (_) {
          return {}
        }
      }
      return v
    }

    function linha(criterio, situacao, resultado, oQueFazer, setor) {
      return {
        criterio,
        situacao,
        resultado,
        oQueFazer,
        setorResponsavel: setor,
        deAcordo: '',
        aprovador: '',
        dataAprovacao: '',
      }
    }

    function param(tabela, chave) {
      try {
        const rec = $app.findFirstRecordByFilter(
          'consultas_mto_params',
          "tabela = '" +
            tabela +
            "' && chave = '" +
            String(chave).replace(/'/g, "''") +
            "' && ativo = true",
        )
        return asMap(rec.get('dados'))
      } catch (_) {
        return null
      }
    }

    function paramsTabela(tabela) {
      try {
        const recs = $app.findRecordsByFilter(
          'consultas_mto_params',
          "tabela = '" + tabela + "' && ativo = true",
          '-created',
          500,
          0,
        )
        return recs.map((r) => ({
          chave: r.getString('chave'),
          dados: asMap(r.get('dados')),
        }))
      } catch (_) {
        return []
      }
    }

    // Motor de análise — 9 critérios do Filtro de Consultas
    function analisar(d) {
      const quadro = []
      const produto = String(d.produto || '').toUpperCase()
      const d1 = Number(d.dimensao1Mm) || 0
      const d2 = Number(d.dimensao2Mm) || 0
      const compr = Number(d.comprimentoSolicitadoMm) || 0
      const tolPos = Number(d.toleranciaComprimentoPos) || 0
      const tolNeg = Number(d.toleranciaComprimentoNeg) || 0
      const aco = String(d.aco || '').trim()
      const aplicacao = String(d.aplicacao || '').toUpperCase()

      const prodL1 = produto ? param('PRODUTOS', produto) || {} : {}
      const acosTabela = aco ? paramsTabela('ACOS') : []
      const comprimentosL2 = compr ? paramsTabela('COMPRIMENTOS_L2') : []
      const aplicacoesTab = aplicacao ? paramsTabela('APLICACOES') : []
      const acoInfo = acosTabela.find((a) => a.chave === aco) || null
      const aplicInfo = aplicacoesTab.find((a) => a.chave === aplicacao) || null

      // 1. Dimensional — premissa importada tem prioridade; sem premissa, default do manual
      const faixaBanco =
        prodL1 && (prodL1.l1_min !== undefined || prodL1.min !== undefined)
          ? {
              min: Number(prodL1.l1_min !== undefined ? prodL1.l1_min : prodL1.min),
              max: Number(prodL1.l1_max !== undefined ? prodL1.l1_max : prodL1.max),
            }
          : null
      let faixa = faixaBanco
      if (!faixa) {
        if (produto === 'REDONDO') faixa = L1_DEFAULT.REDONDO
        else if (produto === 'QUADRADO') faixa = L1_DEFAULT.QUADRADO
        else if (produto === 'BARRA_CHATA') faixa = L1_DEFAULT.BARRA_CHATA_D1
        else if (produto === 'CANTONEIRA') faixa = L1_DEFAULT.CANTONEIRA_D1
      }

      if (!produto || !d1) {
        quadro.push(
          linha(
            '1. Dimensional',
            'Dimensão não informada.',
            'PENDENTE',
            'Informar a dimensão principal do produto (L1).',
            'Comercial',
          ),
        )
      } else if (faixa) {
        const dentro = d1 >= faixa.min && d1 <= faixa.max
        let extra = ''
        if (produto === 'BARRA_CHATA') {
          const area = d1 * d2
          const areaMin =
            prodL1.area_min !== undefined
              ? Number(prodL1.area_min)
              : L1_DEFAULT.BARRA_CHATA_AREA_MIN
          const areaMax =
            prodL1.area_max !== undefined
              ? Number(prodL1.area_max)
              : L1_DEFAULT.BARRA_CHATA_AREA_MAX
          const espEsp =
            prodL1.espessura_especial !== undefined
              ? Number(prodL1.espessura_especial)
              : L1_DEFAULT.BARRA_CHATA_ESPESSURA_ESPECIAL
          const largMin =
            prodL1.largura_min_espessura_especial !== undefined
              ? Number(prodL1.largura_min_espessura_especial)
              : L1_DEFAULT.BARRA_CHATA_LARGURA_MIN_ESPECIAL
          if (area < areaMin || area > areaMax) {
            extra =
              ' Área da seção ' +
              area.toFixed(2) +
              ' mm² fora da faixa (' +
              areaMin +
              '–' +
              areaMax +
              ' mm²).'
          }
          if (Math.abs(d2 - espEsp) < 0.01 && d1 < largMin) {
            extra += ' Espessura 7,94 mm requer largura ≥ 25,40 mm (regra especial do manual).'
          }
        }
        quadro.push(
          linha(
            '1. Dimensional',
            dentro && !extra ? 'Dentro da faixa L1 do manual.' : 'Fora da faixa L1.' + extra,
            dentro && !extra ? 'OK' : 'FORA',
            dentro && !extra
              ? 'Prosseguir.'
              : 'Avaliar ajuste dimensional ou condição especial de fornecimento.',
            'Engenharia / Qualidade',
          ),
        )
      } else {
        quadro.push(
          linha(
            '1. Dimensional',
            'Produto sem faixa L1 cadastrada nas premissas.',
            'PENDENTE',
            'Importar faixa L1 do produto em Parâmetros e Premissas Técnicas.',
            'Qualidade',
          ),
        )
      }

      // 2. Comprimento
      if (!compr) {
        quadro.push(
          linha(
            '2. Comprimento',
            'Comprimento não informado.',
            'PENDENTE',
            'Informar o comprimento solicitado.',
            'Comercial',
          ),
        )
      } else {
        const l2 = comprimentosL2.find(
          (c) => Math.abs(Number(c.dados.mm || c.dados.comprimento_mm || 0) - compr) < 0.01,
        )
        quadro.push(
          linha(
            '2. Comprimento',
            l2 ? 'Dentro dos comprimentos padrão (L2).' : 'Fora dos comprimentos padrão (L2).',
            l2 ? 'OK' : 'ATENCAO',
            l2 ? 'Prosseguir.' : 'Confirmar viabilidade de produção com o PCP.',
            'PCP',
          ),
        )
      }

      // 3. Tolerância de comprimento
      if (!compr || (!tolPos && !tolNeg)) {
        quadro.push(
          linha(
            '3. Tolerância de comprimento',
            'Tolerância não informada.',
            'PENDENTE',
            'Informar tolerâncias +/− do comprimento.',
            'Comercial',
          ),
        )
      } else {
        quadro.push(
          linha(
            '3. Tolerância de comprimento',
            d.conformeCnf
              ? 'Conforme CNF — padrões PGQ 8.2.001 aplicados.'
              : 'Tolerância fora da CNF.',
            d.conformeCnf ? 'OK' : 'ATENCAO',
            d.conformeCnf ? 'Prosseguir.' : 'Validar tolerância com Qualidade.',
            'Qualidade',
          ),
        )
      }

      // 4. Aço / disponibilidade de MP
      if (!aco) {
        quadro.push(
          linha(
            '4. Aço / disponibilidade de MP',
            'Aço não informado.',
            'PENDENTE',
            'Informar o aço/grau solicitado.',
            'Comercial',
          ),
        )
      } else if (!acoInfo) {
        quadro.push(
          linha(
            '4. Aço / disponibilidade de MP',
            'Aço fora do catálogo de premissas.',
            'PENDENTE',
            'Importar aço em Parâmetros e Premissas Técnicas ou escolher aço cadastrado.',
            'PCP / Suprimentos',
          ),
        )
      } else {
        const disponivel = String(
          acoInfo.dados.disponivel || acoInfo.dados.mp_disponivel || '',
        ).toLowerCase()
        const fora = disponivel === 'nao' || disponivel === 'false'
        quadro.push(
          linha(
            '4. Aço / disponibilidade de MP',
            fora ? 'Aço sem MP disponível.' : 'Aço com MP disponível.',
            fora ? 'FORA' : 'OK',
            fora ? 'Avaliar aço alternativo com o cliente.' : 'Prosseguir.',
            'PCP / Suprimentos',
          ),
        )
      }

      // 5. Qualidade superficial
      quadro.push(
        linha(
          '5. Qualidade superficial',
          d.conformeCnf
            ? 'Conforme CNF — padrões PGQ 8.2.001.'
            : 'Requisitos especiais declarados.',
          d.conformeCnf ? 'OK' : 'ATENCAO',
          d.conformeCnf ? 'Prosseguir.' : 'Registrar requisito e validar com Qualidade.',
          'Qualidade',
        ),
      )

      // 6. Aplicação
      if (!aplicacao || aplicacao === 'NAO_INFORMADA') {
        quadro.push(
          linha(
            '6. Aplicação',
            'Aplicação não informada.',
            'PENDENTE',
            'Informar a aplicação da peça.',
            'Comercial',
          ),
        )
      } else {
        const compativelCnf = d.conformeCnf
          ? aplicInfo
            ? aplicInfo.dados.compativel_cnf !== false
            : true
          : true
        quadro.push(
          linha(
            '6. Aplicação',
            compativelCnf ? 'Aplicação compatível com a CNF.' : 'Aplicação incompatível com a CNF.',
            compativelCnf ? 'OK' : 'ATENCAO',
            compativelCnf ? 'Prosseguir.' : 'Revisar aplicação ou condição especial.',
            'Engenharia',
          ),
        )
      }

      // 7. Requisitos além da CNF
      const req = String(d.requisitosAlemCnf || 'NAO').toUpperCase()
      quadro.push(
        linha(
          '7. Requisitos além da CNF',
          req === 'SIM'
            ? 'Requisitos além da CNF declarados.'
            : req === 'NAO_SEI'
              ? 'Cliente não sabe informar.'
              : 'Nenhum requisito além da CNF.',
          req === 'SIM' ? 'ATENCAO' : req === 'NAO_SEI' ? 'PENDENTE' : 'OK',
          req === 'SIM'
            ? 'Levantar requisitos com Engenharia/Qualidade.'
            : req === 'NAO_SEI'
              ? 'Esclarecer com o cliente.'
              : 'Prosseguir.',
          req === 'SIM' ? 'Engenharia / Qualidade' : 'Comercial',
        ),
      )

      // 8. Volume e campanha mínima
      const numPecas = Number(d.numPecas) || 0
      const demandaT = Number(d.demandaMensalT) || 0
      const campMin = produto ? param('CAMPANHAS_MINIMAS', produto) : null
      const minPecas = campMin ? Number(campMin.min_pecas || campMin.minPecas || 0) : 0
      const minT = campMin ? Number(campMin.min_t || campMin.minT || 0) : 0
      if (!numPecas && !demandaT) {
        quadro.push(
          linha(
            '8. Volume e campanha mínima',
            'Volume não informado.',
            'PENDENTE',
            'Informar nº de peças e/ou demanda mensal (t/mês).',
            'Comercial',
          ),
        )
      } else if ((minPecas && numPecas < minPecas) || (minT && demandaT < minT)) {
        quadro.push(
          linha(
            '8. Volume e campanha mínima',
            'Volume abaixo da campanha mínima (' +
              (minPecas ? minPecas + ' peças' : '') +
              (minPecas && minT ? ' / ' : '') +
              (minT ? minT + ' t/mês' : '') +
              ').',
            'VIABILIDADE_DE_PRODUCAO',
            'Viável como não consolidado — avaliar trial lote (fatia futura).',
            'PCP',
          ),
        )
      } else {
        quadro.push(
          linha(
            '8. Volume e campanha mínima',
            'Volume dentro da campanha mínima.',
            'OK',
            'Prosseguir.',
            'PCP',
          ),
        )
      }

      // 9. Coerência aço × aplicação
      const coerencia = (() => {
        if (!acoInfo || !aplicInfo) return 'PENDENTE'
        const aplicacoesAco = acoInfo.dados.aplicacoes || acoInfo.dados.aplicacoes_compativeis
        if (!aplicacoesAco || !Array.isArray(aplicacoesAco)) return 'PENDENTE'
        return aplicacoesAco.indexOf(aplicacao) !== -1 ? 'OK' : 'ATENCAO'
      })()
      quadro.push(
        linha(
          '9. Coerência aço × aplicação',
          coerencia === 'PENDENTE'
            ? 'Sem dados de coerência nas premissas.'
            : coerencia === 'OK'
              ? 'Aço coerente com a aplicação.'
              : 'Aço incoerente com a aplicação.',
          coerencia,
          coerencia === 'PENDENTE'
            ? 'Importar composição/coerência de aços nas premissas.'
            : coerencia === 'OK'
              ? 'Prosseguir.'
              : 'Avaliar aço alternativo com Engenharia.',
          'Engenharia',
        ),
      )

      // Resultado geral
      const pendentes = quadro.filter((l) => l.resultado === 'PENDENTE').length
      const temFora = quadro.some((l) => l.resultado === 'FORA')
      const temAtencao = quadro.some((l) => l.resultado === 'ATENCAO')
      const temViabilidade = quadro.some((l) => l.resultado === 'VIABILIDADE_DE_PRODUCAO')

      let resultadoTecnico
      if (pendentes > 0) resultadoTecnico = 'INCOMPLETO'
      else if (temFora) resultadoTecnico = 'VERMELHO'
      else if (temAtencao || temViabilidade) resultadoTecnico = 'AMARELO'
      else resultadoTecnico = 'VERDE'

      const resumo =
        pendentes > 0
          ? 'Incompleto — faltam critérios obrigatórios.'
          : temFora
            ? 'Vermelho — fora da condição normal.'
            : temAtencao
              ? 'Amarelo — condicionada (exige validação).'
              : temViabilidade
                ? 'Amarelo — viabilidade de produção (viável não consolidado → trial lote).'
                : 'Verde — condição normal / aceita.'

      return { quadro, resultadoTecnico, resultadoResumo: resumo, cnf: CNF_PGQ }
    }

    // --- Geração atômica do código CONS-MTO-AA/XXXX (reinício por ano) ---
    function proximoCodigo() {
      const ano = String(new Date().getFullYear()).slice(-2)
      let seq = 0
      $app.runInTransaction(function () {
        let rec = null
        try {
          rec = $app.findFirstRecordByFilter('consultas_mto_seq', "ano = '" + ano + "'")
        } catch (_) {
          rec = null
        }
        if (rec) {
          seq = rec.getInt('sequencial') + 1
          rec.set('sequencial', seq)
          $app.save(rec)
        } else {
          const col = $app.findCollectionByNameOrId('consultas_mto_seq')
          rec = new Record(col)
          rec.set('ano', ano)
          rec.set('sequencial', 1)
          $app.save(rec)
          seq = 1
        }
      })
      return 'CONS-MTO-' + ano + '/' + String(seq).padStart(4, '0')
    }

    const body = e.requestInfo().body || {}
    const auth = e.auth
    const col = $app.findCollectionByNameOrId('consultas_mto')
    const codigo = proximoCodigo()

    const rec = new Record(col)
    rec.set('codigo', codigo)
    rec.set('cliente_id', body.clienteId || '')
    rec.set('cliente_nome', body.clienteNome || '')
    rec.set('cliente_codigo_sap', body.clienteCodigoSap || '')
    rec.set('cliente_cnpj', body.clienteCnpj || '')
    rec.set('representante', body.representante || '')
    rec.set('responsavel_id', (auth && auth.id) || body.responsavelId || '')
    rec.set('responsavel_nome', body.responsavelNome || (auth && auth.name) || '')
    rec.set('oportunidade_id', body.oportunidadeId || '')
    rec.set('num_pecas', body.numPecas || 0)
    rec.set('demanda_mensal_t', body.demandaMensalT || 0)
    rec.set('anexos', body.anexos || '')
    rec.set('observacoes', body.observacoes || '')
    rec.set('produto', body.produto || '')
    rec.set('canto', body.canto || '')
    rec.set('conforme_cnf', body.conformeCnf === true)
    rec.set('dimensao1_mm', body.dimensao1Mm || 0)
    rec.set('dimensao2_mm', body.dimensao2Mm || 0)
    rec.set('comprimento_solicitado_mm', body.comprimentoSolicitadoMm || 0)
    rec.set('tolerancia_comprimento_pos', body.toleranciaComprimentoPos || 0)
    rec.set('tolerancia_comprimento_neg', body.toleranciaComprimentoNeg || 0)
    rec.set('aco', body.aco || '')
    rec.set('aplicacao', body.aplicacao || '')
    rec.set('requisitos_alem_cnf', body.requisitosAlemCnf || 'NAO')
    rec.set('ea_vigente', body.eaVigente === true)
    rec.set('ea_id', body.eaId || '')
    rec.set('peca_uso_final', body.pecaUsoFinal || '')
    rec.set('mp_disponivel', body.mpDisponivel || 'PENDENTE_PCP')
    rec.set('status', body.status || 'EM_ANALISE')

    $app.save(rec)

    const analise = analisar({
      produto: body.produto,
      conformeCnf: body.conformeCnf === true,
      dimensao1Mm: body.dimensao1Mm,
      dimensao2Mm: body.dimensao2Mm,
      comprimentoSolicitadoMm: body.comprimentoSolicitadoMm,
      toleranciaComprimentoPos: body.toleranciaComprimentoPos,
      toleranciaComprimentoNeg: body.toleranciaComprimentoNeg,
      aco: body.aco,
      aplicacao: body.aplicacao,
      requisitosAlemCnf: body.requisitosAlemCnf,
      numPecas: body.numPecas,
      demandaMensalT: body.demandaMensalT,
    })
    rec.set('quadro', analise.quadro)
    rec.set('resultado_tecnico', analise.resultadoTecnico)
    rec.set('resultado_resumo', analise.resultadoResumo)
    $app.save(rec)

    try {
      const evCol = $app.findCollectionByNameOrId('consultas_mto_eventos')
      const ev = new Record(evCol)
      ev.set('consulta_id', rec.id)
      ev.set('codigo', codigo)
      ev.set('evento', 'CRIACAO')
      ev.set('detalhes', 'Consulta criada. Resultado técnico: ' + analise.resultadoTecnico)
      ev.set('usuario_id', (auth && auth.id) || '')
      ev.set('usuario_nome', (auth && auth.name) || body.responsavelNome || '')
      $app.save(ev)
    } catch (_) {}

    return e.json(200, {
      success: true,
      id: rec.id,
      codigo: codigo,
      resultadoTecnico: analise.resultadoTecnico,
      resultadoResumo: analise.resultadoResumo,
      quadro: analise.quadro,
    })
  },
  $apis.requireAuth(),
)

routerAdd(
  'GET',
  '/backend/v1/consultas-mto/proximo-codigo',
  (e) => {
    const ano = String(new Date().getFullYear()).slice(-2)
    let seq = 0
    try {
      const rec = $app.findFirstRecordByFilter('consultas_mto_seq', "ano = '" + ano + "'")
      seq = rec.getInt('sequencial')
    } catch (_) {
      seq = 0
    }
    return e.json(200, {
      codigo: 'CONS-MTO-' + ano + '/' + String(seq + 1).padStart(4, '0'),
    })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/consultas-mto/{id}/analise',
  (e) => {
    const L1_DEFAULT = {
      REDONDO: { min: 9.53, max: 76.2 },
      QUADRADO: { min: 12.7, max: 50.8 },
      BARRA_CHATA_D1: { min: 18.0, max: 101.6 },
      CANTONEIRA_D1: { min: 19.05, max: 50.8 },
      BARRA_CHATA_AREA_MIN: 84.375,
      BARRA_CHATA_AREA_MAX: 1935.48,
      BARRA_CHATA_ESPESSURA_ESPECIAL: 7.94,
      BARRA_CHATA_LARGURA_MIN_ESPECIAL: 25.4,
    }
    const CNF_PGQ = 'PGQ 8.2.001 — Condição Normal de Fornecimento'

    function asMap(v) {
      if (!v) return {}
      if (typeof v === 'string') {
        try {
          return JSON.parse(v)
        } catch (_) {
          return {}
        }
      }
      return v
    }

    function linha(criterio, situacao, resultado, oQueFazer, setor) {
      return {
        criterio,
        situacao,
        resultado,
        oQueFazer,
        setorResponsavel: setor,
        deAcordo: '',
        aprovador: '',
        dataAprovacao: '',
      }
    }

    function param(tabela, chave) {
      try {
        const rec = $app.findFirstRecordByFilter(
          'consultas_mto_params',
          "tabela = '" +
            tabela +
            "' && chave = '" +
            String(chave).replace(/'/g, "''") +
            "' && ativo = true",
        )
        return asMap(rec.get('dados'))
      } catch (_) {
        return null
      }
    }

    function paramsTabela(tabela) {
      try {
        const recs = $app.findRecordsByFilter(
          'consultas_mto_params',
          "tabela = '" + tabela + "' && ativo = true",
          '-created',
          500,
          0,
        )
        return recs.map((r) => ({
          chave: r.getString('chave'),
          dados: asMap(r.get('dados')),
        }))
      } catch (_) {
        return []
      }
    }

    function analisar(d) {
      const quadro = []
      const produto = String(d.produto || '').toUpperCase()
      const d1 = Number(d.dimensao1Mm) || 0
      const d2 = Number(d.dimensao2Mm) || 0
      const compr = Number(d.comprimentoSolicitadoMm) || 0
      const tolPos = Number(d.toleranciaComprimentoPos) || 0
      const tolNeg = Number(d.toleranciaComprimentoNeg) || 0
      const aco = String(d.aco || '').trim()
      const aplicacao = String(d.aplicacao || '').toUpperCase()

      const prodL1 = produto ? param('PRODUTOS', produto) || {} : {}
      const acosTabela = aco ? paramsTabela('ACOS') : []
      const comprimentosL2 = compr ? paramsTabela('COMPRIMENTOS_L2') : []
      const aplicacoesTab = aplicacao ? paramsTabela('APLICACOES') : []
      const acoInfo = acosTabela.find((a) => a.chave === aco) || null
      const aplicInfo = aplicacoesTab.find((a) => a.chave === aplicacao) || null

      const faixaBanco =
        prodL1 && (prodL1.l1_min !== undefined || prodL1.min !== undefined)
          ? {
              min: Number(prodL1.l1_min !== undefined ? prodL1.l1_min : prodL1.min),
              max: Number(prodL1.l1_max !== undefined ? prodL1.l1_max : prodL1.max),
            }
          : null
      let faixa = faixaBanco
      if (!faixa) {
        if (produto === 'REDONDO') faixa = L1_DEFAULT.REDONDO
        else if (produto === 'QUADRADO') faixa = L1_DEFAULT.QUADRADO
        else if (produto === 'BARRA_CHATA') faixa = L1_DEFAULT.BARRA_CHATA_D1
        else if (produto === 'CANTONEIRA') faixa = L1_DEFAULT.CANTONEIRA_D1
      }

      if (!produto || !d1) {
        quadro.push(
          linha(
            '1. Dimensional',
            'Dimensão não informada.',
            'PENDENTE',
            'Informar a dimensão principal do produto (L1).',
            'Comercial',
          ),
        )
      } else if (faixa) {
        const dentro = d1 >= faixa.min && d1 <= faixa.max
        let extra = ''
        if (produto === 'BARRA_CHATA') {
          const area = d1 * d2
          const areaMin =
            prodL1.area_min !== undefined
              ? Number(prodL1.area_min)
              : L1_DEFAULT.BARRA_CHATA_AREA_MIN
          const areaMax =
            prodL1.area_max !== undefined
              ? Number(prodL1.area_max)
              : L1_DEFAULT.BARRA_CHATA_AREA_MAX
          const espEsp =
            prodL1.espessura_especial !== undefined
              ? Number(prodL1.espessura_especial)
              : L1_DEFAULT.BARRA_CHATA_ESPESSURA_ESPECIAL
          const largMin =
            prodL1.largura_min_espessura_especial !== undefined
              ? Number(prodL1.largura_min_espessura_especial)
              : L1_DEFAULT.BARRA_CHATA_LARGURA_MIN_ESPECIAL
          if (area < areaMin || area > areaMax) {
            extra =
              ' Área da seção ' +
              area.toFixed(2) +
              ' mm² fora da faixa (' +
              areaMin +
              '–' +
              areaMax +
              ' mm²).'
          }
          if (Math.abs(d2 - espEsp) < 0.01 && d1 < largMin) {
            extra += ' Espessura 7,94 mm requer largura ≥ 25,40 mm (regra especial do manual).'
          }
        }
        quadro.push(
          linha(
            '1. Dimensional',
            dentro && !extra ? 'Dentro da faixa L1 do manual.' : 'Fora da faixa L1.' + extra,
            dentro && !extra ? 'OK' : 'FORA',
            dentro && !extra
              ? 'Prosseguir.'
              : 'Avaliar ajuste dimensional ou condição especial de fornecimento.',
            'Engenharia / Qualidade',
          ),
        )
      } else {
        quadro.push(
          linha(
            '1. Dimensional',
            'Produto sem faixa L1 cadastrada nas premissas.',
            'PENDENTE',
            'Importar faixa L1 do produto em Parâmetros e Premissas Técnicas.',
            'Qualidade',
          ),
        )
      }

      if (!compr) {
        quadro.push(
          linha(
            '2. Comprimento',
            'Comprimento não informado.',
            'PENDENTE',
            'Informar o comprimento solicitado.',
            'Comercial',
          ),
        )
      } else {
        const l2 = comprimentosL2.find(
          (c) => Math.abs(Number(c.dados.mm || c.dados.comprimento_mm || 0) - compr) < 0.01,
        )
        quadro.push(
          linha(
            '2. Comprimento',
            l2 ? 'Dentro dos comprimentos padrão (L2).' : 'Fora dos comprimentos padrão (L2).',
            l2 ? 'OK' : 'ATENCAO',
            l2 ? 'Prosseguir.' : 'Confirmar viabilidade de produção com o PCP.',
            'PCP',
          ),
        )
      }

      if (!compr || (!tolPos && !tolNeg)) {
        quadro.push(
          linha(
            '3. Tolerância de comprimento',
            'Tolerância não informada.',
            'PENDENTE',
            'Informar tolerâncias +/− do comprimento.',
            'Comercial',
          ),
        )
      } else {
        quadro.push(
          linha(
            '3. Tolerância de comprimento',
            d.conformeCnf
              ? 'Conforme CNF — padrões PGQ 8.2.001 aplicados.'
              : 'Tolerância fora da CNF.',
            d.conformeCnf ? 'OK' : 'ATENCAO',
            d.conformeCnf ? 'Prosseguir.' : 'Validar tolerância com Qualidade.',
            'Qualidade',
          ),
        )
      }

      if (!aco) {
        quadro.push(
          linha(
            '4. Aço / disponibilidade de MP',
            'Aço não informado.',
            'PENDENTE',
            'Informar o aço/grau solicitado.',
            'Comercial',
          ),
        )
      } else if (!acoInfo) {
        quadro.push(
          linha(
            '4. Aço / disponibilidade de MP',
            'Aço fora do catálogo de premissas.',
            'PENDENTE',
            'Importar aço em Parâmetros e Premissas Técnicas ou escolher aço cadastrado.',
            'PCP / Suprimentos',
          ),
        )
      } else {
        const disponivel = String(
          acoInfo.dados.disponivel || acoInfo.dados.mp_disponivel || '',
        ).toLowerCase()
        const fora = disponivel === 'nao' || disponivel === 'false'
        quadro.push(
          linha(
            '4. Aço / disponibilidade de MP',
            fora ? 'Aço sem MP disponível.' : 'Aço com MP disponível.',
            fora ? 'FORA' : 'OK',
            fora ? 'Avaliar aço alternativo com o cliente.' : 'Prosseguir.',
            'PCP / Suprimentos',
          ),
        )
      }

      quadro.push(
        linha(
          '5. Qualidade superficial',
          d.conformeCnf
            ? 'Conforme CNF — padrões PGQ 8.2.001.'
            : 'Requisitos especiais declarados.',
          d.conformeCnf ? 'OK' : 'ATENCAO',
          d.conformeCnf ? 'Prosseguir.' : 'Registrar requisito e validar com Qualidade.',
          'Qualidade',
        ),
      )

      if (!aplicacao || aplicacao === 'NAO_INFORMADA') {
        quadro.push(
          linha(
            '6. Aplicação',
            'Aplicação não informada.',
            'PENDENTE',
            'Informar a aplicação da peça.',
            'Comercial',
          ),
        )
      } else {
        const compativelCnf = d.conformeCnf
          ? aplicInfo
            ? aplicInfo.dados.compativel_cnf !== false
            : true
          : true
        quadro.push(
          linha(
            '6. Aplicação',
            compativelCnf ? 'Aplicação compatível com a CNF.' : 'Aplicação incompatível com a CNF.',
            compativelCnf ? 'OK' : 'ATENCAO',
            compativelCnf ? 'Prosseguir.' : 'Revisar aplicação ou condição especial.',
            'Engenharia',
          ),
        )
      }

      const req = String(d.requisitosAlemCnf || 'NAO').toUpperCase()
      quadro.push(
        linha(
          '7. Requisitos além da CNF',
          req === 'SIM'
            ? 'Requisitos além da CNF declarados.'
            : req === 'NAO_SEI'
              ? 'Cliente não sabe informar.'
              : 'Nenhum requisito além da CNF.',
          req === 'SIM' ? 'ATENCAO' : req === 'NAO_SEI' ? 'PENDENTE' : 'OK',
          req === 'SIM'
            ? 'Levantar requisitos com Engenharia/Qualidade.'
            : req === 'NAO_SEI'
              ? 'Esclarecer com o cliente.'
              : 'Prosseguir.',
          req === 'SIM' ? 'Engenharia / Qualidade' : 'Comercial',
        ),
      )

      const numPecas = Number(d.numPecas) || 0
      const demandaT = Number(d.demandaMensalT) || 0
      const campMin = produto ? param('CAMPANHAS_MINIMAS', produto) : null
      const minPecas = campMin ? Number(campMin.min_pecas || campMin.minPecas || 0) : 0
      const minT = campMin ? Number(campMin.min_t || campMin.minT || 0) : 0
      if (!numPecas && !demandaT) {
        quadro.push(
          linha(
            '8. Volume e campanha mínima',
            'Volume não informado.',
            'PENDENTE',
            'Informar nº de peças e/ou demanda mensal (t/mês).',
            'Comercial',
          ),
        )
      } else if ((minPecas && numPecas < minPecas) || (minT && demandaT < minT)) {
        quadro.push(
          linha(
            '8. Volume e campanha mínima',
            'Volume abaixo da campanha mínima (' +
              (minPecas ? minPecas + ' peças' : '') +
              (minPecas && minT ? ' / ' : '') +
              (minT ? minT + ' t/mês' : '') +
              ').',
            'VIABILIDADE_DE_PRODUCAO',
            'Viável como não consolidado — avaliar trial lote (fatia futura).',
            'PCP',
          ),
        )
      } else {
        quadro.push(
          linha(
            '8. Volume e campanha mínima',
            'Volume dentro da campanha mínima.',
            'OK',
            'Prosseguir.',
            'PCP',
          ),
        )
      }

      const coerencia = (() => {
        if (!acoInfo || !aplicInfo) return 'PENDENTE'
        const aplicacoesAco = acoInfo.dados.aplicacoes || acoInfo.dados.aplicacoes_compativeis
        if (!aplicacoesAco || !Array.isArray(aplicacoesAco)) return 'PENDENTE'
        return aplicacoesAco.indexOf(aplicacao) !== -1 ? 'OK' : 'ATENCAO'
      })()
      quadro.push(
        linha(
          '9. Coerência aço × aplicação',
          coerencia === 'PENDENTE'
            ? 'Sem dados de coerência nas premissas.'
            : coerencia === 'OK'
              ? 'Aço coerente com a aplicação.'
              : 'Aço incoerente com a aplicação.',
          coerencia,
          coerencia === 'PENDENTE'
            ? 'Importar composição/coerência de aços nas premissas.'
            : coerencia === 'OK'
              ? 'Prosseguir.'
              : 'Avaliar aço alternativo com Engenharia.',
          'Engenharia',
        ),
      )

      const pendentes = quadro.filter((l) => l.resultado === 'PENDENTE').length
      const temFora = quadro.some((l) => l.resultado === 'FORA')
      const temAtencao = quadro.some((l) => l.resultado === 'ATENCAO')
      const temViabilidade = quadro.some((l) => l.resultado === 'VIABILIDADE_DE_PRODUCAO')

      let resultadoTecnico
      if (pendentes > 0) resultadoTecnico = 'INCOMPLETO'
      else if (temFora) resultadoTecnico = 'VERMELHO'
      else if (temAtencao || temViabilidade) resultadoTecnico = 'AMARELO'
      else resultadoTecnico = 'VERDE'

      const resumo =
        pendentes > 0
          ? 'Incompleto — faltam critérios obrigatórios.'
          : temFora
            ? 'Vermelho — fora da condição normal.'
            : temAtencao
              ? 'Amarelo — condicionada (exige validação).'
              : temViabilidade
                ? 'Amarelo — viabilidade de produção (viável não consolidado → trial lote).'
                : 'Verde — condição normal / aceita.'

      return { quadro, resultadoTecnico, resultadoResumo: resumo, cnf: CNF_PGQ }
    }

    const rec = $app.findRecordById('consultas_mto', e.request.pathValue('id'))
    const entrada = {
      produto: rec.getString('produto'),
      conformeCnf: rec.getBool('conforme_cnf'),
      dimensao1Mm: rec.getFloat('dimensao1_mm'),
      dimensao2Mm: rec.getFloat('dimensao2_mm'),
      comprimentoSolicitadoMm: rec.getFloat('comprimento_solicitado_mm'),
      toleranciaComprimentoPos: rec.getFloat('tolerancia_comprimento_pos'),
      toleranciaComprimentoNeg: rec.getFloat('tolerancia_comprimento_neg'),
      aco: rec.getString('aco'),
      aplicacao: rec.getString('aplicacao'),
      requisitosAlemCnf: rec.getString('requisitos_alem_cnf'),
      numPecas: rec.getInt('num_pecas'),
      demandaMensalT: rec.getFloat('demanda_mensal_t'),
    }
    const analise = analisar(entrada)
    rec.set('quadro', analise.quadro)
    rec.set('resultado_tecnico', analise.resultadoTecnico)
    rec.set('resultado_resumo', analise.resultadoResumo)
    $app.save(rec)

    try {
      const evCol = $app.findCollectionByNameOrId('consultas_mto_eventos')
      const ev = new Record(evCol)
      ev.set('consulta_id', rec.id)
      ev.set('codigo', rec.getString('codigo'))
      ev.set('evento', 'REANALISE')
      ev.set('detalhes', 'Motor de análise reexecutado. Resultado: ' + analise.resultadoTecnico)
      ev.set('usuario_id', (e.auth && e.auth.id) || '')
      ev.set('usuario_nome', (e.auth && e.auth.name) || '')
      $app.save(ev)
    } catch (_) {}

    return e.json(200, {
      success: true,
      resultadoTecnico: analise.resultadoTecnico,
      resultadoResumo: analise.resultadoResumo,
      quadro: analise.quadro,
    })
  },
  $apis.requireAuth(),
)

// -------------------------------------------------------------------------
// POST /backend/v1/consultas-mto/premissas/importar
// Importação de premissas (CSV/TSV) → consultas_mto_params, com auditoria
// por linha em consultas_mto_eventos (valor anterior, novo, responsável, data).
// Restrita a administradores técnicos.
// -------------------------------------------------------------------------
routerAdd(
  'POST',
  '/backend/v1/consultas-mto/premissas/importar',
  (e) => {
    function parseCsv(text) {
      const linhas = []
      let campo = ''
      let linha = []
      let aspas = false
      for (let i = 0; i < text.length; i++) {
        const ch = text[i]
        if (aspas) {
          if (ch === '"') {
            if (text[i + 1] === '"') {
              campo += '"'
              i++
            } else {
              aspas = false
            }
          } else {
            campo += ch
          }
        } else if (ch === '"') {
          aspas = true
        } else if (ch === ';' || ch === ',' || ch === '\t') {
          linha.push(campo)
          campo = ''
        } else if (ch === '\n') {
          linha.push(campo)
          campo = ''
          linhas.push(linha)
          linha = []
        } else if (ch === '\r') {
          // ignorado
        } else {
          campo += ch
        }
      }
      if (campo !== '' || linha.length) {
        linha.push(campo)
        linhas.push(linha)
      }
      return linhas.filter((l) => l.some((c) => String(c).trim() !== ''))
    }

    const auth = e.auth
    const role = auth ? String(auth.get('role') || '').toUpperCase() : ''
    const permitidos = ['ADMIN', 'ADMINISTRADOR', 'DEV', 'TI', 'TECNICO', 'QUALIDADE']
    if (!auth || permitidos.indexOf(role) === -1) {
      return e.json(403, {
        success: false,
        message: 'Importação restrita a administradores técnicos.',
      })
    }
    const body = e.requestInfo().body || {}
    const tabela = String(body.tabela || '')
      .trim()
      .toUpperCase()
    const conteudo = String(body.conteudo || '')
    const origem = String(body.origem || 'IMPORTACAO')
      .trim()
      .toUpperCase()
    if (!tabela || !conteudo) {
      return e.json(400, {
        success: false,
        message: 'Informe a tabela de destino e o conteúdo do arquivo (CSV/TSV).',
      })
    }
    const linhas = parseCsv(conteudo)
    if (linhas.length < 2) {
      return e.json(400, { success: false, message: 'Arquivo sem linhas de dados.' })
    }
    const header = linhas[0].map((h) => String(h).trim().toLowerCase())
    const idxDe = (nomes) => header.findIndex((h) => nomes.indexOf(h) !== -1)
    const iChave = idxDe(['chave', 'key', 'codigo', 'código'])
    const iDesc = idxDe(['descricao', 'descrição', 'nome'])
    const iGrupo = idxDe(['grupo'])
    const colunasDados = []
    for (let i = 0; i < header.length; i++) {
      if (i !== iChave && i !== iDesc && i !== iGrupo) colunasDados.push(i)
    }
    if (iChave === -1) {
      return e.json(400, {
        success: false,
        message: "Coluna 'chave' não encontrada no cabeçalho do arquivo.",
      })
    }
    const nomeUsuario = (auth && auth.get('name')) || ''
    let importados = 0
    $app.runInTransaction(function () {
      for (let l = 1; l < linhas.length; l++) {
        const cels = linhas[l]
        const chave = iChave >= 0 ? String(cels[iChave] || '').trim() : ''
        if (!chave) continue
        const dados = {}
        for (const ci of colunasDados) {
          const valor = String(cels[ci] === undefined ? '' : cels[ci]).trim()
          if (valor !== '') dados[header[ci]] = valor
        }
        let rec = null
        try {
          rec = $app.findFirstRecordByFilter(
            'consultas_mto_params',
            "tabela = '" + tabela + "' && chave = '" + chave.replace(/'/g, "''") + "'",
          )
        } catch (_) {
          rec = null
        }
        const valorAnterior = rec ? JSON.stringify(asMap(rec.get('dados'))) : '(novo)'
        if (!rec) {
          const col = $app.findCollectionByNameOrId('consultas_mto_params')
          rec = new Record(col)
          rec.set('tabela', tabela)
          rec.set('chave', chave)
        }
        rec.set('descricao', iDesc >= 0 ? String(cels[iDesc] || '').trim() : chave)
        rec.set('grupo', iGrupo >= 0 ? String(cels[iGrupo] || '').trim() : '')
        rec.set('dados', dados)
        rec.set('ativo', true)
        rec.set('origem', origem)
        rec.set('alterado_por', nomeUsuario)
        $app.save(rec)
        importados++
        try {
          const evCol = $app.findCollectionByNameOrId('consultas_mto_eventos')
          const ev = new Record(evCol)
          ev.set('consulta_id', 'PARAMS_' + tabela)
          ev.set('codigo', tabela + '/' + chave)
          ev.set('evento', 'PREMISSA_IMPORTADA')
          ev.set('detalhes', 'Antes: ' + valorAnterior + ' | Depois: ' + JSON.stringify(dados))
          ev.set('usuario_id', (auth && auth.id) || '')
          ev.set('usuario_nome', nomeUsuario)
          $app.save(ev)
        } catch (_) {}
      }
    })
    return e.json(200, { success: true, importados: importados })
  },
  $apis.requireAuth(),
)
