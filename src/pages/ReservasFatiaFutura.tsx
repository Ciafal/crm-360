// src/pages/ReservasFatiaFutura.tsx
// Placeholder "Fatia futura" para as sub-telas da Gestão de Reservas ainda não
// implementadas nesta fatia 1 (Separação, Atendimento, Administração, Histórico,
// Indicadores, Parametrizações). Estado claro — não é uma tela fake com dados.

import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Construction } from 'lucide-react'

export default function ReservasFatiaFutura({ titulo }: { titulo?: string }) {
  return (
    <Card className="mx-auto max-w-xl">
      <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
        <Construction className="h-10 w-10 text-muted-foreground" aria-hidden />
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-semibold">{titulo || 'Tela ainda não implementada'}</h1>
          <Badge variant="outline">Fatia futura</Badge>
        </div>
        <p className="max-w-md text-sm text-muted-foreground">
          Este módulo da Gestão de Reservas será entregue em uma fatia futura do escopo. Nesta fatia
          1 estão disponíveis: Dashboard, Nova reserva e Minhas reservas.
        </p>
      </CardContent>
    </Card>
  )
}
