/*
 * Responsáveis (instrutores) de um evento: o principal (campo "instrutor")
 * e, opcionalmente, um segundo (campo "instrutor_2").
 */

export type Assinatura = {
  id: string
  evento_id: string
  ordem: number
  nome: string
  imagem: string
  assinado_por: string
  assinado_em: string
  // Nome (ou e-mail) de quem estava logado ao assinar, gravado pelo banco
  assinado_por_nome?: string | null
}

type EventoComResponsaveis = {
  instrutor?: string | null
  instrutor_2?: string | null
}

/* Texto com os nomes, para exibir e exportar: "Ana" ou "Ana e Bruno" */
export function nomesResponsaveis(evento?: EventoComResponsaveis | null) {
  const nomes = [evento?.instrutor, evento?.instrutor_2]
    .map((n) => (n || '').trim())
    .filter(Boolean)

  return nomes.join(' e ')
}

export type VagaAssinatura = {
  ordem: 1 | 2
  nome: string
  assinatura: Assinatura | null
}

/*
 * Lista de campos de assinatura do evento:
 *   - sempre o responsável principal
 *   - o segundo, se o evento tiver instrutor_2 ou se já houver
 *     assinatura na posição 2
 * Depois de assinado, vale o nome gravado na assinatura.
 */
export function vagasDeAssinatura(
  evento: EventoComResponsaveis,
  assinaturas: Assinatura[]
): VagaAssinatura[] {
  const daPosicao = (ordem: number) =>
    assinaturas.find((a) => a.ordem === ordem) || null

  const vagas: VagaAssinatura[] = [
    {
      ordem: 1,
      nome: daPosicao(1)?.nome || (evento.instrutor || '').trim(),
      assinatura: daPosicao(1),
    },
  ]

  const segundoNome = (evento.instrutor_2 || '').trim()
  const segunda = daPosicao(2)

  if (segundoNome || segunda) {
    vagas.push({
      ordem: 2,
      nome: segunda?.nome || segundoNome,
      assinatura: segunda,
    })
  }

  return vagas
}
