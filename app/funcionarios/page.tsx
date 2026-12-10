'use client'

/*
 * FUNCIONÁRIOS
 *
 * Lista do cadastro usado no check-in (a pessoa só consegue se registrar
 * se estiver aqui). Admin e responsável consultam e abrem o histórico;
 * cadastram e editam o admin e os responsáveis do RH (o banco também
 * confere isso, em pode_editar_funcionarios).
 *
 * "Treinado" = pode criar eventos. Marcar ou desmarcar muda o papel de
 * quem já entra no app (comum <-> responsável); quem ainda não entrou
 * recebe o papel certo no primeiro login pela Microsoft.
 */

import LayoutAdmin from '@/app/components/LayoutAdmin'
import Protegido from '@/app/components/Protegido'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/app/lib/supabase'
import { buscarTodos } from '@/app/lib/paginacao'

type Funcionario = {
  id: string
  nome: string
  matricula: string | null
  setor: string | null
  empresa: string | null
  treinado: boolean
  perfil_id: string | null
}

type Formulario = {
  id: string | null
  nome: string
  matricula: string
  setor: string
  empresa: string
  treinado: boolean
}

const FORMULARIO_VAZIO: Formulario = {
  id: null,
  nome: '',
  matricula: '',
  setor: '',
  empresa: 'BBA',
  treinado: false,
}

const POR_PAGINA = 50

const campo =
  'w-full bg-slate-800 border border-slate-700 rounded-xl p-3 text-white outline-none focus:border-blue-500'

// Nomes e setores ficam em maiúsculas e sem espaços sobrando, igual ao
// cadastro atual (a busca do check-in compara assim)
function limpar(texto: string) {
  return texto.trim().replace(/\s+/g, ' ').toUpperCase()
}

// Busca sem diferenciar acentos (JOAO acha JOÃO)
function semAcento(texto: string) {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
}

export default function Funcionarios() {
  const [funcionarios, setFuncionarios] = useState<Funcionario[]>([])
  const [loading, setLoading] = useState(true)
  const [podeEditar, setPodeEditar] = useState(false)

  const [busca, setBusca] = useState('')
  const [filtroTreinado, setFiltroTreinado] = useState('')
  const [pagina, setPagina] = useState(1)

  const [form, setForm] = useState<Formulario | null>(null)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    carregar()

    async function carregar() {
    const { data: { user } } = await supabase.auth.getUser()

    if (user) {
      const { data: perfil } = await supabase
        .from('perfis')
        .select('role, setor')
        .eq('id', user.id)
        .single()

      // Mesma regra do banco: admin, ou responsável do RH
      const papel = (perfil?.role || '').toLowerCase().trim()
      const setor = (perfil?.setor || '').toUpperCase().trim()
      setPodeEditar(
        papel === 'admin' ||
          (papel === 'responsavel' && ['RH', 'RECURSOS HUMANOS'].includes(setor))
      )
    }

    const { data, error } = await buscarTodos<Funcionario>((de, ate) =>
      supabase
        .from('funcionarios')
        .select('id, nome, matricula, setor, empresa, treinado, perfil_id')
        .order('nome')
        .order('id')
        .range(de, ate)
    )

    if (error) {
      console.log(error)
      alert('Erro ao buscar funcionários')
    }

    setFuncionarios(data || [])
    setLoading(false)
    }
  }, [])

  // Setores e empresas já usados, para sugerir no formulário
  const setores = useMemo(
    () => [...new Set(funcionarios.map((f) => f.setor).filter(Boolean))].sort() as string[],
    [funcionarios]
  )
  const empresas = useMemo(
    () => [...new Set(['BBA', 'BEC', ...funcionarios.map((f) => (f.empresa || '').trim()).filter(Boolean)])].sort(),
    [funcionarios]
  )

  const filtrados = useMemo(() => {
    const termo = semAcento(busca.trim())

    return funcionarios.filter((f) => {
      if (filtroTreinado === 'sim' && !f.treinado) return false
      if (filtroTreinado === 'nao' && f.treinado) return false
      if (!termo) return true

      return [f.nome, f.matricula, f.setor, f.empresa].some((v) =>
        semAcento(v || '').includes(termo)
      )
    })
  }, [funcionarios, busca, filtroTreinado])

  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA))
  const paginaAtual = Math.min(pagina, totalPaginas)
  const visiveis = filtrados.slice((paginaAtual - 1) * POR_PAGINA, paginaAtual * POR_PAGINA)

  function novo() {
    setForm({ ...FORMULARIO_VAZIO })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function editar(f: Funcionario) {
    setForm({
      id: f.id,
      nome: f.nome,
      matricula: f.matricula || '',
      setor: f.setor || '',
      empresa: (f.empresa || '').trim(),
      treinado: f.treinado,
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault()
    if (!form || salvando) return

    const dados = {
      nome: limpar(form.nome),
      matricula: form.matricula.trim() || null,
      setor: limpar(form.setor) || null,
      empresa: limpar(form.empresa) || null,
      treinado: form.treinado,
    }

    if (dados.nome.split(' ').length < 2) {
      alert('Informe o nome completo (nome e sobrenome).')
      return
    }

    if (!dados.setor) {
      alert('Informe o setor.')
      return
    }

    // Matrícula repetida: o histórico e o relatório ligam as presenças
    // pela matrícula, então duas pessoas com a mesma se misturariam
    if (dados.matricula) {
      const repetida = funcionarios.find(
        (f) => f.id !== form.id && (f.matricula || '').trim() === dados.matricula
      )
      if (repetida) {
        alert(`A matrícula ${dados.matricula} já é de ${repetida.nome}.`)
        return
      }
    }

    // Mudança de "treinado" mexe na permissão de quem já usa o app
    const original = funcionarios.find((f) => f.id === form.id)
    if (original && original.treinado !== dados.treinado) {
      const aviso = dados.treinado
        ? `${dados.nome} passará a poder criar eventos. Confirmar?`
        : `${dados.nome} deixará de poder criar eventos (se for administrador, nada muda). Confirmar?`
      if (!confirm(aviso)) return
    }

    setSalvando(true)

    const { data, error } = form.id
      ? await supabase.from('funcionarios').update(dados).eq('id', form.id).select().single()
      : await supabase.from('funcionarios').insert(dados).select().single()

    setSalvando(false)

    if (error) {
      console.log(error)
      if (error.code === '23505') {
        alert('Já existe um funcionário com esse nome.')
      } else if (error.code === '42501' || error.code === 'PGRST116') {
        alert('Só o administrador e o RH podem cadastrar ou editar funcionários.')
      } else {
        alert('Erro ao salvar o funcionário.')
      }
      return
    }

    const salvo = data as Funcionario

    setFuncionarios((prev) =>
      (form.id ? prev.map((f) => (f.id === salvo.id ? salvo : f)) : [...prev, salvo])
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    )
    setForm(null)
    alert(form.id ? 'Funcionário atualizado!' : 'Funcionário cadastrado! Já pode fazer o check-in.')
  }

  return (
    <Protegido papeis={['admin', 'responsavel']}>
      <LayoutAdmin>
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <h1 className="text-3xl font-bold text-white">👷 Funcionários</h1>
              <p className="text-slate-400 mt-1">
                Quem está aqui consegue fazer o check-in. Clique em um nome para ver o histórico de treinamentos.
              </p>
            </div>

            {podeEditar && !form && (
              <button
                onClick={novo}
                className="ml-auto bg-blue-600 hover:bg-blue-700 px-5 py-3 rounded-2xl font-semibold text-white"
              >
                + Cadastrar funcionário
              </button>
            )}
          </div>

          {/* FORMULÁRIO (admin e RH) */}
          {podeEditar && form && (
            <form
              onSubmit={salvar}
              className="bg-slate-900 border border-blue-800 rounded-2xl p-6 space-y-4"
            >
              <h2 className="text-xl font-bold text-white">
                {form.id ? 'Editar funcionário' : 'Novo funcionário'}
              </h2>

              <div className="grid md:grid-cols-2 gap-4">
                <label className="block">
                  <span className="block mb-2 text-sm text-slate-300">Nome completo *</span>
                  <input
                    className={campo}
                    value={form.nome}
                    onChange={(e) => setForm({ ...form, nome: e.target.value })}
                    placeholder="Ex.: JOSÉ DA SILVA SANTOS"
                    autoFocus
                  />
                </label>

                <label className="block">
                  <span className="block mb-2 text-sm text-slate-300">Matrícula</span>
                  <input
                    className={campo}
                    value={form.matricula}
                    onChange={(e) => setForm({ ...form, matricula: e.target.value })}
                    placeholder="Deixe em branco se não tiver"
                    inputMode="numeric"
                  />
                </label>

                <label className="block">
                  <span className="block mb-2 text-sm text-slate-300">Setor *</span>
                  <input
                    className={campo}
                    value={form.setor}
                    onChange={(e) => setForm({ ...form, setor: e.target.value })}
                    list="lista-setores"
                    placeholder="Comece a digitar para ver os setores"
                  />
                  <datalist id="lista-setores">
                    {setores.map((s) => <option key={s} value={s} />)}
                  </datalist>
                </label>

                <label className="block">
                  <span className="block mb-2 text-sm text-slate-300">Empresa</span>
                  <input
                    className={campo}
                    value={form.empresa}
                    onChange={(e) => setForm({ ...form, empresa: e.target.value })}
                    list="lista-empresas"
                  />
                  <datalist id="lista-empresas">
                    {empresas.map((s) => <option key={s} value={s} />)}
                  </datalist>
                </label>
              </div>

              <label className="flex items-start gap-3 bg-slate-800/60 rounded-xl p-4 cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-1 w-5 h-5"
                  checked={form.treinado}
                  onChange={(e) => setForm({ ...form, treinado: e.target.checked })}
                />
                <span>
                  <span className="block text-white font-semibold">Treinado (pode criar eventos)</span>
                  <span className="block text-sm text-slate-400">
                    Ao entrar no app com a conta Microsoft, vira responsável. Sem a marcação, entra como comum.
                  </span>
                </span>
              </label>

              <div className="flex gap-3">
                <button
                  type="submit"
                  disabled={salvando}
                  className="bg-green-600 hover:bg-green-700 disabled:opacity-50 px-5 py-3 rounded-2xl font-semibold text-white"
                >
                  {salvando ? 'Salvando...' : 'Salvar'}
                </button>
                <button
                  type="button"
                  onClick={() => setForm(null)}
                  className="bg-slate-700 hover:bg-slate-600 px-5 py-3 rounded-2xl text-white"
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}

          {/* FILTROS */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap gap-3 items-center">
            <input
              className={`${campo} md:max-w-md`}
              value={busca}
              onChange={(e) => {
                setBusca(e.target.value)
                setPagina(1)
              }}
              placeholder="🔎 Buscar por nome, matrícula, setor ou empresa"
            />

            <select
              className={`${campo} md:max-w-xs`}
              value={filtroTreinado}
              onChange={(e) => {
                setFiltroTreinado(e.target.value)
                setPagina(1)
              }}
            >
              <option value="">Todos</option>
              <option value="sim">Só treinados (criam eventos)</option>
              <option value="nao">Só não treinados</option>
            </select>

            <span className="text-slate-400 ml-auto">
              {loading ? 'Carregando...' : `${filtrados.length} de ${funcionarios.length}`}
            </span>
          </div>

          {/* LISTA */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="p-3">Nome</th>
                  <th className="p-3">Matrícula</th>
                  <th className="p-3">Setor</th>
                  <th className="p-3">Empresa</th>
                  <th className="p-3">Treinado</th>
                  <th className="p-3"></th>
                </tr>
              </thead>
              <tbody>
                {visiveis.map((f) => (
                  <tr key={f.id} className="border-b border-slate-800/60 text-slate-200">
                    <td className="p-3">
                      <Link href={`/funcionarios/${f.id}`} className="text-blue-400 hover:underline font-medium">
                        {f.nome}
                      </Link>
                    </td>
                    <td className="p-3">{f.matricula || '—'}</td>
                    <td className="p-3">{f.setor || '—'}</td>
                    <td className="p-3">{f.empresa || '—'}</td>
                    <td className="p-3">
                      {f.treinado ? (
                        <span className="text-green-400">✅ Sim</span>
                      ) : (
                        <span className="text-slate-500">Não</span>
                      )}
                    </td>
                    <td className="p-3 text-right whitespace-nowrap">
                      <Link
                        href={`/funcionarios/${f.id}`}
                        className="text-slate-300 hover:text-white mr-4"
                      >
                        📋 Histórico
                      </Link>
                      {podeEditar && (
                        <button onClick={() => editar(f)} className="text-amber-400 hover:text-amber-300">
                          ✏️ Editar
                        </button>
                      )}
                    </td>
                  </tr>
                ))}

                {!loading && visiveis.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-slate-400">
                      Nenhum funcionário encontrado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {totalPaginas > 1 && (
            <div className="flex items-center justify-center gap-3 text-slate-300">
              <button
                onClick={() => setPagina(paginaAtual - 1)}
                disabled={paginaAtual === 1}
                className="bg-slate-800 disabled:opacity-40 px-4 py-2 rounded-xl"
              >
                ← Anterior
              </button>
              <span>
                Página {paginaAtual} de {totalPaginas}
              </span>
              <button
                onClick={() => setPagina(paginaAtual + 1)}
                disabled={paginaAtual === totalPaginas}
                className="bg-slate-800 disabled:opacity-40 px-4 py-2 rounded-xl"
              >
                Próxima →
              </button>
            </div>
          )}
        </div>
      </LayoutAdmin>
    </Protegido>
  )
}
