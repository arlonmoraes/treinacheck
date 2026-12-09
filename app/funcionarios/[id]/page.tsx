'use client'

/*
 * HISTÓRICO DE TREINAMENTOS DE UM FUNCIONÁRIO
 *
 * Todas as presenças (e ausências justificadas) da pessoa, com carga
 * horária, e o PDF para auditoria. Os dados vêm de historico_funcionario
 * no banco, que liga a presença ao cadastro pelo id, pela matrícula ou
 * pelo nome. As regras de acesso valem: o responsável vê só os eventos
 * que já enxerga na tela Eventos; o admin vê tudo.
 */

import LayoutAdmin from '@/app/components/LayoutAdmin'
import Protegido from '@/app/components/Protegido'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
import { supabase } from '@/app/lib/supabase'
import { nomesResponsaveis } from '@/app/lib/responsaveis'
import { formatarDataHora } from '@/app/lib/data'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'

type Funcionario = {
  id: string
  nome: string
  matricula: string | null
  setor: string | null
  empresa: string | null
  treinado: boolean
}

type Linha = {
  situacao: 'presente' | 'ausencia_justificada'
  evento_id: string
  titulo: string
  tipo: string
  tema: string | null
  data: string
  hora_inicio: string | null
  hora_fim: string | null
  local: string | null
  instrutor: string | null
  instrutor_2: string | null
  registrado_em: string | null
  motivo: string | null
}

function formatarData(data: string) {
  if (!data) return ''
  const [ano, mes, dia] = data.split('-')
  return `${dia}/${mes}/${ano}`
}

// Duração do evento em minutos (hora_fim - hora_inicio)
function minutosDoEvento(l: Linha) {
  if (!l.hora_inicio || !l.hora_fim) return 0
  const [hi, mi] = l.hora_inicio.split(':').map(Number)
  const [hf, mf] = l.hora_fim.split(':').map(Number)
  const minutos = hf * 60 + mf - (hi * 60 + mi)
  return minutos > 0 ? minutos : 0
}

function formatarDuracao(minutos: number) {
  if (!minutos) return '—'
  const h = Math.floor(minutos / 60)
  const m = minutos % 60
  if (h === 0) return `${m} min`
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`
}

function horario(l: Linha) {
  if (!l.hora_inicio) return ''
  const inicio = l.hora_inicio.slice(0, 5)
  return l.hora_fim ? `${inicio} às ${l.hora_fim.slice(0, 5)}` : inicio
}

export default function HistoricoFuncionario() {
  const params = useParams()
  const id = String(params.id || '')

  const [funcionario, setFuncionario] = useState<Funcionario | null>(null)
  const [linhas, setLinhas] = useState<Linha[]>([])
  const [loading, setLoading] = useState(true)
  const [eAdmin, setEAdmin] = useState(false)
  const [quemGerou, setQuemGerou] = useState('')
  const [filtroTipo, setFiltroTipo] = useState('')

  useEffect(() => {
    if (!id) return
    carregar()

    async function carregar() {
    const { data: { user } } = await supabase.auth.getUser()

    if (user) {
      const { data: perfil } = await supabase
        .from('perfis')
        .select('role, nome')
        .eq('id', user.id)
        .single()

      setEAdmin((perfil?.role || '').toLowerCase().trim() === 'admin')
      setQuemGerou(perfil?.nome || user.email || '')
    }

    const [{ data: f, error: erroF }, { data: h, error: erroH }] = await Promise.all([
      supabase
        .from('funcionarios')
        .select('id, nome, matricula, setor, empresa, treinado')
        .eq('id', id)
        .maybeSingle(),
      supabase.rpc('historico_funcionario', { p_funcionario: id }),
    ])

    if (erroF || erroH) {
      console.log(erroF || erroH)
      alert('Erro ao buscar o histórico')
    }

    // Uma pessoa pode ter duas presenças no mesmo evento (ex.: registrada
    // pelo crachá e pelo QR): conta uma vez só
    const vistos = new Set<string>()
    const unicas = ((h || []) as Linha[]).filter((l) => {
      const chave = `${l.evento_id}-${l.situacao}`
      if (vistos.has(chave)) return false
      vistos.add(chave)
      return true
    })

    setFuncionario(f as Funcionario | null)
    setLinhas(unicas)
    setLoading(false)
    }
  }, [id])

  const tipos = useMemo(() => [...new Set(linhas.map((l) => l.tipo).filter(Boolean))].sort(), [linhas])

  const filtradas = useMemo(
    () => linhas.filter((l) => !filtroTipo || l.tipo === filtroTipo),
    [linhas, filtroTipo]
  )

  const presencas = filtradas.filter((l) => l.situacao === 'presente')
  const ausencias = filtradas.filter((l) => l.situacao === 'ausencia_justificada')
  const minutosTotais = presencas.reduce((soma, l) => soma + minutosDoEvento(l), 0)

  const porTipo = useMemo(() => {
    const contagem: Record<string, { qtd: number; minutos: number }> = {}
    for (const l of presencas) {
      const t = l.tipo || 'Outros'
      contagem[t] = contagem[t] || { qtd: 0, minutos: 0 }
      contagem[t].qtd += 1
      contagem[t].minutos += minutosDoEvento(l)
    }
    return Object.entries(contagem).sort((a, b) => b[1].qtd - a[1].qtd)
  }, [presencas])

  function exportarPDF() {
    if (!funcionario) return

    const doc = new jsPDF()
    const largura = doc.internal.pageSize.getWidth()

    doc.setFont('Helvetica', 'bold')
    doc.setFontSize(18)
    doc.text('Histórico de Treinamentos', 14, 20)

    doc.setFont('Helvetica', 'normal')
    doc.setFontSize(10)
    doc.setTextColor(100, 116, 139)
    doc.text(`Gerado em ${formatarDataHora(new Date().toISOString())}${quemGerou ? ` por ${quemGerou}` : ''}`, 14, 27)

    doc.setTextColor(33, 43, 54)
    doc.setFontSize(11)
    const dados = [
      ['Funcionário', funcionario.nome],
      ['Matrícula', funcionario.matricula || 'Não informada'],
      ['Setor', funcionario.setor || 'Não informado'],
      ['Empresa', funcionario.empresa || 'Não informada'],
      ['Filtro', filtroTipo || 'Todos os tipos'],
    ]
    let y = 38
    for (const [rotulo, valor] of dados) {
      doc.setFont('Helvetica', 'bold')
      doc.text(`${rotulo}:`, 14, y)
      doc.setFont('Helvetica', 'normal')
      doc.text(String(valor), 45, y, { maxWidth: largura - 60 })
      y += 6
    }

    doc.setFont('Helvetica', 'bold')
    doc.text(
      `Treinamentos: ${presencas.length}    Carga horária total: ${formatarDuracao(minutosTotais)}    Ausências justificadas: ${ausencias.length}`,
      14,
      y + 4
    )

    autoTable(doc, {
      startY: y + 10,
      head: [['Data', 'Horário', 'Tipo', 'Treinamento / Tema', 'Instrutor', 'Carga', 'Situação']],
      body: filtradas.map((l) => [
        formatarData(l.data),
        horario(l),
        l.tipo || '',
        [l.titulo, l.tema].filter(Boolean).join(' - '),
        nomesResponsaveis(l) || '',
        l.situacao === 'presente' ? formatarDuracao(minutosDoEvento(l)) : '—',
        l.situacao === 'presente' ? 'Presente' : `Ausência justificada${l.motivo ? ` (${l.motivo})` : ''}`,
      ]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [37, 99, 235] },
      columnStyles: { 3: { cellWidth: 50 } },
    })

    // Assinatura de quem confere o documento (auditoria)
    const fim =
      (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 20
    let ySign = fim + 30
    if (ySign > doc.internal.pageSize.getHeight() - 30) {
      doc.addPage()
      ySign = 40
    }

    doc.setDrawColor(100, 116, 139)
    doc.line(14, ySign, 94, ySign)
    doc.line(largura - 94, ySign, largura - 14, ySign)
    doc.setFont('Helvetica', 'normal')
    doc.setFontSize(9)
    doc.text('Funcionário', 14, ySign + 5)
    doc.text('Responsável (RH / EHS)', largura - 94, ySign + 5)

    if (!eAdmin) {
      doc.setFontSize(8)
      doc.setTextColor(100, 116, 139)
      doc.text(
        'Contém apenas os eventos visíveis para o perfil de quem gerou este documento.',
        14,
        ySign + 15
      )
    }

    doc.save(`historico-${funcionario.nome.replace(/\s+/g, '_')}.pdf`)
  }

  return (
    <Protegido papeis={['admin', 'responsavel']}>
      <LayoutAdmin>
        <div className="space-y-6">
          <Link href="/funcionarios" className="text-slate-400 hover:text-white">
            ← Funcionários
          </Link>

          {loading && <div className="text-white">Carregando...</div>}

          {!loading && !funcionario && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 text-slate-300">
              Funcionário não encontrado.
            </div>
          )}

          {!loading && funcionario && (
            <>
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 flex flex-wrap gap-4 items-start">
                <div>
                  <h1 className="text-2xl md:text-3xl font-bold text-white">{funcionario.nome}</h1>
                  <p className="text-slate-400 mt-2">
                    Matrícula {funcionario.matricula || '—'} · {funcionario.setor || 'Sem setor'} ·{' '}
                    {funcionario.empresa || 'Sem empresa'}
                    {funcionario.treinado && <span className="text-green-400"> · ✅ Treinado</span>}
                  </p>
                </div>

                <button
                  onClick={exportarPDF}
                  disabled={filtradas.length === 0}
                  className="ml-auto bg-red-600 hover:bg-red-700 disabled:opacity-50 px-5 py-3 rounded-2xl font-semibold text-white"
                >
                  📄 Exportar PDF
                </button>
              </div>

              {!eAdmin && (
                <p className="text-amber-400 text-sm">
                  Você vê os treinamentos dos eventos que seu perfil enxerga. O histórico completo aparece para o administrador.
                </p>
              )}

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <Cartao titulo="🎓 Treinamentos" valor={presencas.length} />
                <Cartao titulo="⏱️ Carga horária" valor={formatarDuracao(minutosTotais)} />
                <Cartao titulo="📝 Ausências justificadas" valor={ausencias.length} />
                <Cartao
                  titulo="📅 Último"
                  valor={presencas[0] ? formatarData(presencas[0].data) : '—'}
                />
              </div>

              {porTipo.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {porTipo.map(([tipo, v]) => (
                    <span key={tipo} className="bg-slate-800 text-slate-200 rounded-full px-3 py-1 text-sm">
                      {tipo}: <strong>{v.qtd}</strong> ({formatarDuracao(v.minutos)})
                    </span>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-3">
                <select
                  value={filtroTipo}
                  onChange={(e) => setFiltroTipo(e.target.value)}
                  className="bg-slate-800 border border-slate-700 rounded-xl p-3 text-white"
                >
                  <option value="">Todos os tipos</option>
                  {tipos.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="p-3">Data</th>
                      <th className="p-3">Tipo</th>
                      <th className="p-3">Treinamento</th>
                      <th className="p-3">Instrutor</th>
                      <th className="p-3">Carga</th>
                      <th className="p-3">Situação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtradas.map((l) => (
                      <tr key={`${l.evento_id}-${l.situacao}`} className="border-b border-slate-800/60 text-slate-200">
                        <td className="p-3 whitespace-nowrap">
                          {formatarData(l.data)}
                          <span className="block text-xs text-slate-500">{horario(l)}</span>
                        </td>
                        <td className="p-3">{l.tipo}</td>
                        <td className="p-3">
                          <Link href={`/eventos/${l.evento_id}`} className="text-blue-400 hover:underline">
                            {l.titulo}
                          </Link>
                          {l.tema && <span className="block text-xs text-slate-500">{l.tema}</span>}
                        </td>
                        <td className="p-3">{nomesResponsaveis(l) || '—'}</td>
                        <td className="p-3">
                          {l.situacao === 'presente' ? formatarDuracao(minutosDoEvento(l)) : '—'}
                        </td>
                        <td className="p-3">
                          {l.situacao === 'presente' ? (
                            <span className="text-green-400">Presente</span>
                          ) : (
                            <span className="text-amber-400">
                              Ausência justificada
                              {l.motivo && <span className="block text-xs text-slate-400">{l.motivo}</span>}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}

                    {filtradas.length === 0 && (
                      <tr>
                        <td colSpan={6} className="p-6 text-center text-slate-400">
                          Nenhum treinamento registrado.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </LayoutAdmin>
    </Protegido>
  )
}

function Cartao({ titulo, valor }: { titulo: string; valor: string | number }) {
  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
      <p className="text-slate-400 text-sm">{titulo}</p>
      <p className="text-2xl font-bold text-white mt-1">{valor}</p>
    </div>
  )
}
