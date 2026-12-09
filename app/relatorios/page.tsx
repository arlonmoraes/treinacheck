'use client'

import LayoutAdmin from '@/app/components/LayoutAdmin'
import Protegido from '@/app/components/Protegido'
import { useEffect, useState } from 'react'
import { supabase } from '@/app/lib/supabase'
import { nomesResponsaveis } from '@/app/lib/responsaveis'
import { buscarTodos, emBlocos } from '@/app/lib/paginacao'
import { celulaCSV } from '@/app/lib/csv'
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
  // true enquanto as presenças da seleção atual estão sendo buscadas
  const [buscando, setBuscando] = useState(false)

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
    // Se a seleção mudar antes de terminar, o resultado desta busca é
    // descartado. Antes uma busca antiga e lenta podia terminar por último
    // e o CSV/PDF saía com eventos que já tinham sido desmarcados.
    let cancelado = false

    async function buscarPresencas() {
      if (eventosSelecionados.length === 0) {
        setPresencas([])
        setAusencias([])
        setBuscando(false)
        return
      }

      setBuscando(true)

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
          if (!cancelado) {
            // Não deixa na tela as presenças da seleção anterior
            setPresencas([])
            setAusencias([])
            setBuscando(false)
            alert('Erro ao buscar as presenças. Tente selecionar de novo.')
          }
          return
        }

        todas.push(...(data || []))
      }

      if (cancelado) return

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
          // Sem as ausências o relatório sairia incompleto sem aviso
          if (!cancelado) {
            setPresencas([])
            setAusencias([])
            setBuscando(false)
            alert('Erro ao buscar as ausências justificadas. Tente selecionar de novo.')
          }
          return
        }

        todasAusencias.push(...(data || []))
      }

      if (cancelado) return

      setPresencas(todas)
      setAusencias(todasAusencias)
      setBuscando(false)
    }

    buscarPresencas()

    return () => {
      cancelado = true
    }
  }, [eventosSelecionados])

  // Marca (ou desmarca) só os eventos visíveis no filtro. Antes comparava
  // só a quantidade: com 3 DDS marcados e o filtro em DDQ (também 3
  // eventos), o botão desmarcava tudo em vez de marcar os DDQ.
  const todosVisiveisMarcados =
    eventosFiltrados.length > 0 &&
    eventosFiltrados.every((e) => eventosSelecionados.includes(e.id))

  function toggleAll() {
    const ids = eventosFiltrados.map((e) => e.id)

    if (todosVisiveisMarcados) {
      setEventosSelecionados((prev) => prev.filter((id) => !ids.includes(id)))
    } else {
      setEventosSelecionados((prev) => [...new Set([...prev, ...ids])])
    }
  }

  // Selecionados que o filtro atual esconde (continuam na exportação)
  const selecionadosOcultos = eventosSelecionados.filter(
    (id) => !eventosFiltrados.some((e) => e.id === id)
  ).length

  // Não exporta durante a busca (sairia vazio ou com a seleção anterior)
  // nem sem nenhum evento marcado
  function podeExportar() {
    if (eventosSelecionados.length === 0) {
      alert('Selecione pelo menos um evento.')
      return false
    }
    if (buscando) {
      alert('Aguarde: as presenças ainda estão sendo carregadas.')
      return false
    }
    return true
  }

  // CSV COM INSTRUTOR
  function exportarCSV() {
    if (!podeExportar()) return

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
          .map(celulaCSV)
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
    if (!podeExportar()) return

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
      <Protegido papeis={['admin', 'responsavel']}>
        <div className="p-10 text-white">Carregando...</div>
      </Protegido>
    )
  }

  return (
    <Protegido papeis={['admin', 'responsavel']}>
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
              {todosVisiveisMarcados ? 'Desmarcar visíveis' : 'Selecionar visíveis'}
            </button>

            <button
              onClick={exportarCSV}
              disabled={buscando}
              className="bg-green-600 disabled:opacity-50 px-4 py-2 rounded-xl text-white"
            >
              Exportar CSV
            </button>

            <button
              onClick={exportarPDF}
              disabled={buscando}
              className="bg-red-600 disabled:opacity-50 px-4 py-2 rounded-xl text-white"
            >
              Exportar PDF
            </button>

            <div className="ml-auto text-slate-300">
              👥 {eventosSelecionados.length} selecionados
              {selecionadosOcultos > 0 && (
                <span className="text-amber-400">
                  {' '}({selecionadosOcultos} fora do filtro atual, entram na exportação)
                </span>
              )}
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
            <strong>{buscando ? 'carregando...' : presencas.length}</strong>
          </div>

        </div>
      </LayoutAdmin>
    </Protegido>
  )
}