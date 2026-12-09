'use client'

import LayoutAdmin from '@/app/components/LayoutAdmin'
import Protegido from '@/app/components/Protegido'
import { useEffect, useState } from 'react'
import { supabase } from '@/app/lib/supabase'
import { nomesResponsaveis } from '@/app/lib/responsaveis'
import Link from 'next/link'

type Evento = {
  id: string
  titulo: string
  tipo: string
  data: string
  instrutor: string
  instrutor_2?: string | null
  codigo: string
  codigo_evento?: string
  status?: string
  hora_inicio?: string
  hora_fim?: string
  usuario_id?: string
  setor?: string
  presencas?: { count: number }[]
}

function formatarData(dataString: string) {
  if (!dataString) return ''
  const [ano, mes, dia] = dataString.split('-')
  return `${dia}/${mes}/${ano}`
}

export default function Eventos() {
  const [eventos, setEventos] = useState<Evento[]>([])
  const [busca, setBusca] = useState('')
  const [filtros, setFiltros] = useState<string[]>([])
  
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [userRole, setUserRole] = useState<string>('comum')
  const [userSetor, setUserSetor] = useState<string>('')

  const tiposEvento = [
    'DDS',
    'DDQ',
    'Treinamento',
    'Reunião',
    'Integração',
    'Gestão de Mudança',
    'Ginástica Laboral',
  ]

  useEffect(() => {
    carregarDados()
  }, [])

  async function carregarDados() {
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) return

    setCurrentUserId(user.id)
    
    // Busca a role e o setor do usuário na tabela perfis
    const { data: perfil } = await supabase
      .from('perfis')
      .select('role, setor')
      .eq('id', user.id)
      .single()

    const role = (perfil?.role || 'comum').toLowerCase().trim()
    const setor = (perfil?.setor || '').trim().toUpperCase() // Padroniza em maiúsculo para comparar

    setUserRole(role)
    setUserSetor(setor)

    let query = supabase
      .from('eventos')
      // presencas(count): conta os presentes de cada evento na mesma consulta
      .select('*, presencas(count)')
      .order('created_at', { ascending: false })

    // 🛡️ REGRA DE ISOLAMENTO INTELIGENTE POR SETOR E TIPO:
    const eAdmin = role.includes('admin')

    if (!eAdmin) {
      // Definimos quais tipos de eventos globais este setor pode enxergar além do seu próprio setor
      let tiposGlobaisPermitidos: string[] = []

      if (setor === 'EHS') {
        tiposGlobaisPermitidos = ['DDS', 'Integração', 'Ginástica Laboral']
      } else if (setor === 'GARANTIA DA QUALIDADE') {
        tiposGlobaisPermitidos = ['DDQ', 'Gestão de Mudança']
      } else if (setor === 'RH') {
        tiposGlobaisPermitidos = ['Treinamento', 'Integração']
      }

      // Se o setor tem permissão de ver tipos específicos globalmente OU o seu próprio setor
      if (tiposGlobaisPermitidos.length > 0) {
        // Traz eventos que sejam do setor dele OU cujos tipos pertençam à lista global permitida
        // No Supabase, fazemos uma query combinada (Setor Igual OU Tipo In List)
        // Aspas: nomes com espaço (ex.: "Gestão de Mudança") precisam delas
        const tiposStr = tiposGlobaisPermitidos.map((t) => `"${t}"`).join(',')
        query = query.or(`setor.eq."${setor}",tipo.in.(${tiposStr})`)
      } else if (setor) {
        // Demais setores (ex: TI): veem estritamente apenas o que é do seu setor
        query = query.eq('setor', setor)
      } else {
        // Sem setor cadastrado, bloqueia por segurança
        query = query.eq('setor', 'SETOR_INEXISTENTE')
      }
    }

    const { data, error } = await query

    if (error) {
      console.log(error)
      alert('Erro ao buscar eventos')
      return
    }

    setEventos(data || [])
  }

  function toggleFiltro(tipo: string) {
    setFiltros((atual) => {
      if (atual.includes(tipo)) {
        return atual.filter((item) => item !== tipo)
      }
      return [...atual, tipo]
    })
  }

  async function excluirEvento(id: string) {
    const confirmar = confirm('Deseja realmente excluir este evento?')

    if (!confirmar) return

    const { error: erroPresencas } = await supabase
      .from('presencas')
      .delete()
      .eq('evento_id', id)

    if (erroPresencas) {
      console.log(erroPresencas)
      alert('Erro ao excluir presenças. Acesso negado.')
      return
    }

    const { data: eventoApagado, error } = await supabase
      .from('eventos')
      .delete()
      .eq('id', id)
      .select()

    if (error) {
      console.log(error)
      alert('Erro técnico ao tentar excluir.')
      return
    }

    if (!eventoApagado || eventoApagado.length === 0) {
      alert('🚫 Acesso Negado: Você não tem permissão para excluir este evento.')
      return
    }

    alert('✅ Evento excluído com sucesso!')
    carregarDados()
  }

  const eventosFiltrados = eventos.filter((e) => {
    const texto = busca.toLowerCase()
    const passouBusca =
      e.titulo.toLowerCase().includes(texto) ||
      e.tipo.toLowerCase().includes(texto) ||
      (e.codigo_evento || '').toLowerCase().includes(texto)
    const passouFiltro = filtros.length === 0 || filtros.includes(e.tipo)

    return passouBusca && passouFiltro
  })

  const podeCriar = userRole.includes('admin') || userRole === 'responsavel'

  return (
    <Protegido>
      <LayoutAdmin>
        <div className="space-y-8">
          {/* TOPO */}
          <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
            <div>
              <h1 className="text-4xl font-bold text-white">📅 Eventos</h1>
              <p className="text-slate-400 mt-2">
                Setor atual: <span className="text-blue-400 font-semibold">{userSetor || 'Geral'}</span>
              </p>
            </div>

            {podeCriar && (
              <Link href="/eventos/novo">
                <button
                  className="
                    bg-blue-600 hover:bg-blue-700 transition-all px-5 py-3 
                    rounded-2xl font-semibold shadow-lg text-white
                  "
                >
                  + Criar novo evento
                </button>
              </Link>
            )}
          </div>

          {/* BUSCA */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl">
            <input
              placeholder="Buscar evento..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 rounded-2xl p-4 outline-none focus:border-blue-500 transition-all text-white"
            />
          </div>

          {/* FILTROS */}
          <div className="flex flex-wrap gap-3">
            {tiposEvento.map((tipo) => {
              const ativo = filtros.includes(tipo)
              return (
                <button
                  key={tipo}
                  onClick={() => toggleFiltro(tipo)}
                  className={`
                    px-4 py-2 rounded-2xl font-semibold transition-all
                    ${ativo ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}
                  `}
                >
                  {tipo}
                </button>
              )
            })}
          </div>

          {/* GRID */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {eventosFiltrados.map((evento) => {
              const podeExcluir =
                userRole.includes('admin') ||
                (userRole === 'responsavel' && evento.usuario_id === currentUserId)

              return (
                <div
                  key={evento.id}
                  className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl hover:scale-[1.02] transition-all"
                >
                  {/* HEADER */}
                  <div className="flex items-start justify-between">
                    <div>
                      <h2 className="text-2xl font-bold text-white">{evento.titulo}</h2>
                      <p className="text-slate-400 mt-1">
                        {evento.tipo} • <span className="text-xs text-blue-400 font-medium">Setor Criador: {evento.setor || 'Geral'}</span>
                      </p>
                    </div>
                    <StatusBadge evento={evento} />
                  </div>

                  {/* INFOS */}
                  <div className="space-y-3 mt-6">
                    <Info
                      titulo="🔖 Código Evento"
                      valor={evento.codigo_evento || 'Sem código'}
                    />
                    
                    <Info titulo="📅 Data" valor={formatarData(evento.data)} />
                    <Info 
                      titulo="🕒 Horário" 
                      valor={`${evento.hora_inicio || '--:--'} às ${evento.hora_fim || '--:--'}`} 
                    />
                    
                    <Info titulo="👨‍🏫 Responsável" valor={nomesResponsaveis(evento)} />
                    <Info titulo="👥 Presentes" valor={evento.presencas?.[0]?.count ?? 0} />
                  </div>

                  {/* BOTÕES */}
                  <div className="flex gap-3 mt-8">
                    <Link href={`/eventos/${evento.id}`} className="flex-1">
                      <button className="w-full bg-blue-600 hover:bg-blue-700 transition-all py-3 rounded-2xl font-semibold text-white">
                        Abrir
                      </button>
                    </Link>

                    {podeExcluir && (
                      <button
                        onClick={() => excluirEvento(evento.id)}
                        className="bg-red-600 hover:bg-red-700 transition-all px-5 rounded-2xl font-semibold text-white"
                      >
                        Excluir
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          {/* VAZIO */}
          {eventosFiltrados.length === 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-10 text-center">
              <h2 className="text-2xl font-bold text-white">Nenhum evento encontrado</h2>
              <p className="text-slate-400 mt-3">Tente outra busca</p>
            </div>
          )}
        </div>
      </LayoutAdmin>
    </Protegido>
  )
}

function Info({ titulo, valor }: any) {
  return (
    <div className="bg-slate-800 p-4 rounded-2xl">
      <p className="text-slate-400 text-sm">{titulo}</p>
      <strong className="text-lg text-white">{valor}</strong>
    </div>
  )
}

function StatusBadge({ evento }: any) {
  let statusAtual = evento.status || 'Aberto'

  if (statusAtual !== 'Encerrado' && evento.data && evento.hora_inicio && evento.hora_fim) {
    const agora = new Date()
    const dataHoraInicio = new Date(`${evento.data}T${evento.hora_inicio}`)
    const dataHoraFim = new Date(`${evento.data}T${evento.hora_fim}`)

    if (agora > dataHoraFim) {
      statusAtual = 'Encerrado'
    } else if (agora < dataHoraInicio) {
      statusAtual = 'Planejado'
    } else {
      statusAtual = 'Aberto'
    }
  }

  let classeCor = 'bg-green-500/20 text-green-400' 
  if (statusAtual === 'Encerrado') {
    classeCor = 'bg-red-500/20 text-red-400'
  } else if (statusAtual === 'Planejado') {
    classeCor = 'bg-amber-500/20 text-amber-400'
  }

  return (
    <div className={`px-4 py-2 rounded-full text-sm font-bold ${classeCor}`}>
      {statusAtual}
    </div>
  )
}