'use client'

import LayoutAdmin from '@/app/components/LayoutAdmin'
import Protegido from '@/app/components/Protegido'
import { useEffect, useState } from 'react'
import { supabase } from '@/app/lib/supabase'
import { nomesResponsaveis } from '@/app/lib/responsaveis'
import { buscarTodos, emBlocos } from '@/app/lib/paginacao'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { formatarDataHora } from '@/app/lib/data'

type Evento = {
  id: string
  titulo: string
  tipo: string
  data: string
  codigo_evento: string
  instrutor?: string
  instrutor_2?: string | null
}

// FUNÇÃO PARA FORMATAR A DATA
function formatarData(dataString: string) {
  if (!dataString) return ''
  const [ano, mes, dia] = dataString.split('-')
  return `${dia}/${mes}/${ano}`
}

export default function Relatorios() {
  const [eventos, setEventos] = useState<Evento[]>([])
  const [eventosSelecionados, setEventosSelecionados] = useState<string[]>([])
  const [presencas, setPresencas] = useState<any[]>([])
  const [ausencias, setAusencias] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [filtroTipo, setFiltroTipo] = useState('')

  useEffect(() => {
    buscarEventos()
  }, [])

  async function buscarEventos() {
    // 1. DESCOBRE QUEM ESTÁ LOGADO
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) return

    // 2. BUSCA OS EVENTOS
    // Quem enxerga o quê é decidido pelo banco (mesma regra da tela
    // Eventos): admin vê tudo; os demais veem os eventos do próprio setor,
    // os que criaram e os tipos liberados para o setor (EHS, RH e
    // Garantia da Qualidade). Antes esta tela mostrava só os eventos
    // criados pela própria pessoa.
    // Paginado: o Supabase corta em 1.000 linhas por consulta
    const { data, error } = await buscarTodos((de, ate) =>
      supabase
        .from('eventos')
        .select('*')
        .order('data', { ascending: false })
        .order('id')
        .range(de, ate)
    )

    if (error) {
      console.log(error)
      alert('Erro ao buscar eventos')
      setLoading(false)
      return
    }

    setEventos(data || [])
    setLoading(false)
  }

  function toggleEvento(id: string) {
    setEventosSelecionados((prev) =>
      prev.includes(id)
        ? prev.filter((e) => e !== id)
        : [...prev, id]
    )
  }

  const eventosFiltrados = eventos.filter((e) => {
    return !filtroTipo || e.tipo === filtroTipo
  })

  useEffect(() => {
    async function buscarPresencas() {
      if (eventosSelecionados.length === 0) {
        setPresencas([])
        setAusencias([])
        return
      }

      // Busca em blocos e páginas: o Supabase corta em 1.000 linhas por consulta
      const todas: any[] = []

      for (const ids of emBlocos(eventosSelecionados, 100)) {
        const { data, error } = await buscarTodos((de, ate) =>
          supabase
            .from('presencas')
            .select('*')
            .in('evento_id', ids)
            .order('id')
            .range(de, ate)
        )

        if (error) {
          console.log(error)
          return
        }

        todas.push(...(data || []))
      }

      setPresencas(todas)

      // Ausências justificadas dos mesmos eventos
      const todasAusencias: any[] = []

      for (const ids of emBlocos(eventosSelecionados, 100)) {
        const { data, error } = await buscarTodos((de, ate) =>
          supabase
            .from('ausencias_justificadas')
            .select('*')
            .in('evento_id', ids)
            .order('id')
            .range(de, ate)
        )

        if (error) {
          console.log(error)
          break
        }

        todasAusencias.push(...(data || []))
      }

      setAusencias(todasAusencias)
    }

    buscarPresencas()
  }, [eventosSelecionados])

  function toggleAll() {
    const ids = eventosFiltrados.map((e) => e.id)

    if (eventosSelecionados.length === ids.length) {
      setEventosSelecionados([])
    } else {
      setEventosSelecionados(ids)
    }
  }

  // CSV COM INSTRUTOR
  function exportarCSV() {
    const linhas = [
      [
        'Código do Evento',
        'Nome',
        'Matrícula',
        'Setor',
        'Empresa',
        'Evento',
        'Instrutor', // Cabeçalho adicionado
        'Data/Hora',
        'Situação',
        'Motivo da ausência',
      ],

      ...presencas.map((p) => {
        const eventoReferente = eventos.find(e => e.id === p.evento_id)
        const nomeEvento = eventoReferente ? eventoReferente.titulo : 'Desconhecido'
        const codigoEvento = eventoReferente ? eventoReferente.codigo_evento : ''
        const instrutorEvento = nomesResponsaveis(eventoReferente) || 'Não informado'

        return [
          codigoEvento,
          p.nome || '',
          p.matricula || '',
          p.setor || '',
          p.empresa || '',
          nomeEvento,
          instrutorEvento, // Inserido na linha
          p.data_hora ? formatarDataHora(p.data_hora) : '',
          'Presente',
          '',
        ]
      }),

      // Ausências justificadas entram depois das presenças
      ...ausencias.map((a) => {
        const eventoReferente = eventos.find(e => e.id === a.evento_id)

        return [
          eventoReferente ? eventoReferente.codigo_evento : '',
          a.nome || '',
          a.matricula || '',
          a.setor || '',
          a.empresa || '',
          eventoReferente ? eventoReferente.titulo : 'Desconhecido',
          nomesResponsaveis(eventoReferente) || 'Não informado',
          '',
          'Ausência justificada',
          [a.motivo, a.observacao].filter(Boolean).join(' - '),
        ]
      }),
    ]

    const csv = linhas
      .map((linha) =>
        linha
          .map((c) => `"${String(c).replace(/"/g, '""')}"`)
          .join(';')
      )
      .join('\n')

    // BOM adicionado para acentos corretos no Excel
    const blob = new Blob(['\uFEFF' + csv], {
      type: 'text/csv;charset=utf-8;',
    })

    const url = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'relatorio-presencas.csv'
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.URL.revokeObjectURL(url)
  }

  // PDF COM INSTRUTOR
  function exportarPDF() {
    const doc = new jsPDF()

    doc.setFontSize(20)
    doc.text('Relatório de Presenças', 14, 20)

    doc.setFontSize(11)
    doc.text(`Gerado em: ${formatarDataHora(new Date().toISOString())}`, 14, 28)

    autoTable(doc, {
      startY: 40,
      head: [
        [
          'Código',
          'Nome',
          'Matrícula',
          'Setor',
          'Empresa',
          'Evento', 
          'Instrutor', // Cabeçalho adicionado
          'Data/Hora',
        ],
      ],
      body: presencas.map((p) => {
        const eventoReferente = eventos.find(e => e.id === p.evento_id)
        const nomeEvento = eventoReferente ? eventoReferente.titulo : 'Desconhecido'
        const codigoEvento = eventoReferente ? eventoReferente.codigo_evento : ''
        const instrutorEvento = nomesResponsaveis(eventoReferente) || 'N/I'

        return [
          codigoEvento,
          p.nome || '',
          p.matricula || '',
          p.setor || '',
          p.empresa || '',
          nomeEvento, 
          instrutorEvento, // Inserido na linha
          p.data_hora ? formatarDataHora(p.data_hora) : '',
        ]
      }),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [37, 99, 235] },
    })

    // Ausências justificadas, em tabela separada das presenças
    if (ausencias.length > 0) {
      const fimDaTabela =
        (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 40

      doc.setFontSize(12)
      doc.text(`Ausências justificadas (${ausencias.length})`, 14, fimDaTabela + 12)

      autoTable(doc, {
        startY: fimDaTabela + 16,
        head: [['Código', 'Nome', 'Matrícula', 'Setor', 'Empresa', 'Evento', 'Motivo']],
        body: ausencias.map((a) => {
          const eventoReferente = eventos.find(e => e.id === a.evento_id)

          return [
            eventoReferente ? eventoReferente.codigo_evento : '',
            a.nome || '',
            a.matricula || '',
            a.setor || '',
            a.empresa || '',
            eventoReferente ? eventoReferente.titulo : 'Desconhecido',
            [a.motivo, a.observacao].filter(Boolean).join(' - '),
          ]
        }),
        styles: { fontSize: 8 },
        headStyles: { fillColor: [217, 119, 6] },
      })
    }

    doc.save('relatorio-presencas.pdf')
  }

  if (loading) {
    // Dentro do Protegido: quem não está logado é levado para o login
    return (
      <Protegido>
        <div className="p-10 text-white">Carregando...</div>
      </Protegido>
    )
  }

  return (
    <Protegido>
      <LayoutAdmin>
        <div className="space-y-8">

          {/* HEADER */}
          <div>
            <h1 className="text-4xl font-bold text-white">
              📄 Relatórios
            </h1>
            <p className="text-slate-400 mt-2">
              Exporte relatórios filtrados
            </p>
          </div>

          {/* FILTRO */}
          <div className="bg-slate-900 p-6 rounded-2xl border border-slate-800">
            <h2 className="text-white font-bold mb-4">
              🔎 Filtrar por tipo
            </h2>

            <select
              value={filtroTipo}
              onChange={(e) => setFiltroTipo(e.target.value)}
              className="bg-slate-800 p-3 rounded-xl text-white w-full"
            >
              <option value="">Todos</option>
              <option value="DDS">DDS</option>
              <option value="DDQ">DDQ</option>
              <option value="Treinamento">Treinamento</option>
              <option value="Reunião">Reunião</option>
              <option value="Integração">Integração</option>
              <option value="Gestão de Mudança">Gestão de Mudança</option>
              <option value="Ginástica Laboral">Ginástica Laboral</option>
            </select>
          </div>

          {/* BOTÕES */}
          <div className="flex gap-3 flex-wrap">
            <button
              onClick={toggleAll}
              className="bg-slate-700 px-4 py-2 rounded-xl text-white"
            >
              Selecionar visíveis
            </button>

            <button
              onClick={exportarCSV}
              className="bg-green-600 px-4 py-2 rounded-xl text-white"
            >
              Exportar CSV
            </button>

            <button
              onClick={exportarPDF}
              className="bg-red-600 px-4 py-2 rounded-xl text-white"
            >
              Exportar PDF
            </button>

            <div className="ml-auto text-slate-300">
              👥 {eventosSelecionados.length} selecionados
            </div>
          </div>

          {/* LISTA */}
          <div className="bg-slate-900 p-6 rounded-2xl border border-slate-800 overflow-auto">
            <table className="w-full text-left text-white">
              <thead>
                <tr className="text-slate-400 border-b border-slate-800">
                  <th className="pr-3">✔</th>
                  <th className="pr-4 whitespace-nowrap">Código</th>
                  <th className="pr-4">Evento</th>
                  <th className="pr-4">Tipo</th>
                  <th className="pr-4">Instrutor</th>
                  <th>Data</th>
                </tr>
              </thead>

              <tbody>
                {eventosFiltrados.map((e) => (
                  <tr key={e.id} className="border-t border-slate-800">
                    <td className="py-3 pr-3">
                      <input
                        type="checkbox"
                        checked={eventosSelecionados.includes(e.id)}
                        onChange={() => toggleEvento(e.id)}
                      />
                    </td>

                    {/* whitespace-nowrap: o código (ex.: DDS-149) fica em uma linha só */}
                    <td className="text-blue-400 font-bold whitespace-nowrap pr-4">
                      {e.codigo_evento}
                    </td>
                    <td className="pr-4">{e.titulo}</td>
                    <td className="pr-4 whitespace-nowrap">{e.tipo}</td>
                    <td className="pr-4">{nomesResponsaveis(e) || 'Não informado'}</td>
                    <td className="whitespace-nowrap">{formatarData(e.data)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* RESULTADO */}
          <div className="bg-slate-900 p-6 rounded-2xl border border-slate-800 text-slate-300">
            👥 Presenças encontradas:{' '}
            <strong>{presencas.length}</strong>
          </div>

        </div>
      </LayoutAdmin>
    </Protegido>
  )
}