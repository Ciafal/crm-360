import {
  Clapperboard,
  ClipboardList,
  FilePlus2,
  FolderOpen,
  LayoutDashboard,
  ListChecks,
  Settings2,
  FileText,
} from 'lucide-react'

export interface ConsultasMtoMenuItem {
  id: string
  label: string
  href: string
  icon: typeof Clapperboard
  descricao: string
}

export const CONSULTAS_MTO_MENU: ConsultasMtoMenuItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard de Consultas',
    href: '/crm360/consultas-mto/dashboard',
    icon: LayoutDashboard,
    descricao: 'Contagens reais por status e resultado técnico',
  },
  {
    id: 'nova',
    label: 'Nova Consulta',
    href: '/crm360/consultas-mto/nova',
    icon: FilePlus2,
    descricao: 'Filtro de consultas — condição normal de fornecimento',
  },
  {
    id: 'gestao',
    label: 'Gestão de Consultas',
    href: '/crm360/consultas-mto/gestao',
    icon: ClipboardList,
    descricao: 'Listagem com filtros (cliente, produto, aço, resultado)',
  },
  {
    id: 'pendencias',
    label: 'Minhas Pendências',
    href: '/crm360/consultas-mto/pendencias',
    icon: ListChecks,
    descricao: 'Consultas onde você é o responsável',
  },
  {
    id: 'desenvolvimento',
    label: 'Consultas em Desenvolvimento',
    href: '/crm360/consultas-mto/desenvolvimento',
    icon: FolderOpen,
    descricao: 'Consultas aprovadas em desenvolvimento',
  },
  {
    id: 'historico',
    label: 'Histórico de Consultas',
    href: '/crm360/consultas-mto/historico',
    icon: FolderOpen,
    descricao: 'Todas as consultas, com trilha de eventos',
  },
  {
    id: 'ea',
    label: 'Especificações Acordadas (EA)',
    href: '/crm360/consultas-mto/ea',
    icon: FileText,
    descricao: 'Consultas com EA vigente',
  },
  {
    id: 'parametros',
    label: 'Parâmetros e Premissas Técnicas',
    href: '/crm360/consultas-mto/parametros',
    icon: Settings2,
    descricao: 'Importação XLSX/CSV e manutenção das tabelas',
  },
]
