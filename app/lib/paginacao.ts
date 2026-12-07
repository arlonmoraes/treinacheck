/*
 * O Supabase devolve no máximo 1.000 linhas por consulta.
 * Esta função busca página por página até trazer tudo.
 *
 * Uso:
 *   const { data, error } = await buscarTodos((de, ate) =>
 *     supabase.from('presencas').select('*').order('id').range(de, ate)
 *   )
 *
 * Importante: a consulta precisa ter uma ordenação estável (ex.: por id),
 * senão uma linha pode se repetir ou faltar entre as páginas.
 */

const TAMANHO_PAGINA = 1000

type Resposta<T> = {
  data: T[] | null
  error: unknown
}

export async function buscarTodos<T = any>(
  montarConsulta: (de: number, ate: number) => PromiseLike<Resposta<T>>
): Promise<Resposta<T>> {
  const todos: T[] = []

  for (let de = 0; ; de += TAMANHO_PAGINA) {
    const { data, error } = await montarConsulta(
      de,
      de + TAMANHO_PAGINA - 1
    )

    if (error) return { data: null, error }

    todos.push(...(data ?? []))

    if (!data || data.length < TAMANHO_PAGINA) break
  }

  return { data: todos, error: null }
}

/* Divide uma lista em blocos (evita URLs gigantes em filtros .in) */
export function emBlocos<T>(lista: T[], tamanho: number): T[][] {
  const blocos: T[][] = []

  for (let i = 0; i < lista.length; i += tamanho) {
    blocos.push(lista.slice(i, i + tamanho))
  }

  return blocos
}
