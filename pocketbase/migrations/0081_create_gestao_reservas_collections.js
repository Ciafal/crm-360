/// <reference path="../pb_data/types.d.ts" />
// Gestão de Reservas (Suprimentos) — fatia 1
// Coleções: reservas_cab (cabeçalho), reservas_itens (itens), catalogo_materiais (catálogo local do HUB),
// reservas_audit (trilha de auditoria), reservas_parametros (parametrizações, inclui tipos de movimento).
// Integração SAP ECC (BAPIs MB21/MB22/MB23/MB25/MB26/MIGO/MBVR) NÃO existe nesta plataforma:
// reservas não integradas recebem identificação interna com prefixo HUB- e status próprio.
migrate(
  (app) => {
    // ------------------------------------------------------------------
    // 1. reservas_parametros — parâmetros do módulo (tipos de movimento etc.)
    // ------------------------------------------------------------------
    if (!app.hasTable('reservas_parametros')) {
      app.save(
        new Collection({
          name: 'reservas_parametros',
          type: 'base',
          listRule: "@request.auth.id != ''",
          viewRule: "@request.auth.id != ''",
          createRule: "@request.auth.id != ''",
          updateRule: "@request.auth.id != ''",
          deleteRule: null,
          fields: [
            { name: 'chave', type: 'text', required: true },
            { name: 'valor', type: 'text' },
            { name: 'descricao', type: 'text' },
            { name: 'ativo', type: 'bool' },
            { name: 'atualizado_por', type: 'text' },
            { name: 'created', type: 'autodate', onCreate: true },
            { name: 'updated', type: 'autodate', onUpdate: true },
          ],
          indexes: ['CREATE UNIQUE INDEX idx_reservas_param_chave ON reservas_parametros (chave)'],
        }),
      )
    }

    // ------------------------------------------------------------------
    // 2. catalogo_materiais — catálogo LOCAL do HUB (não é o catálogo SAP)
    // ------------------------------------------------------------------
    if (!app.hasTable('catalogo_materiais')) {
      app.save(
        new Collection({
          name: 'catalogo_materiais',
          type: 'base',
          listRule: "@request.auth.id != ''",
          viewRule: "@request.auth.id != ''",
          createRule: "@request.auth.id != ''",
          updateRule: "@request.auth.id != ''",
          deleteRule: null,
          fields: [
            { name: 'codigo', type: 'text', required: true },
            { name: 'descricao', type: 'text', required: true },
            { name: 'tipo', type: 'text' }, // MATERIAL_RODIZO | FERRAMENTA | EPI | SERVICO | OUTROS
            { name: 'unidade', type: 'text', required: true }, // UN | KG | PC | MT | CJ | L
            { name: 'grupo_materia', type: 'text' },
            // Estoque por depósito: JSON [{"deposito":"CD-01","quantidade":120}, ...]
            { name: 'estoque_depositos', type: 'text' },
            { name: 'estoque_total', type: 'number' },
            { name: 'ativo', type: 'bool' },
            { name: 'created', type: 'autodate', onCreate: true },
            { name: 'updated', type: 'autodate', onUpdate: true },
          ],
          indexes: ['CREATE UNIQUE INDEX idx_catalogo_mat_codigo ON catalogo_materiais (codigo)'],
        }),
      )

      // Seed mínimo (catálogo local do HUB — dados ilustrativos para a pesquisa funcionar)
      const seedMateriais = [
        {
          codigo: 'MAT-0001',
          descricao: 'Barra chata aço carbono 1020 - 1/2" x 1/4"',
          tipo: 'MATERIAL_RODIZO',
          unidade: 'UN',
          grupo: 'Aços Planos',
          estoques: [
            { deposito: 'CD-01', quantidade: 340 },
            { deposito: 'CD-02', quantidade: 85 },
          ],
        },
        {
          codigo: 'MAT-0002',
          descricao: 'Cantoneira aço carbono 1020 - 2" x 3/16"',
          tipo: 'MATERIAL_RODIZO',
          unidade: 'UN',
          grupo: 'Perfis Estruturais',
          estoques: [{ deposito: 'CD-01', quantidade: 210 }],
        },
        {
          codigo: 'MAT-0003',
          descricao: 'Chapa galvanizada 26 - 1,00 x 2,00 m',
          tipo: 'MATERIAL_RODIZO',
          unidade: 'PC',
          grupo: 'Chapas',
          estoques: [
            { deposito: 'CD-01', quantidade: 12 },
            { deposito: 'CD-02', quantidade: 3 },
          ],
        },
        {
          codigo: 'MAT-0004',
          descricao: 'Eletrodo solda 7018 - 3,25 mm (pacote 5kg)',
          tipo: 'MATERIAL_RODIZO',
          unidade: 'PC',
          grupo: 'Solda & Consumíveis',
          estoques: [{ deposito: 'CD-01', quantidade: 0 }],
        },
        {
          codigo: 'MAT-0005',
          descricao: 'Disco de corte 7" para metal',
          tipo: 'MATERIAL_RODIZO',
          unidade: 'PC',
          grupo: 'Abrasivos',
          estoques: [{ deposito: 'CD-01', quantidade: 8 }],
        },
        {
          codigo: 'MAT-0006',
          descricao: 'Oxigênio industrial - cilindro',
          tipo: 'MATERIAL_RODIZO',
          unidade: 'UN',
          grupo: 'Gases',
          estoques: [{ deposito: 'CD-02', quantidade: 2 }],
        },
        {
          codigo: 'MAT-0007',
          descricao: 'Parafuso sextavado 1/2" x 2" (cento)',
          tipo: 'MATERIAL_RODIZO',
          unidade: 'CJ',
          grupo: 'Fixação',
          estoques: [{ deposito: 'CD-01', quantidade: 46 }],
        },
        {
          codigo: 'MAT-0008',
          descricao: 'Luva de vaqueta CA 15200',
          tipo: 'EPI',
          unidade: 'UN',
          grupo: 'EPI',
          estoques: [{ deposito: 'CD-01', quantidade: 60 }],
        },
        {
          codigo: 'MAT-0009',
          descricao: 'Óculos de proteção incolor',
          tipo: 'EPI',
          unidade: 'UN',
          grupo: 'EPI',
          estoques: [{ deposito: 'CD-01', quantidade: 0 }],
        },
        {
          codigo: 'MAT-0010',
          descricao: 'Graxa industrial lubrificante - balde 5 kg',
          tipo: 'OUTROS',
          unidade: 'UN',
          grupo: 'Lubrificantes',
          estoques: [{ deposito: 'CD-02', quantidade: 18 }],
        },
      ]
      const catalogoCol = app.findCollectionByNameOrId('catalogo_materiais')
      for (const m of seedMateriais) {
        const total = m.estoques.reduce((acc, e) => acc + e.quantidade, 0)
        const rec = new Record(catalogoCol)
        rec.set('codigo', m.codigo)
        rec.set('descricao', m.descricao)
        rec.set('tipo', m.tipo)
        rec.set('unidade', m.unidade)
        rec.set('grupo_materia', m.grupo)
        rec.set('estoque_depositos', JSON.stringify(m.estoques))
        rec.set('estoque_total', total)
        rec.set('ativo', true)
        app.save(rec)
      }
    }

    // ------------------------------------------------------------------
    // 3. reservas_cab — cabeçalho da reserva (identificação interna HUB-)
    // ------------------------------------------------------------------
    if (!app.hasTable('reservas_cab')) {
      app.save(
        new Collection({
          name: 'reservas_cab',
          type: 'base',
          listRule: "@request.auth.id != ''",
          viewRule: "@request.auth.id != ''",
          createRule: "@request.auth.id != ''",
          updateRule: "@request.auth.id != ''",
          deleteRule: "@request.auth.id != '' && status = 'RASCUNHO'",
          fields: [
            { name: 'numero_hub', type: 'text', required: true }, // HUB-RES-XXXXXX
            { name: 'numero_sap', type: 'text' }, // NUNCA gerado aqui — apenas pós-integração real
            { name: 'status', type: 'text', required: true }, // ver STATUS_RESERVA (service)
            { name: 'prioridade', type: 'text', required: true }, // BAIXA | NORMAL | ALTA | URGENTE
            // Requisitante / criador
            { name: 'requisitante_id', type: 'text', required: true },
            { name: 'requisitante_nome', type: 'text', required: true },
            { name: 'requisitante_departamento', type: 'text' },
            { name: 'criado_por_id', type: 'text', required: true },
            { name: 'criado_por_nome', type: 'text', required: true },
            // Cabeçalho (espelho MB21)
            { name: 'empresa', type: 'text', required: true }, // ex.: 1000 - CIAFAL
            { name: 'centro', type: 'text', required: true }, // ex.: 1100 - Matriz
            { name: 'deposito', type: 'text' },
            { name: 'centro_custo', type: 'text' },
            { name: 'ordem', type: 'text' },
            { name: 'tipo_movimento', type: 'text', required: true }, // vem de parametrização
            { name: 'data_solicitacao', type: 'text', required: true }, // ISO
            { name: 'data_necessidade', type: 'text', required: true }, // ISO
            { name: 'justificativa', type: 'text' },
            { name: 'observacoes', type: 'text' },
            // Integração SAP (adaptador — ponto de plug futuro)
            { name: 'integracao_sap_status', type: 'text' }, // PENDENTE | ERRO | OK (nunca 'OK' nesta fatia)
            { name: 'integracao_sap_mensagem', type: 'text' },
            // Auditoria
            { name: 'cancelado_por', type: 'text' },
            { name: 'cancelado_em', type: 'text' },
            { name: 'cancelamento_motivo', type: 'text' },
            { name: 'alteracao_solicitada_por', type: 'text' },
            { name: 'alteracao_solicitada_em', type: 'text' },
            { name: 'created', type: 'autodate', onCreate: true },
            { name: 'updated', type: 'autodate', onUpdate: true },
          ],
          indexes: [
            'CREATE UNIQUE INDEX idx_reservas_cab_numero ON reservas_cab (numero_hub)',
            'CREATE INDEX idx_reservas_cab_status ON reservas_cab (status)',
            'CREATE INDEX idx_reservas_cab_req ON reservas_cab (requisitante_id)',
            'CREATE INDEX idx_reservas_cab_data_sol ON reservas_cab (data_solicitacao)',
          ],
        }),
      )
    }

    // ------------------------------------------------------------------
    // 4. reservas_itens — itens da reserva
    // ------------------------------------------------------------------
    if (!app.hasTable('reservas_itens')) {
      app.save(
        new Collection({
          name: 'reservas_itens',
          type: 'base',
          listRule: "@request.auth.id != ''",
          viewRule: "@request.auth.id != ''",
          createRule: "@request.auth.id != ''",
          updateRule: "@request.auth.id != ''",
          deleteRule: "@request.auth.id != ''",
          fields: [
            { name: 'reserva_id', type: 'text', required: true }, // id de reservas_cab
            { name: 'numero_item', type: 'number', required: true },
            { name: 'material_codigo', type: 'text', required: true },
            { name: 'material_descricao', type: 'text', required: true },
            { name: 'unidade', type: 'text', required: true },
            { name: 'quantidade', type: 'number', required: true },
            { name: 'quantidade_atendida', type: 'number' },
            { name: 'deposito', type: 'text' },
            { name: 'data_necessidade', type: 'text' }, // ISO
            { name: 'centro_custo', type: 'text' },
            { name: 'destinatario', type: 'text' },
            { name: 'observacao', type: 'text' },
            { name: 'created', type: 'autodate', onCreate: true },
            { name: 'updated', type: 'autodate', onUpdate: true },
          ],
          indexes: [
            'CREATE INDEX idx_reservas_itens_cab ON reservas_itens (reserva_id)',
            'CREATE INDEX idx_reservas_itens_mat ON reservas_itens (material_codigo)',
          ],
        }),
      )
    }

    // ------------------------------------------------------------------
    // 5. reservas_audit — trilha de auditoria + idempotência do adaptador SAP
    // ------------------------------------------------------------------
    if (!app.hasTable('reservas_audit')) {
      app.save(
        new Collection({
          name: 'reservas_audit',
          type: 'base',
          listRule: "@request.auth.id != ''",
          viewRule: "@request.auth.id != ''",
          createRule: "@request.auth.id != ''",
          updateRule: null,
          deleteRule: null,
          fields: [
            { name: 'entidade', type: 'text', required: true }, // reservas_cab | reservas_itens
            { name: 'entidade_id', type: 'text', required: true },
            { name: 'acao', type: 'text', required: true }, // CRIAR | SALVAR_RASCUNHO | ENVIAR | CANCELAR ...
            { name: 'usuario_id', type: 'text' },
            { name: 'usuario_nome', type: 'text' },
            { name: 'detalhes', type: 'text' }, // JSON livre
            { name: 'idempotencia_chave', type: 'text' }, // chave de idempotência p/ o adaptador SAP
            { name: 'created', type: 'autodate', onCreate: true },
          ],
          indexes: [
            'CREATE INDEX idx_reservas_audit_ent ON reservas_audit (entidade, entidade_id)',
            'CREATE UNIQUE INDEX idx_reservas_audit_idem ON reservas_audit (idempotencia_chave)',
          ],
        }),
      )
    }

    // ------------------------------------------------------------------
    // 6. Seed de parametrizações (tipos de movimento — NÃO fixados em código)
    // ------------------------------------------------------------------
    if (app.countRecords('reservas_parametros') === 0) {
      const seedParametros = [
        {
          chave: 'RESERVAS_TIPOS_MOVIMENTO',
          valor:
            '201:Retirada p/ consumo;311:Transferência p/ depósito;Z01:Reserva de manutenção;Z02:Reserva de projeto;Z03:Reserva administrativa',
          descricao:
            'Lista de tipos de movimento SAP disponíveis para reservas (código:descrição separados por ponto e vírgula)',
          ativo: true,
        },
        {
          chave: 'RESERVAS_EMPRESA_PADRAO',
          valor: '1000 - CIAFAL Ferro & Aço',
          descricao: 'Empresa padrão para novas reservas',
          ativo: true,
        },
        {
          chave: 'RESERVAS_CENTROS',
          valor: '1100:Matriz CIAFAL;1200:Filial Interior',
          descricao: 'Centros disponíveis (código:descrição)',
          ativo: true,
        },
        {
          chave: 'RESERVAS_DEPOSITOS',
          valor: 'CD-01:Depósito Central;CD-02:Depósito Apoio',
          descricao: 'Depósitos disponíveis (código:descrição)',
          ativo: true,
        },
        {
          chave: 'RESERVAS_INTEGRACAO_SAP',
          valor: 'PENDENTE',
          descricao:
            'Estado da integração SAP ECC (BAPIs MB21/MB22/MB23/MB25/MB26/MIGO/MBVR). Enquanto PENDENTE, reservas ficam com identificação HUB- e status AGUARDANDO_INTEGRACAO_SAP',
          ativo: true,
        },
      ]
      const parametrosCol = app.findCollectionByNameOrId('reservas_parametros')
      for (const p of seedParametros) {
        const rec = new Record(parametrosCol)
        rec.set('chave', p.chave)
        rec.set('valor', p.valor)
        rec.set('descricao', p.descricao)
        rec.set('ativo', p.ativo)
        app.save(rec)
      }
    }
  },
  (app) => {
    // migrate:down — remove as coleções da Gestão de Reservas
    for (const name of [
      'reservas_audit',
      'reservas_itens',
      'reservas_cab',
      'catalogo_materiais',
      'reservas_parametros',
    ]) {
      if (app.hasTable(name)) {
        const col = app.findCollectionByNameOrId(name)
        if (col) app.delete(col)
      }
    }
  },
)
