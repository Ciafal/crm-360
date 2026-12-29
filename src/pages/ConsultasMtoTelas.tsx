// Telas do submódulo Consultas MTO — fatia 1 (wrappers sobre as listagens compartilhadas).
import {
  ConsultasDashboard,
  ConsultasGestao,
} from '@/components/consultas-mto/ConsultasMtoListagens'

export function ConsultasMtoDashboard() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Dashboard de Consultas MTO</h1>
        <p className="text-sm text-muted-foreground">
          Contagens reais por status e resultado técnico das consultas Make to Order.
        </p>
      </div>
      <ConsultasDashboard />
    </div>
  )
}

export function ConsultasMtoGestao() {
  return (
    <ConsultasGestao
      titulo="Gestão de Consultas MTO"
      descricao="Listagem completa com filtros de cliente, produto, aço, resultado técnico e status."
    />
  )
}

export function ConsultasMtoPendencias() {
  return (
    <ConsultasGestao
      fixarResponsavelId
      titulo="Minhas Pendências"
      descricao="Consultas Make to Order em que você é o responsável."
    />
  )
}

export function ConsultasMtoDesenvolvimento() {
  return (
    <ConsultasGestao
      fixarStatus="EM_DESENVOLVIMENTO"
      mostrarFiltros={false}
      titulo="Consultas em Desenvolvimento"
      descricao="Consultas aprovadas que estão em desenvolvimento."
    />
  )
}

export function ConsultasMtoHistorico() {
  return (
    <ConsultasGestao
      mostrarFiltros={false}
      comEventos
      titulo="Histórico de Consultas MTO"
      descricao="Todas as consultas, com a trilha completa de eventos."
    />
  )
}

export function ConsultasMtoEa() {
  return (
    <ConsultasGestao
      fixarEaVigente
      mostrarFiltros={false}
      titulo="Especificações Acordadas (EA)"
      descricao="Consultas com Especificação Acordada vigente."
    />
  )
}
