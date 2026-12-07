export function formatarDataHora(
  data: string
) {
  return new Intl.DateTimeFormat(
    'pt-BR',
    {
      timeZone:
        'America/Sao_Paulo',

      dateStyle: 'short',

      timeStyle: 'medium',
    }
  ).format(new Date(data))
}

export function formatarHora(
  data: string
) {
  return new Intl.DateTimeFormat(
    'pt-BR',
    {
      timeZone:
        'America/Sao_Paulo',

      hour: '2-digit',

      minute: '2-digit',

      second: '2-digit',
    }
  ).format(new Date(data))
}
/*
 * Data (AAAA-MM-DD) no horário de Brasília, independente do fuso do
 * aparelho. Usada para saber o que é "hoje".
 */
export function dataEmSaoPaulo(
  data: string | Date = new Date()
) {
  return new Intl.DateTimeFormat(
    'en-CA',
    {
      timeZone:
        'America/Sao_Paulo',
    }
  ).format(new Date(data))
}

/* Dia da semana (0 = domingo ... 6 = sábado) no horário de Brasília */
export function diaDaSemanaEmSaoPaulo(
  data: string | Date
) {
  const [ano, mes, dia] = dataEmSaoPaulo(data)
    .split('-')
    .map(Number)

  return new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay()
}
