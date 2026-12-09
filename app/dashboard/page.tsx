'use client'

import LayoutAdmin from '@/app/components/LayoutAdmin'
import Protegido from '@/app/components/Protegido'
import { useEffect, useRef, useState } from 'react'
import { supabase } from '@/app/lib/supabase'
import { assinarSelfies } from '@/app/lib/selfies'
import { diaDaSemanaEmSaoPaulo, formatarHora } from '@/app/lib/data'

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts'

type Resumo = {
  total_eventos: number
  eventos_abertos: number
  total_presencas: number
  presencas_hoje: number
  por_tipo: Record<string, number>
  ultimos_7_dias: { dia: string; total: number }[]
  ranking: { nome: string; total: number }[]
  ultimas: any[]
}

export default function Dashboard() {
  const [totalEventos, setTotalEventos] = useState(0)
  const [totalPresencas, setTotalPresencas] = useState(0)
  const [eventosAbertos, setEventosAbertos] = useState(0)
  const [presencasHoje, setPresencasHoje] = useState(0)

  /* DADOS GRÁFICOS */
  const [dadosEventos, setDadosEventos] = useState<any[]>([])
  const [dadosPresencas, setDadosPresencas] = useState<any[]>([])

  /* RANKING */
  const [ranking, setRanking] = useState<any[]>([])

  /* AO VIVO */
  const [ultimasPresencas, setUltimasPresencas] = useState<any[]>([])

  // Número da última busca: uma resposta mais antiga que chegue depois não
  // sobrescreve números mais novos
  const ultimaBusca = useRef(0)

  useEffect(() => {
    carregarDados()

    /* REALTIME */
    // Agrupa os avisos: num DDS com 300 pessoas, antes eram 300 recargas
    // completas seguidas. Agora recarrega no máximo a cada 5 segundos.
    let espera: ReturnType<typeof setTimeout> | null = null

    const canal = supabase
      .channel('presencas-tempo-real')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'presencas',
        },
        () => {
          if (espera) return
          espera = setTimeout(() => {
            espera = null
            carregarDados()
          }, 5000)
        }
      )
      .subscribe()

    return () => {
      if (espera) clearTimeout(espera)
      supabase.removeChannel(canal)
    }
  }, [])

  async function carregarDados() {
    const busca = ++ultimaBusca.current

    // Os números vêm prontos do banco (função resumo_dashboard), que usa as
    // mesmas regras de acesso das outras telas: admin vê tudo; os demais
    // veem os eventos do próprio setor, os que criaram e os tipos liberados
    // para o setor. Antes esta tela baixava TODAS as presenças e somava
    // aqui no navegador.
    const { data, error } = await supabase.rpc('resumo_dashboard')

    if (busca !== ultimaBusca.current) return

    if (error || !data) {
      console.error('Erro ao carregar o dashboard:', error)
      return
    }

    const r = data as Resumo

    setTotalEventos(r.total_eventos)
    setEventosAbertos(r.eventos_abertos)
    setTotalPresencas(r.total_presencas)
    setPresencasHoje(r.presencas_hoje)

    setDadosEventos([
      { nome: 'DDS', total: r.por_tipo['DDS'] || 0 },
      { nome: 'DDQ', total: r.por_tipo['DDQ'] || 0 },
      { nome: 'Treinamento', total: r.por_tipo['Treinamento'] || 0 },
      { nome: 'Laboral', total: r.por_tipo['Ginástica Laboral'] || 0 },
    ])

    /* GRÁFICO: ÚLTIMOS 7 DIAS (até hoje, no horário de Brasília) */
    const diasSemana = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sab']
    setDadosPresencas(
      (r.ultimos_7_dias || []).map(({ dia, total }) => ({
        dia: `${diasSemana[diaDaSemanaEmSaoPaulo(`${dia}T12:00:00Z`)]} ${dia.slice(8, 10)}/${dia.slice(5, 7)}`,
        total,
      }))
    )

    setRanking(r.ranking || [])

    /* ÚLTIMAS PRESENÇAS */
    // As selfies são privadas: gera links temporários só para as 8 exibidas
    const ultimas = await assinarSelfies(r.ultimas || [])
    if (busca !== ultimaBusca.current) return
    setUltimasPresencas(ultimas)
  }

  return (
    <Protegido>
      <LayoutAdmin>
        <div className="space-y-8">
          {/* TOPO */}
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-4xl font-bold">📊 Dashboard</h1>
              <p className="text-slate-400 mt-2">Painel em tempo real</p>
            </div>

            <div className="flex items-center gap-3 bg-green-500/20 text-green-400 px-5 py-3 rounded-2xl">
              <div className="w-3 h-3 rounded-full bg-green-400 animate-pulse"></div>
              AO VIVO
            </div>
          </div>

          {/* CARDS */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
            <Card
              titulo="Total de Eventos"
              valor={totalEventos}
              cor="from-blue-500 to-blue-700"
              icone="📅"
            />

            <Card
              titulo="Eventos Abertos"
              valor={eventosAbertos}
              cor="from-green-500 to-green-700"
              icone="🟢"
            />

            <Card
              titulo="Total Presenças"
              valor={totalPresencas}
              cor="from-purple-500 to-purple-700"
              icone="👥"
            />

            <Card
              titulo="Presenças Hoje"
              valor={presencasHoje}
              cor="from-orange-500 to-orange-700"
              icone="🔥"
            />
          </div>

          {/* AO VIVO */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-2xl">
            <div className="flex items-center justify-between mb-8">
              <h2 className="text-3xl font-bold">⚡ Entradas Ao Vivo</h2>

              <div className="bg-red-500/20 text-red-400 px-4 py-2 rounded-2xl">
                TEMPO REAL
              </div>
            </div>

            {ultimasPresencas.length === 0 && (
              <div className="text-slate-400">
                Nenhuma presença registrada
              </div>
            )}

            <div className="space-y-4">
              {ultimasPresencas.map((p, index) => (
                <div
                  key={index}
                  className="
                    bg-slate-800
                    rounded-2xl
                    p-5
                    flex
                    items-center
                    justify-between
                  "
                >
                  <div className="flex items-center gap-4">
                    {p.foto_assinada ? (
                      <img
                        src={p.foto_assinada}
                        alt="selfie"
                        className="
                          w-14
                          h-14
                          rounded-full
                          object-cover
                        "
                      />
                    ) : (
                      <div
                        className="
                          w-14
                          h-14
                          rounded-full
                          bg-slate-700
                          flex
                          items-center
                          justify-center
                        "
                      >
                        👤
                      </div>
                    )}

                    <div>
                      <h3 className="font-bold text-lg">{p.nome}</h3>
                      <p className="text-slate-400 text-sm">{p.empresa}</p>
                    </div>
                  </div>

                  <div className="text-right">
                    <p className="text-green-400 font-bold">CHECK-IN</p>
                    <p className="text-slate-400 text-sm">
                      {formatarHora(p.data_hora)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* GRÁFICOS */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* BARRAS */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-2xl">
              <h2 className="text-2xl font-bold mb-6">📈 Presenças nos últimos 7 dias</h2>

              <div style={{ width: '100%', height: 300 }}>
                <ResponsiveContainer>
                  <BarChart data={dadosPresencas}>
                    <XAxis dataKey="dia" />
                    <YAxis />
                    <Tooltip />
                    <Bar
                      dataKey="total"
                      radius={[8, 8, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* PIZZA */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-2xl">
              <h2 className="text-2xl font-bold mb-6">🥧 Tipos de Evento</h2>

              <div style={{ width: '100%', height: 300 }}>
                <ResponsiveContainer>
                  <PieChart>
                    <Pie
                      data={dadosEventos}
                      dataKey="total"
                      nameKey="nome"
                      outerRadius={100}
                      label
                    >
                      {dadosEventos.map((_, index) => (
                        <Cell
                          key={index}
                          // Adicionada uma 4ª cor para a Ginástica Laboral (roxo)
                          fill={['#3b82f6', '#22c55e', '#f97316', '#a855f7'][index]} 
                        />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* RANKING */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-2xl">
            <div className="flex items-center justify-between mb-8">
              <h2 className="text-3xl font-bold">🏆 Ranking de Participantes</h2>

              <div className="bg-yellow-500/20 text-yellow-400 px-4 py-2 rounded-2xl">
                TOP 10
              </div>
            </div>

            {ranking.length === 0 && (
              <div className="text-slate-400">
                Nenhuma presença registrada
              </div>
            )}

            <div className="space-y-4">
              {ranking.map((p, index) => (
                <div
                  key={index}
                  className="
                    bg-slate-800
                    rounded-2xl
                    p-5
                    flex
                    items-center
                    justify-between
                  "
                >
                  <div className="flex items-center gap-4">
                    <div
                      className="
                        w-12
                        h-12
                        rounded-full
                        bg-yellow-500
                        text-black
                        font-bold
                        flex
                        items-center
                        justify-center
                      "
                    >
                      #{index + 1}
                    </div>

                    <div>
                      <h3 className="text-xl font-bold">{p.nome}</h3>
                      <p className="text-slate-400 text-sm">Participante</p>
                    </div>
                  </div>

                  <div className="text-right">
                    <h2 className="text-3xl font-bold">{p.total}</h2>
                    <p className="text-slate-400 text-sm">presenças</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </LayoutAdmin>
    </Protegido>
  )
}

/* CARD */
function Card({ titulo, valor, cor, icone }: any) {
  return (
    <div
      className={`
        bg-gradient-to-br
        ${cor}
        rounded-3xl
        p-6
        shadow-2xl
        hover:scale-[1.02]
        transition-all
      `}
    >
      <div className="flex items-center justify-between">
        <div>
          <p className="text-white/80 text-sm">{titulo}</p>
          <h2 className="text-5xl font-bold mt-3">{valor}</h2>
        </div>

        <div className="text-5xl">{icone}</div>
      </div>
    </div>
  )
}