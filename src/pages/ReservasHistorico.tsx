// Histórico de reservas — fatia 1: trilha de auditoria simples (últimas reservas
// alteradas + eventos registrados no cabeçalho). Integração SAP pendente.

import { useEffect, useMemo, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { History } from 'lucide-react'
import { reservasService, STATUS_LABEL, STATUS_CORES } from '@/services/reservas_service'
import type { ReservaCabecalho } from '@/types/reservas'

export default function ReservasHistorico() {
  const [reservas, setReservas] = useState<ReservaCabecalho[] | null>(null)

  useEffect(() => {
    let vivo = true
    reservasService
      .getReservas()
      .then((rs) => {
        if (vivo) setReservas(rs)
      })
      .catch(() => {
        if (vivo) setReservas([])
      })
    return () => {
      vivo = false
    }
  }, [])

  const eventos = useMemo(() => {
    if (!reservas) return []
    const lista: { reserva: ReservaCabecalho; momento: string; descricao: string }[] = []
    for (const r of reservas) {
      for (const ev of r.auditoria || []) {
        lista.push({
          reserva: r,
          momento: ev.data,
          descricao: `${ev.acao}${ev.usuario ? ' — ' + ev.usuario : ''}`,
        })
      }
      lista.push({
        reserva: r,
        momento: r.criadoEm,
        descricao: `Reserva ${r.numeroHub} criada por ${r.criadoPorNome || r.requisitanteNome}`,
      })
    }
    return lista.sort((a, b) => b.momento.localeCompare(a.momento)).slice(0, 80)
  }, [reservas])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Histórico de Reservas</h1>
        <p className="text-sm text-muted-foreground">
          Trilha de auditoria das reservas do HUB (criação e alterações registradas). Integração SAP
          pendente.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <History className="w-4 h-4" /> Eventos recentes
          </CardTitle>
        </CardHeader>
        <CardContent>
          {reservas === null ? (
            <div className="space-y-2">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          ) : eventos.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Nenhum evento registrado ainda.
            </p>
          ) : (
            <ul className="space-y-2">
              {eventos.map((ev, idx) => (
                <li
                  key={idx}
                  className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs"
                >
                  <span className="font-mono text-[11px] text-slate-500">
                    {new Date(ev.momento).toLocaleString('pt-BR')}
                  </span>
                  <span className="font-mono font-semibold text-[#003A70]">
                    {ev.reserva.numeroHub}
                  </span>
                  <span className="text-slate-700">{ev.descricao}</span>
                  <Badge className={`ml-auto text-[10px] ${STATUS_CORES[ev.reserva.status] || ''}`}>
                    {STATUS_LABEL[ev.reserva.status] || ev.reserva.status}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
