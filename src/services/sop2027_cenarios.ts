// Motor de cenários 2027 — Fase 1 (extensões futuras: desdobramento, mix, PCP).
// Os cenários derivam da meta realista do cliente (volume-base + componentes),
// sem aplicar percentual uniforme sobre o total da carteira e sem duplicar
// componentes: conservadora/otimista são fatorados apenas no nível de cenário.
import type { SopGridRow, SopCenariosResult } from '@/types/sop2027'

export const FATORES_CENARIO = {
  conservadora: 0.85,
  realista: 1,
  otimista: 1.15,
} as const

/**
 * Deriva os três cenários a partir da meta realista do cliente.
 * Sem meta realista positiva (cliente sem base calculável), devolve null —
 * a UI mostra "—" em vez de número inventado.
 */
export function calcularCenarios(row: {
  metaRealista?: number | null
  potencialCapturavelTons?: number | null
  total2026?: number | null
}): SopCenariosResult {
  const base = row.metaRealista ?? null
  if (base === null || base <= 0) {
    return { conservadora: null, realista: null, otimista: null }
  }
  return {
    conservadora: round1(base * FATORES_CENARIO.conservadora),
    realista: round1(base),
    otimista: round1(base * FATORES_CENARIO.otimista),
  }
}

/**
 * Memória de cálculo consolidada para o dialog do grid: passos da meta realista
 * (populados pelo serviço a partir do volume-base e componentes) + cenários.
 */
export function montarMemoria(row: SopGridRow): {
  passos: SopGridRow['memoria']
  cenarios: SopCenariosResult
} {
  return { passos: row.memoria, cenarios: calcularCenarios(row) }
}

function round1(v: number): number {
  return Math.round(v * 10) / 10
}
