'use client'

import { useEffect, useState } from 'react'
import { supabase } from '@/app/lib/supabase'

export type Ausencia = {
  id: string
  evento_id: string
  funcionario_id: string | null
  nome: string
  matricula: string | null
  setor: string | null
  empresa: string | null
  motivo: string
  observacao: string | null
  criado_em: string
}

type Funcionario = {
  id: string
  nome: string
  matricula: string | null
  setor: string | null
  empresa: string | null
}

type PresencaResumo = {
  nome?: string | null
  matricula?: string | null
  empresa?: string | null
}

export const MOTIVOS_AUSENCIA = [
  'Atestado médico',
  'Férias',
  'Folga',
  'Afastamento',
  'Viagem a trabalho',
  'Outro',
]

function normalizar(texto?: string | null) {
  return (texto || '').trim().replace(/\s+/g, ' ').toUpperCase()
}

/*
 * Bloco "Ausências justificadas" da tela do evento.
 * Quem pode registrar/remover é decidido pelo banco (admin, quem criou o
 * evento ou responsável do mesmo setor); aqui só mostramos o erro.
 */
export default function AusenciasJustificadas({
  eventoId,
  presencas,
  onChange,
}: {
  eventoId: string
  presencas: PresencaResumo[]
  onChange?: (lista: Ausencia[]) => void
}) {
  const [ausencias, setAusencias] = useState<Ausencia[]>([])
  const [aberto, setAberto] = useState(false)

  const [busca, setBusca] = useState('')
  const [resultados, setResultados] = useState<Funcionario[]>([])
  const [escolhido, setEscolhido] = useState<Funcionario | null>(null)
  const [empresaManual, setEmpresaManual] = useState('')

  const [motivo, setMotivo] = useState('')
  const [observacao, setObservacao] = useState('')
  const [salvando, setSalvando] = useState(false)

  // Aumentar este número faz a lista ser buscada de novo
  const [versao, setVersao] = useState(0)
  const recarregar = () => setVersao((v) => v + 1)

  useEffect(() => {
    let cancelado = false

    async function carregar() {
      const { data, error } = await supabase
        .from('ausencias_justificadas')
        .select('*')
        .eq('evento_id', eventoId)
        .order('nome')

      if (cancelado) return

      if (error) {
        console.error('Erro ao buscar ausências justificadas:', error)
        return
      }

      setAusencias(data || [])
      onChange?.(data || [])
    }

    carregar()

    return () => {
      cancelado = true
    }
  }, [eventoId, versao, onChange])

  /* Busca de funcionário pelo nome (a partir de 3 letras) */
  useEffect(() => {
    const termo = busca.trim()

    if (escolhido || termo.length < 3) return

    let cancelado = false

    const espera = setTimeout(async () => {
      // % e _ são curingas do banco; a vírgula não entra no filtro
      const seguro = termo.replace(/[%_\\,]/g, ' ')

      const { data } = await supabase
        .from('funcionarios')
        .select('id, nome, matricula, setor, empresa')
        .ilike('nome', `%${seguro}%`)
        .order('nome')
        .limit(8)

      if (!cancelado) setResultados(data || [])
    }, 300)

    return () => {
      cancelado = true
      clearTimeout(espera)
    }
  }, [busca, escolhido])

  function limparFormulario() {
    setBusca('')
    setResultados([])
    setEscolhido(null)
    setEmpresaManual('')
    setMotivo('')
    setObservacao('')
  }

  async function salvar() {
    if (salvando) return

    const nome = (escolhido?.nome || busca).trim()
    const matricula = (escolhido?.matricula || '').trim() || null
    const empresa = (escolhido?.empresa || empresaManual).trim() || null

    if (!nome) {
      alert('Informe o nome da pessoa.')
      return
    }

    if (!motivo) {
      alert('Escolha o motivo da ausência.')
      return
    }

    if (motivo === 'Outro' && !observacao.trim()) {
      alert('Descreva o motivo no campo de observação.')
      return
    }

    // Quem já tem presença registrada não pode ter ausência justificada
    const jaPresente = presencas.some((p) => {
      if (matricula && p.matricula) {
        return String(p.matricula).trim() === matricula
      }
      return (
        normalizar(p.nome) === normalizar(nome) &&
        normalizar(p.empresa) === normalizar(empresa)
      )
    })

    if (jaPresente) {
      alert(`${nome} já tem presença registrada neste evento.`)
      return
    }

    setSalvando(true)

    const {
      data: { user },
    } = await supabase.auth.getUser()

    const { error } = await supabase.from('ausencias_justificadas').insert([
      {
        evento_id: eventoId,
        funcionario_id: escolhido?.id || null,
        nome,
        matricula,
        setor: escolhido?.setor || null,
        empresa,
        motivo,
        observacao: observacao.trim() || null,
        registrado_por: user?.id,
      },
    ])

    setSalvando(false)

    if (error) {
      console.error('Erro ao registrar ausência justificada:', error)

      if (error.code === '23505') {
        alert(`${nome} já tem uma ausência justificada neste evento.`)
      } else if (error.code === '42501') {
        alert(
          'Você não tem permissão para justificar ausências neste evento. Só o admin, quem criou o evento ou um responsável do mesmo setor.'
        )
      } else {
        alert('Não foi possível registrar a ausência. Tente novamente.')
      }
      return
    }

    limparFormulario()
    setAberto(false)
    recarregar()
  }

  async function remover(ausencia: Ausencia) {
    if (!confirm(`Remover a ausência justificada de ${ausencia.nome}?`)) return

    const { data, error } = await supabase
      .from('ausencias_justificadas')
      .delete()
      .eq('id', ausencia.id)
      .select('id')

    if (error || !data || data.length === 0) {
      if (error) console.error('Erro ao remover ausência justificada:', error)
      alert('Você não tem permissão para remover esta ausência.')
      return
    }

    recarregar()
  }

  // Só mostra sugestões enquanto há uma busca em andamento
  const sugestoes =
    escolhido || busca.trim().length < 3 ? [] : resultados

  const campo =
    'w-full bg-slate-900 border border-slate-700 rounded-xl p-3 text-white text-sm'

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-2xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <h2 className="text-xl font-bold text-white">
          📝 Ausências justificadas ({ausencias.length})
        </h2>

        <button
          onClick={() => {
            if (aberto) limparFormulario()
            setAberto(!aberto)
          }}
          className={`px-4 py-3 rounded-2xl font-bold text-sm text-white w-full sm:w-auto ${
            aberto ? 'bg-slate-700' : 'bg-blue-600'
          }`}
        >
          {aberto ? 'Cancelar' : '+ Justificar ausência'}
        </button>
      </div>

      {aberto && (
        <div className="bg-slate-800 border border-slate-700 rounded-2xl p-4 space-y-3 mb-4">
          <div>
            <label className="text-xs text-slate-400">Pessoa</label>

            {escolhido ? (
              <div className="mt-1 flex items-center justify-between gap-3 bg-slate-900 border border-slate-700 rounded-xl p-3">
                <div className="min-w-0">
                  <p className="text-white text-sm font-semibold truncate">
                    {escolhido.nome}
                  </p>
                  <p className="text-xs text-slate-400 truncate">
                    Matrícula: {escolhido.matricula || 'N/A'} •{' '}
                    {escolhido.setor || 'Sem setor'} • {escolhido.empresa || ''}
                  </p>
                </div>
                <button
                  onClick={() => {
                    setEscolhido(null)
                    setBusca('')
                  }}
                  className="text-xs text-blue-400 font-semibold shrink-0"
                >
                  Trocar
                </button>
              </div>
            ) : (
              <>
                <input
                  type="text"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Digite o nome para buscar no cadastro"
                  className={`mt-1 ${campo}`}
                />

                {sugestoes.length > 0 && (
                  <div className="mt-2 border border-slate-700 rounded-xl overflow-hidden">
                    {sugestoes.map((f) => (
                      <button
                        key={f.id}
                        onClick={() => {
                          setEscolhido(f)
                          setResultados([])
                        }}
                        className="w-full text-left px-3 py-2 bg-slate-900 hover:bg-slate-700 border-b border-slate-800 last:border-b-0"
                      >
                        <p className="text-white text-sm">{f.nome}</p>
                        <p className="text-xs text-slate-400">
                          Matrícula: {f.matricula || 'N/A'} • {f.setor || 'Sem setor'} •{' '}
                          {f.empresa || ''}
                        </p>
                      </button>
                    ))}
                  </div>
                )}

                {busca.trim().length >= 3 && sugestoes.length === 0 && (
                  <div className="mt-2 space-y-2">
                    <p className="text-xs text-slate-400">
                      Não encontrou no cadastro? O nome digitado será usado (por
                      exemplo, para terceirizados). Informe a empresa:
                    </p>
                    <input
                      type="text"
                      value={empresaManual}
                      onChange={(e) => setEmpresaManual(e.target.value)}
                      placeholder="Empresa"
                      className={campo}
                    />
                  </div>
                )}
              </>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs text-slate-400">
              Motivo
              <select
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                className={`mt-1 ${campo}`}
              >
                <option value="">Selecione</option>
                {MOTIVOS_AUSENCIA.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs text-slate-400">
              Observação {motivo === 'Outro' ? '(obrigatória)' : '(opcional)'}
              <input
                type="text"
                value={observacao}
                onChange={(e) => setObservacao(e.target.value)}
                maxLength={300}
                placeholder="Detalhes da justificativa"
                className={`mt-1 ${campo}`}
              />
            </label>
          </div>

          <button
            onClick={salvar}
            disabled={salvando}
            className="bg-green-600 disabled:opacity-60 px-4 py-3 rounded-2xl font-bold text-sm text-white w-full sm:w-auto"
          >
            {salvando ? 'Salvando...' : 'Salvar justificativa'}
          </button>
        </div>
      )}

      {ausencias.length === 0 ? (
        <p className="text-sm text-slate-500">
          Nenhuma ausência justificada neste evento.
        </p>
      ) : (
        <div className="space-y-2">
          {ausencias.map((a) => (
            <div
              key={a.id}
              className="bg-slate-800 border border-slate-700 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-white font-semibold break-words">{a.nome}</p>
                <p className="text-xs text-slate-400 break-words">
                  Matrícula: {a.matricula || 'N/A'} • {a.setor || 'Sem setor'} •{' '}
                  {a.empresa || ''}
                </p>
                <p className="text-sm text-amber-400 mt-1 break-words">
                  {a.motivo}
                  {a.observacao ? ` — ${a.observacao}` : ''}
                </p>
              </div>

              <button
                onClick={() => remover(a)}
                className="text-xs text-red-400 font-semibold shrink-0 self-start sm:self-center"
              >
                Remover
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
