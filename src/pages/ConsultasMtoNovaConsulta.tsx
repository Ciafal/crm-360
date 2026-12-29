import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Info, Loader2, Save, TriangleAlert } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/hooks/use-auth'
import { useToast } from '@/hooks/use-toast'
import { consultasMtoService } from '@/services/consultas_mto_service'
import type {
  AplicacaoMto,
  CantoMto,
  ConsultaMtoEntrada,
  LinhaQuadroMto,
  ProdutoMto,
  RequisitoAlemCnf,
} from '@/types/consultas_mto'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Switch } from '@/components/ui/switch'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

const PRODUTOS: ProdutoMto[] = ['REDONDO', 'QUADRADO', 'BARRA_CHATA', 'CANTONEIRA']
const CANTOS: CantoMto[] = ['RETO', 'ARREDONDADO', 'LIVRE']
const APLICACOES: AplicacaoMto[] = [
  'SERRALHERIA',
  'ESTRUTURAL',
  'ELETROFERRAGEM',
  'USINAGEM',
  'TREFILACAO',
  'FORJARIA',
  'ESTAMPAGEM',
  'REVENDA',
  'NAO_INFORMADA',
]

const LABEL_PRODUTO: Record<string, string> = {
  REDONDO: 'Redondo',
  QUADRADO: 'Quadrado',
  BARRA_CHATA: 'Barra Chata',
  CANTONEIRA: 'Cantoneira',
}
const LABEL_APLICACAO: Record<string, string> = {
  SERRALHERIA: 'Serralheria',
  ESTRUTURAL: 'Estrutural',
  ELETROFERRAGEM: 'Eletroferragem',
  USINAGEM: 'Usinagem',
  TREFILACAO: 'Trefilação',
  FORJARIA: 'Forjaria',
  ESTAMPAGEM: 'Estampagem',
  REVENDA: 'Revenda',
  NAO_INFORMADA: 'Não informada',
}
const LABEL_CANTO: Record<string, string> = {
  RETO: 'Reto',
  ARREDONDADO: 'Arredondado',
  LIVRE: 'Livre',
}

const MM_POR_POL = 25.4

/** Padrões CNF (PGQ 8.2.001) exibidos no quadro lateral — defaults do MANUAL PDF. */
const CNF_PADRAO = {
  norma: 'PGQ 8.2.001',
  comprimentoPadraoMm: 6000,
  toleranciaComprimento: '+50 / 0 mm',
  toleranciaSecao: 'Conforme tabela PGQ 8.2.001 (± conforme L1)',
  ovalizacaoDiagonais: 'Dentro da CNF',
  qualidadeSuperficial: 'Conforme CNF',
  sanidadeInterna: 'Conforme CNF',
}

const RESULTADO_COR: Record<string, string> = {
  OK: 'bg-green-100 text-green-800',
  DE_ACORDO: 'bg-green-100 text-green-800',
  ATENCAO: 'bg-amber-100 text-amber-800',
  VIABILIDADE_DE_PRODUCAO: 'bg-amber-100 text-amber-800',
  FORA: 'bg-red-100 text-red-800',
  PENDENTE: 'bg-slate-200 text-slate-700',
  NA: 'bg-slate-100 text-slate-500',
}

export default function ConsultasMtoNovaConsulta() {
  const { user } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()

  // Identificação comercial
  const [clienteBusca, setClienteBusca] = useState('')
  const [clientesEncontrados, setClientesEncontrados] = useState<any[]>([])
  const [clienteId, setClienteId] = useState('')
  const [clienteNome, setClienteNome] = useState('')
  const [clienteCodigoSap, setClienteCodigoSap] = useState('')
  const [clienteCnpj, setClienteCnpj] = useState('')
  const [representante, setRepresentante] = useState('')
  const [oportunidadeId, setOportunidadeId] = useState('')
  const [numPecas, setNumPecas] = useState('')
  const [demandaMensalT, setDemandaMensalT] = useState('')
  const [anexos, setAnexos] = useState('')
  const [observacoes, setObservacoes] = useState('')

  // Características técnicas
  const [produto, setProduto] = useState<ProdutoMto | ''>('')
  const [canto, setCanto] = useState<CantoMto | ''>('')
  const [conformeCnf, setConformeCnf] = useState(true)
  const [dim1Input, setDim1Input] = useState('')
  const [dim2Input, setDim2Input] = useState('')
  const [unidade, setUnidade] = useState<'mm' | 'pol'>('mm')
  const [comprimentoSolicitadoMm, setComprimentoSolicitadoMm] = useState('')
  const [tolPos, setTolPos] = useState('')
  const [tolNeg, setTolNeg] = useState('')
  const [aco, setAco] = useState('')
  const [aplicacao, setAplicacao] = useState<AplicacaoMto | ''>('')
  const [requisitosAlemCnf, setRequisitosAlemCnf] = useState<RequisitoAlemCnf>('NAO')
  const [eaVigente, setEaVigente] = useState(false)
  const [pecaUsoFinal, setPecaUsoFinal] = useState('')
  const [mpDisponivel, setMpDisponivel] = useState<'SIM' | 'NAO' | 'PENDENTE_PCP'>('PENDENTE_PCP')

  // Parâmetros do banco (aços, L2, aplicações — importados pelo usuário)
  const [acosLista, setAcosLista] = useState<{ chave: string; descricao: string }[]>([])
  const [l2Lista, setL2Lista] = useState<number[]>([])

  const [codigoPrevisto, setCodigoPrevisto] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erros, setErros] = useState<string[]>([])
  const [quadroResultado, setQuadroResultado] = useState<{
    codigo: string
    resultadoTecnico: string
    resultadoResumo: string
    quadro: LinhaQuadroMto[]
  } | null>(null)

  const precisaDim2 = produto === 'BARRA_CHATA' || produto === 'CANTONEIRA'
  const exigeCanto = produto === 'BARRA_CHATA'

  useEffect(() => {
    async function carregar() {
      const params = await consultasMtoService.listarParametros()
      const acos = params
        .filter((p) => p.tabela === 'ACOS' && p.ativo)
        .map((p) => ({ chave: p.chave, descricao: p.descricao || p.chave }))
      setAcosLista(acos)
      const l2 = params
        .filter((p) => p.tabela === 'COMPRIMENTOS_L2' && p.ativo)
        .map((p) => Number((p.dados as any)?.mm || (p.dados as any)?.comprimento_mm || 0))
        .filter((n) => n > 0)
      setL2Lista(l2)
      consultasMtoService
        .proximoCodigo()
        .then(setCodigoPrevisto)
        .catch(() => {})
    }
    carregar()
  }, [])

  // Busca de cliente no cadastro do CRM
  useEffect(() => {
    const termo = clienteBusca.trim()
    if (termo.length < 3) {
      setClientesEncontrados([])
      return
    }
    const t = termo.toLowerCase()
    const timer = setTimeout(() => {
      pb.collection('crm_companies')
        .getList(1, 10, {
          filter: `name ~ "${termo}" || tax_id ~ "${termo}"`,
          sort: 'name',
        })
        .then((res) => setClientesEncontrados(res.items))
        .catch(() => setClientesEncontrados([]))
    }, 350)
    return () => clearTimeout(timer)
  }, [clienteBusca])

  function escolherCliente(c: any) {
    setClienteId(c.id)
    setClienteNome(c.get?.('name') || c.name || '')
    setClienteCodigoSap(c.get?.('sap_code') || c.get?.('codigo_sap') || c.sap_code || '')
    setClienteCnpj(c.get?.('tax_id') || c.get?.('cnpj') || c.tax_id || '')
    setClientesEncontrados([])
  }

  // Conversão automática pol → mm
  const dim1Mm = useMemo(() => {
    const n = Number(dim1Input.replace(',', '.'))
    if (!n) return 0
    return unidade === 'pol' ? n * MM_POR_POL : n
  }, [dim1Input, unidade])
  const dim2Mm = useMemo(() => {
    const n = Number(dim2Input.replace(',', '.'))
    if (!n) return 0
    return unidade === 'pol' ? n * MM_POR_POL : n
  }, [dim2Input, unidade])

  const produtoTemL1 = (p: string) =>
    ['REDONDO', 'QUADRADO', 'BARRA_CHATA', 'CANTONEIRA'].includes(p)

  function validar(): string[] {
    const e: string[] = []
    if (!clienteNome.trim()) e.push('Informe o cliente (busca no cadastro do CRM).')
    if (!produto) e.push('Informe o produto.')
    if (!dim1Mm || dim1Mm <= 0) e.push('Informe a Dimensão 1.')
    if (precisaDim2 && (!dim2Mm || dim2Mm <= 0))
      e.push('Dimensão 2 é obrigatória para Barra Chata / Cantoneira.')
    if (!precisaDim2 && dim2Mm > 0) e.push('Dimensão 2 só se aplica a Barra Chata / Cantoneira.')
    if (exigeCanto && !canto) e.push('Canto é obrigatório para Barra Chata.')
    if (canto === 'ARREDONDADO' && produto !== 'BARRA_CHATA' && produto !== 'CANTONEIRA')
      e.push('Canto arredondado só se aplica a Barra Chata / Cantoneira (condicionado à EA).')
    if (!comprimentoSolicitadoMm || Number(comprimentoSolicitadoMm) <= 0)
      e.push('Informe o comprimento solicitado.')
    if (!aco.trim()) e.push('Informe o aço/grau.')
    if (!aplicacao || aplicacao === 'NAO_INFORMADA') e.push('Informe a aplicação.')
    return e
  }

  async function salvar() {
    const e = validar()
    setErros(e)
    if (e.length) {
      toast({ title: 'Verifique o formulário', description: e[0], variant: 'destructive' })
      return
    }
    setSalvando(true)
    try {
      const entrada: ConsultaMtoEntrada = {
        clienteId,
        clienteNome,
        clienteCodigoSap,
        clienteCnpj,
        representante,
        responsavelId: user?.id || '',
        responsavelNome: (user as any)?.name || (user as any)?.email || '',
        oportunidadeId,
        numPecas: Number(numPecas) || 0,
        demandaMensalT: Number(demandaMensalT.replace(',', '.')) || 0,
        anexos,
        observacoes,
        produto: produto as ProdutoMto,
        canto: (canto || '') as CantoMto,
        conformeCnf,
        dimensao1Mm: Number(dim1Mm.toFixed(2)),
        dimensao2Mm: Number(dim2Mm.toFixed(2)),
        comprimentoSolicitadoMm: Number(comprimentoSolicitadoMm),
        toleranciaComprimentoPos: Number(tolPos) || 0,
        toleranciaComprimentoNeg: Number(tolNeg) || 0,
        aco,
        aplicacao: aplicacao as AplicacaoMto,
        requisitosAlemCnf,
        eaVigente,
        pecaUsoFinal,
        mpDisponivel,
      }
      const r = await consultasMtoService.criar(entrada)
      if (!r.ok) {
        setErros(r.erros || ['Erro ao criar consulta.'])
        toast({
          title: 'Erro ao criar consulta',
          description: r.erros?.[0],
          variant: 'destructive',
        })
        return
      }
      setQuadroResultado({
        codigo: r.codigo || '',
        resultadoTecnico: r.resultadoTecnico || '',
        resultadoResumo: r.resultadoResumo || '',
        quadro: (r.quadro as LinhaQuadroMto[]) || [],
      })
      toast({
        title: `Consulta ${r.codigo} criada`,
        description: `Resultado técnico: ${r.resultadoTecnico}`,
      })
    } catch (err: any) {
      toast({ title: 'Erro inesperado', description: err?.message, variant: 'destructive' })
    } finally {
      setSalvando(false)
    }
  }

  // Bloqueios quando Conforme CNF = Sim
  const bloqueiaComprimento = conformeCnf

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Nova Consulta MTO</h1>
          <p className="text-sm text-muted-foreground">
            Filtro de Consultas — Condição Normal de Fornecimento (CNF PGQ 8.2.001). Código
            previsto: <span className="font-mono">{codigoPrevisto || '—'}</span>
          </p>
        </div>
        <Badge variant="outline">Fatia 1 — análise técnica automática</Badge>
      </div>

      {erros.length > 0 && (
        <Alert variant="destructive">
          <TriangleAlert className="h-4 w-4" />
          <AlertTitle>Corrija antes de salvar</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {erros.map((m, i) => (
                <li key={i}>{m}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Identificação comercial */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Identificação comercial</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="mto-cliente">Cliente *</Label>
                  <Input
                    id="mto-cliente"
                    value={clienteId ? clienteNome : clienteBusca}
                    onChange={(ev) => {
                      setClienteId('')
                      setClienteNome('')
                      setClienteCodigoSap('')
                      setClienteCnpj('')
                      setClienteBusca(ev.target.value)
                    }}
                    placeholder="Buscar cliente no cadastro do CRM…"
                    autoComplete="off"
                  />
                  {clientesEncontrados.length > 0 && (
                    <div className="max-h-48 overflow-auto rounded-md border bg-background p-1">
                      {clientesEncontrados.map((c) => {
                        const nome = c.get?.('name') || c.name || c.id
                        return (
                          <button
                            key={c.id}
                            type="button"
                            className="w-full rounded px-2 py-1 text-left text-sm hover:bg-muted"
                            onClick={() => escolherCliente(c)}
                          >
                            {nome}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
                <div className="space-y-1">
                  <Label htmlFor="mto-sap">Código SAP do cliente</Label>
                  <Input
                    id="mto-sap"
                    value={clienteCodigoSap}
                    onChange={(ev) => setClienteCodigoSap(ev.target.value)}
                    autoComplete="off"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="mto-cnpj">CNPJ</Label>
                  <Input
                    id="mto-cnpj"
                    value={clienteCnpj}
                    onChange={(ev) => setClienteCnpj(ev.target.value)}
                    autoComplete="off"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="mto-rep">Representante</Label>
                  <Input
                    id="mto-rep"
                    value={representante}
                    onChange={(ev) => setRepresentante(ev.target.value)}
                    autoComplete="off"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="mto-pecas">Nº de peças</Label>
                  <Input
                    id="mto-pecas"
                    type="number"
                    inputMode="numeric"
                    value={numPecas}
                    onChange={(ev) => setNumPecas(ev.target.value)}
                    min={0}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="mto-demanda">Demanda mensal (t/mês)</Label>
                  <Input
                    id="mto-demanda"
                    type="number"
                    inputMode="decimal"
                    value={demandaMensalT}
                    onChange={(ev) => setDemandaMensalT(ev.target.value)}
                    step="0.001"
                    min={0}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="mto-opp">Oportunidade vinculada (ID)</Label>
                  <Input
                    id="mto-opp"
                    value={oportunidadeId}
                    onChange={(ev) => setOportunidadeId(ev.target.value)}
                    placeholder="Quando existir"
                    autoComplete="off"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="mto-anexos">Anexos (referência/links)</Label>
                  <Input
                    id="mto-anexos"
                    value={anexos}
                    onChange={(ev) => setAnexos(ev.target.value)}
                    autoComplete="off"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="mto-obs">Observações</Label>
                <Textarea
                  id="mto-obs"
                  value={observacoes}
                  onChange={(ev) => setObservacoes(ev.target.value)}
                  rows={2}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Responsável: <strong>{(user as any)?.name || (user as any)?.email || '—'}</strong>{' '}
                (usuário autenticado).
              </p>
            </CardContent>
          </Card>

          {/* Características técnicas */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Características técnicas</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label>Produto *</Label>
                  <Select value={produto} onValueChange={(v) => setProduto(v as ProdutoMto)}>
                    <SelectTrigger aria-label="Produto">
                      <SelectValue placeholder="Selecione…" />
                    </SelectTrigger>
                    <SelectContent>
                      {PRODUTOS.map((p) => (
                        <SelectItem key={p} value={p}>
                          {LABEL_PRODUTO[p]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="mto-canto">Canto{exigeCanto ? ' *' : ''}</Label>
                  <Select
                    value={canto}
                    onValueChange={(v) => setCanto(v as CantoMto)}
                    disabled={!precisaDim2}
                  >
                    <SelectTrigger aria-label="Canto">
                      <SelectValue placeholder={precisaDim2 ? 'Selecione…' : 'N/A'} />
                    </SelectTrigger>
                    <SelectContent>
                      {CANTOS.map((c) => (
                        <SelectItem key={c} value={c}>
                          {LABEL_CANTO[c]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-end gap-2 pb-1">
                  <Switch
                    id="mto-cnf"
                    checked={conformeCnf}
                    onCheckedChange={(v) => {
                      setConformeCnf(v)
                      if (v) {
                        setComprimentoSolicitadoMm(String(CNF_PADRAO.comprimentoPadraoMm))
                        setTolPos('50')
                        setTolNeg('0')
                      }
                    }}
                    aria-label="Conforme CNF"
                  />
                  <Label htmlFor="mto-cnf">Conforme CNF?</Label>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <div className="space-y-1">
                  <Label htmlFor="mto-dim1">Dimensão 1 *</Label>
                  <Input
                    id="mto-dim1"
                    value={dim1Input}
                    onChange={(ev) => setDim1Input(ev.target.value)}
                    inputMode="decimal"
                    autoComplete="off"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="mto-dim2">Dimensão 2{precisaDim2 ? ' *' : ''}</Label>
                  <Input
                    id="mto-dim2"
                    value={dim2Input}
                    onChange={(ev) => setDim2Input(ev.target.value)}
                    inputMode="decimal"
                    autoComplete="off"
                    disabled={!precisaDim2}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Unidade</Label>
                  <Select value={unidade} onValueChange={(v) => setUnidade(v as 'mm' | 'pol')}>
                    <SelectTrigger aria-label="Unidade">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="mm">mm</SelectItem>
                      <SelectItem value="pol">pol</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Conversão</Label>
                  <Input
                    value={`${dim1Mm ? dim1Mm.toFixed(2) : '0'}${precisaDim2 && dim2Mm ? ` × ${dim2Mm.toFixed(2)}` : ''} mm`}
                    readOnly
                    aria-readonly="true"
                    className="bg-muted"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <div className="space-y-1">
                  <Label htmlFor="mto-compr">Comprimento (mm) *</Label>
                  <Input
                    id="mto-compr"
                    value={comprimentoSolicitadoMm}
                    onChange={(ev) => setComprimentoSolicitadoMm(ev.target.value)}
                    inputMode="numeric"
                    autoComplete="off"
                    disabled={bloqueiaComprimento}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="mto-tolpos">Tolerância + (mm)</Label>
                  <Input
                    id="mto-tolpos"
                    value={tolPos}
                    onChange={(ev) => setTolPos(ev.target.value)}
                    inputMode="numeric"
                    autoComplete="off"
                    disabled={bloqueiaComprimento}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="mto-tolneg">Tolerância − (mm)</Label>
                  <Input
                    id="mto-tolneg"
                    value={tolNeg}
                    onChange={(ev) => setTolNeg(ev.target.value)}
                    inputMode="numeric"
                    autoComplete="off"
                    disabled={bloqueiaComprimento}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="mto-aco">Aço / grau *</Label>
                  <Input
                    id="mto-aco"
                    value={aco}
                    onChange={(ev) => setAco(ev.target.value)}
                    list="mto-acos-list"
                    autoComplete="off"
                  />
                  <datalist id="mto-acos-list">
                    {acosLista.map((a) => (
                      <option key={a.chave} value={a.chave}>
                        {a.descricao}
                      </option>
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label>Aplicação *</Label>
                  <Select value={aplicacao} onValueChange={(v) => setAplicacao(v as AplicacaoMto)}>
                    <SelectTrigger aria-label="Aplicação">
                      <SelectValue placeholder="Selecione…" />
                    </SelectTrigger>
                    <SelectContent>
                      {APLICACOES.map((a) => (
                        <SelectItem key={a} value={a}>
                          {LABEL_APLICACAO[a]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Requisitos além da CNF</Label>
                  <Select
                    value={requisitosAlemCnf}
                    onValueChange={(v) => setRequisitosAlemCnf(v as RequisitoAlemCnf)}
                  >
                    <SelectTrigger aria-label="Requisitos além da CNF">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="NAO">Não</SelectItem>
                      <SelectItem value="SIM">Sim</SelectItem>
                      <SelectItem value="NAO_SEI">Não sei</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="mto-mp">MP disponível (PCP)</Label>
                  <Select
                    value={mpDisponivel}
                    onValueChange={(v) => setMpDisponivel(v as typeof mpDisponivel)}
                  >
                    <SelectTrigger aria-label="MP disponível">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="SIM">Sim</SelectItem>
                      <SelectItem value="NAO">Não</SelectItem>
                      <SelectItem value="PENDENTE_PCP">Pendente PCP</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="mto-peca">Peça / uso final</Label>
                  <Input
                    id="mto-peca"
                    value={pecaUsoFinal}
                    onChange={(ev) => setPecaUsoFinal(ev.target.value)}
                    autoComplete="off"
                  />
                </div>
                <div className="flex items-end gap-2 pb-1">
                  <Switch
                    id="mto-ea"
                    checked={eaVigente}
                    onCheckedChange={setEaVigente}
                    aria-label="EA vigente"
                  />
                  <Label htmlFor="mto-ea">EA vigente?</Label>
                </div>
              </div>

              {produtoTemL1(produto) && dim1Mm > 0 && (
                <Alert>
                  <Info className="h-4 w-4" />
                  <AlertDescription>
                    As faixas L1 do manual (ex.: Redondo 9,53–76,20 mm; Barra Chata 18,00–101,60 ×
                    3,18–25,40 mm; espessura 7,94 mm só com largura ≥ 25,40 mm) são validadas pelo
                    motor no salvamento, usando as premissas do banco.
                  </AlertDescription>
                </Alert>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Quadro CNF lateral dinâmico */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Quadro CNF — {CNF_PADRAO.norma}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p className="text-xs text-muted-foreground">
                {conformeCnf
                  ? 'Conforme CNF = Sim: padrões PGQ 8.2.001 aplicados, comprimento/tolerâncias bloqueados e aplicações compatíveis.'
                  : 'Conforme CNF = Não: quadro mantido para comparação; valores CNF usados como padrão onde a planilha prevê.'}
              </p>
              {[
                ['Comprimento padrão', `${CNF_PADRAO.comprimentoPadraoMm} mm`],
                ['Tolerância de comprimento', CNF_PADRAO.toleranciaComprimento],
                ['Tolerância de seção', CNF_PADRAO.toleranciaSecao],
                ['Ovalização / diagonais', CNF_PADRAO.ovalizacaoDiagonais],
                ['Qualidade superficial', CNF_PADRAO.qualidadeSuperficial],
                ['Sanidade interna', CNF_PADRAO.sanidadeInterna],
                ['Norma', CNF_PADRAO.norma],
              ].map(([k, v]) => (
                <div key={k} className="flex items-start justify-between gap-2 border-b pb-1">
                  <span className="text-muted-foreground">{k}</span>
                  <span className="text-right font-medium">{v}</span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Salvar e analisar</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button onClick={salvar} disabled={salvando} className="w-full">
                {salvando ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Save className="mr-2 h-4 w-4" />
                )}
                Salvar e analisar
              </Button>
              <p className="text-xs text-muted-foreground">
                O código CONS-MTO-AA/XXXX é gerado no backend (atômico, sequencial reiniciando a
                cada ano) e o motor de análise roda sobre as premissas do banco.
              </p>
            </CardContent>
          </Card>

          {quadroResultado && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Resultado — {quadroResultado.codigo}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <Badge
                  className={
                    quadroResultado.resultadoTecnico === 'VERDE'
                      ? 'bg-green-600 text-white'
                      : quadroResultado.resultadoTecnico === 'AMARELO'
                        ? 'bg-amber-500 text-white'
                        : quadroResultado.resultadoTecnico === 'VERMELHO'
                          ? 'bg-red-600 text-white'
                          : 'bg-slate-500 text-white'
                  }
                >
                  {quadroResultado.resultadoTecnico}
                </Badge>
                <p className="text-xs text-muted-foreground">{quadroResultado.resultadoResumo}</p>
                <div className="space-y-1 pt-2">
                  {quadroResultado.quadro.map((l, i) => (
                    <div key={i} className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate">{l.criterio}</span>
                      <Badge className={RESULTADO_COR[l.resultado] || 'bg-slate-200'}>
                        {l.resultado}
                      </Badge>
                    </div>
                  ))}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() =>
                    navigate(`/crm360/consultas-mto/gestao?consulta=${quadroResultado.codigo}`)
                  }
                >
                  Ver na Gestão de Consultas
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
