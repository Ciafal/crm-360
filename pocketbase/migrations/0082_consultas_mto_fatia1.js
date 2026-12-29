/// <reference path="../pb_data/types.d.ts" />
// Consultas MTO (Make to Order) — fatia 1
// Coleções: consultas_mto (cabeçalho + quadro técnico), consultas_mto_eventos (trilha),
// consultas_mto_params (tabelas de premissas importadas da planilha pelo próprio app).
//
// IMPORTANTE: os DADOS de premissas (linhas da planilha de Consultas MTO) NUNCA são
// embutidos em seeds/código — são importados pelo usuário via tela "Parâmetros e
// Premissas Técnicas". Os únicos seeds permitidos aqui são os defaults oficiais
// documentados no MANUAL do Filtro de Consultas (CNF PGQ 8.2.001), ver 0083.
migrate(
  (app) => {
    // ---------------------------------------------------------------------
    // 1. consultas_mto_params — premissas importadas (catálogo de produtos,
    //    aços, tarugos, comprimentos L2, tolerâncias, campanhas mínimas,
    //    aplicações, composição química etc. — uma linha por registro).
    // ---------------------------------------------------------------------
    if (!app.hasTable('consultas_mto_params')) {
      app.save(
        new Collection({
          name: 'consultas_mto_params',
          type: 'base',
          listRule: "@request.auth.id != ''",
          viewRule: "@request.auth.id != ''",
          createRule: "@request.auth.id != ''",
          updateRule: "@request.auth.id != ''",
          deleteRule: null,
          fields: [
            { name: 'tabela', type: 'text', required: true }, // ex.: PRODUTOS, ACOS, TARUGOS...
            { name: 'chave', type: 'text', required: true }, // chave única dentro da tabela
            { name: 'descricao', type: 'text' },
            { name: 'grupo', type: 'text' }, // agrupamento opcional (ex.: família de aço)
            { name: 'dados', type: 'json' }, // demais colunas da aba (objeto)
            { name: 'ativo', type: 'bool' },
            { name: 'origem', type: 'text' }, // IMPORTACAO | MANUAL | SEED_MANUAL_PDF
            { name: 'alterado_por', type: 'text' },
            { name: 'alterado_em', type: 'autodate', onUpdate: true },
            { name: 'created', type: 'autodate', onCreate: true },
            { name: 'updated', type: 'autodate', onUpdate: true },
          ],
          indexes: [
            'CREATE UNIQUE INDEX idx_consultas_mto_params ON consultas_mto_params (tabela, chave)',
          ],
        }),
      )
    }

    // ---------------------------------------------------------------------
    // 2. consultas_mto — cabeçalho da consulta + quadro de análise técnica
    // ---------------------------------------------------------------------
    if (!app.hasTable('consultas_mto')) {
      app.save(
        new Collection({
          name: 'consultas_mto',
          type: 'base',
          listRule: "@request.auth.id != ''",
          viewRule: "@request.auth.id != ''",
          createRule: "@request.auth.id != ''",
          updateRule: "@request.auth.id != ''",
          deleteRule: null,
          fields: [
            { name: 'codigo', type: 'text', required: true }, // CONS-MTO-AA/XXXX
            // Identificação comercial
            { name: 'cliente_id', type: 'text' },
            { name: 'cliente_nome', type: 'text', required: true },
            { name: 'cliente_codigo_sap', type: 'text' },
            { name: 'cliente_cnpj', type: 'text' },
            { name: 'representante', type: 'text' },
            { name: 'responsavel_id', type: 'text', required: true },
            { name: 'responsavel_nome', type: 'text', required: true },
            { name: 'oportunidade_id', type: 'text' },
            { name: 'num_pecas', type: 'number' },
            { name: 'demanda_mensal_t', type: 'number' },
            { name: 'anexos', type: 'text' }, // lista de nomes separados por ;
            { name: 'observacoes', type: 'text' },
            // Características técnicas
            { name: 'produto', type: 'text', required: true }, // REDONDO|QUADRADO|BARRA_CHATA|CANTONEIRA
            { name: 'canto', type: 'text' }, // RETO|ARREDONDADO|LIVRE
            { name: 'conforme_cnf', type: 'bool' },
            { name: 'dimensao1_mm', type: 'number' },
            { name: 'dimensao2_mm', type: 'number' },
            { name: 'comprimento_solicitado_mm', type: 'number' },
            { name: 'tolerancia_comprimento_pos', type: 'number' },
            { name: 'tolerancia_comprimento_neg', type: 'number' },
            { name: 'aco', type: 'text' },
            { name: 'aplicacao', type: 'text' },
            { name: 'requisitos_alem_cnf', type: 'text' }, // NAO|SIM|NAO_SEI
            { name: 'ea_vigente', type: 'bool' },
            { name: 'ea_id', type: 'text' },
            { name: 'peca_uso_final', type: 'text' },
            { name: 'mp_disponivel', type: 'text' }, // SIM|NAO|PENDENTE_PCP
            // Motor de análise
            { name: 'resultado_tecnico', type: 'text' }, // INCOMPLETO|VERDE|AMARELO|VERMELHO
            { name: 'resultado_resumo', type: 'text' },
            { name: 'quadro', type: 'json' }, // [{criterio, situacao, resultado, oQueFazer, setorResponsavel, deAcordo, aprovador, dataAprovacao}]
            // Workflow (separado do resultado técnico)
            { name: 'status', type: 'text', required: true }, // RASCUNHO|EM_ANALISE|APROVADA|REPROVADA|EM_DESENVOLVIMENTO
            { name: 'created', type: 'autodate', onCreate: true },
            { name: 'updated', type: 'autodate', onUpdate: true },
          ],
          indexes: [
            'CREATE UNIQUE INDEX idx_consultas_mto_codigo ON consultas_mto (codigo)',
            'CREATE INDEX idx_consultas_mto_cliente ON consultas_mto (cliente_id)',
            'CREATE INDEX idx_consultas_mto_status ON consultas_mto (status)',
          ],
        }),
      )
    }

    // ---------------------------------------------------------------------
    // 3. consultas_mto_eventos — trilha de eventos (histórico)
    // ---------------------------------------------------------------------
    if (!app.hasTable('consultas_mto_eventos')) {
      app.save(
        new Collection({
          name: 'consultas_mto_eventos',
          type: 'base',
          listRule: "@request.auth.id != ''",
          viewRule: "@request.auth.id != ''",
          createRule: "@request.auth.id != ''",
          updateRule: null,
          deleteRule: null,
          fields: [
            { name: 'consulta_id', type: 'text', required: true },
            { name: 'codigo', type: 'text' },
            { name: 'evento', type: 'text', required: true },
            { name: 'detalhes', type: 'text' },
            { name: 'usuario_id', type: 'text' },
            { name: 'usuario_nome', type: 'text' },
            { name: 'created', type: 'autodate', onCreate: true },
          ],
          indexes: [
            'CREATE INDEX idx_consultas_mto_eventos ON consultas_mto_eventos (consulta_id)',
          ],
        }),
      )
    }

    // ---------------------------------------------------------------------
    // 4. consultas_mto_seq — sequência anual do código CONS-MTO-AA/XXXX
    //    (linha por ano; o hook de criação incrementa com lock/transação)
    // ---------------------------------------------------------------------
    if (!app.hasTable('consultas_mto_seq')) {
      app.save(
        new Collection({
          name: 'consultas_mto_seq',
          type: 'base',
          listRule: null,
          viewRule: null,
          createRule: null,
          updateRule: null,
          deleteRule: null,
          fields: [
            { name: 'ano', type: 'text', required: true },
            { name: 'sequencial', type: 'number' },
            { name: 'created', type: 'autodate', onCreate: true },
            { name: 'updated', type: 'autodate', onUpdate: true },
          ],
          indexes: ['CREATE UNIQUE INDEX idx_consultas_mto_seq_ano ON consultas_mto_seq (ano)'],
        }),
      )
    }
  },
  (app) => {
    for (const nome of [
      'consultas_mto',
      'consultas_mto_eventos',
      'consultas_mto_params',
      'consultas_mto_seq',
    ]) {
      if (app.hasTable(nome)) app.delete(app.findCollectionByNameOrId(nome))
    }
  },
)
