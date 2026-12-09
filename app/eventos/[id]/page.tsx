'use client'

import LayoutAdmin from '@/app/components/LayoutAdmin'
import Protegido from '@/app/components/Protegido'
import { useEffect, useRef, useState } from 'react'
import { supabase } from '@/app/lib/supabase'
import { buscarTodos } from '@/app/lib/paginacao'
import { celulaCSV } from '@/app/lib/csv'
import { useParams } from 'next/navigation'
import { QRCodeSVG } from 'qrcode.react'
import jsPDF from 'jspdf'
import { Scanner } from '@yudiel/react-qr-scanner'
import AusenciasJustificadas, {
  type Ausencia,
} from '@/app/components/AusenciasJustificadas'
import AssinaturasResponsaveis from '@/app/components/AssinaturasResponsaveis'
import {
  nomesResponsaveis,
  vagasDeAssinatura,
  type Assinatura,
} from '@/app/lib/responsaveis'

import {
  formatarDataHora,
  formatarHora,
} from '@/app/lib/data'

type Evento = {
  id: string
  titulo: string
  tipo: string
  data: string
  hora_inicio?: string
  hora_fim?: string
  instrutor: string
  instrutor_2?: string | null
  codigo: string
  status: string
  exigir_selfie: boolean
}

export default function EventoDetalhe() {
  const params = useParams()

  const [evento, setEvento] = useState<Evento | null>(null)
  const [presencas, setPresencas] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  /* ESTADOS DO MODO SCANNER */
  const [modoScanner, setModoScanner] = useState(false)
  // Trava imediata contra leitura dupla: um estado do React só muda no
  // próximo render, e o leitor pode disparar duas vezes antes disso.
  const travaScan = useRef(false)
  const ultimaLeitura = useRef({ texto: '', quando: 0 })
  // Evento atual para o aviso de "internet voltou" (registrado uma vez só)
  const eventoRef = useRef<Evento | null>(null)
  const [feedbackScan, setFeedbackScan] = useState('')
  const [filaOfflineContagem, setFilaOfflineContagem] = useState(0)

  /* AUSÊNCIAS JUSTIFICADAS (usadas nas exportações) */
  const [ausencias, setAusencias] = useState<Ausencia[]>([])

  /* ASSINATURAS DOS RESPONSÁVEIS (usadas no PDF e no CSV) */
  const [assinaturas, setAssinaturas] = useState<Assinatura[]>([])

  /* REABRIR EVENTO (alterar data e horário) */
  const [reabrindo, setReabrindo] = useState(false)
  const [novaData, setNovaData] = useState('')
  const [novoInicio, setNovoInicio] = useState('')
  const [novoFim, setNovoFim] = useState('')
  const [salvandoHorario, setSalvandoHorario] = useState(false)

  /* FILTROS */
  const [filtroEmpresa, setFiltroEmpresa] = useState('')

  /* LISTA AO VIVO */
  const [aoVivo, setAoVivo] = useState(false)
  // ids que acabaram de chegar, destacados por alguns segundos
  const [recentes, setRecentes] = useState<string[]>([])
  // Presenças que chegaram na tela sem vir de uma busca completa (ao vivo
  // ou pelo scanner). Uma busca que começou antes delas não as traz, então
  // ao trocar a lista elas são mantidas (senão sumiriam da tela).
  const chegadasNaTela = useRef(new Set<string>())

  // Troca a lista pela do banco sem perder quem chegou durante a busca
  function aplicarListaDoBanco(lista: { id: string }[]) {
    setPresencas((anteriores) => {
      const doBanco = new Set(lista.map((p) => p.id))
      const chegaram = anteriores.filter(
        (p) => chegadasNaTela.current.has(p.id) && !doBanco.has(p.id)
      )
      return [...chegaram, ...lista]
    })
  }

  // Check-ins feitos pelo celular de cada pessoa (QR) aparecem aqui na
  // hora, sem recarregar a página. O banco só envia presenças de eventos
  // que quem está logado pode ver.
  useEffect(() => {
    const id = params.id as string
    if (!id) return

    let jaConectou = false

    const canal = supabase
      .channel(`presencas-evento-${id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'presencas', filter: `evento_id=eq.${id}` },
        (payload) => {
          const nova = payload.new as { id: string }
          chegadasNaTela.current.add(nova.id)
          setPresencas((anteriores) =>
            anteriores.some((p) => p.id === nova.id) ? anteriores : [nova, ...anteriores]
          )
          setRecentes((r) => [...r, nova.id])
          setTimeout(() => setRecentes((r) => r.filter((x) => x !== nova.id)), 6000)
        }
      )
      .on(
        'postgres_changes',
        // Exclusões não aceitam filtro por evento: remove pelo id
        { event: 'DELETE', schema: 'public', table: 'presencas' },
        (payload) => {
          const apagada = payload.old as { id?: string }
          if (apagada?.id) {
            chegadasNaTela.current.delete(apagada.id)
            setPresencas((anteriores) => anteriores.filter((p) => p.id !== apagada.id))
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setAoVivo(true)
          // Reconectou (ex.: celular ficou sem sinal): busca o que chegou
          // enquanto estava desconectado
          if (jaConectou) recarregarPresencas(id)
          jaConectou = true
        } else {
          setAoVivo(false)
        }
      })

    return () => {
      supabase.removeChannel(canal)
    }
    // recarregarPresencas só usa o id recebido e funções de estado
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.id])

  async function recarregarPresencas(eventoId: string) {
    const { data: lista, error } = await buscarTodos((de, ate) =>
      supabase
        .from('presencas')
        .select('*')
        .eq('evento_id', eventoId)
        .order('data_hora', { ascending: false })
        .order('id')
        .range(de, ate)
    )

    if (!error) aplicarListaDoBanco(lista || [])
  }

  useEffect(() => {
    carregar()

    const sincronizarAoVoltarInternet = () => sincronizarFilaOffline()
    window.addEventListener('online', sincronizarAoVoltarInternet)
    
    atualizarContagemOffline()

    return () => {
      window.removeEventListener('online', sincronizarAoVoltarInternet)
    }
  }, [])

  async function carregar() {
    const id = params.id as string
    if (!id) return

    const { data, error } = await supabase
      .from('eventos')
      .select('*')
      .eq('id', id)
      .single()

    if (error) {
      console.log(error)
      alert('Erro ao buscar evento')
      setLoading(false)
      return
    }

    setEvento(data)
    eventoRef.current = data

    // Busca paginada: o Supabase corta em 1.000 linhas por consulta
    const { data: lista } = await buscarTodos((de, ate) =>
      supabase
        .from('presencas')
        .select('*')
        .eq('evento_id', data.id)
        .order('data_hora', { ascending: false })
        .order('id')
        .range(de, ate)
    )

    aplicarListaDoBanco(lista || [])
    setLoading(false)
  }

  /* REABRIR EVENTO: abre o formulário já preenchido com os valores atuais */
  function abrirReabertura() {
    if (!evento) return
    setNovaData(evento.data || '')
    setNovoInicio((evento.hora_inicio || '').slice(0, 5))
    setNovoFim((evento.hora_fim || '').slice(0, 5))
    setReabrindo(true)
  }

  async function salvarReabertura() {
    if (!evento || salvandoHorario) return

    if (!novaData || !novoInicio || !novoFim) {
      alert('Informe a data, a hora de início e a hora de término.')
      return
    }

    // Horas no formato HH:MM comparam corretamente como texto
    if (novoFim <= novoInicio) {
      alert('A hora de término precisa ser depois da hora de início.')
      return
    }

    setSalvandoHorario(true)

    // A permissão (admin, quem criou ou responsável do setor) é conferida
    // pelo banco, que só altera data, horário e status.
    const { error } = await supabase.rpc('reabrir_evento', {
      p_evento_id: evento.id,
      p_data: novaData,
      p_hora_inicio: novoInicio,
      p_hora_fim: novoFim,
    })

    setSalvandoHorario(false)

    if (error) {
      console.error('Erro ao reabrir evento:', error)
      alert(error.message || 'Não foi possível alterar o evento.')
      return
    }

    setReabrindo(false)
    await carregar()
    alert('✅ Data e horário do evento atualizados.')
  }

  /* VERIFICA O STATUS REAL DO EVENTO ANTES DE REGISTRAR PRESENÇA */
  async function verificarEventoAberto(id = evento?.id): Promise<boolean> {
    if (!id) return false

    if (!navigator.onLine) return false

    const { data, error } = await supabase
      .from('eventos')
      .select('status')
      .eq('id', id)
      .single()

    if (error || !data) {
      console.error('Erro ao verificar status do evento:', error)
      return false
    }

    setEvento((anterior) =>
      anterior ? { ...anterior, status: data.status } : anterior
    )

    return String(data.status || '').trim().toUpperCase() === 'ABERTO'
  }

  /* PASSO 1: GERADOR DE SONS NATIVOS */
  function emitirBip(tipo: 'sucesso' | 'aviso' | 'erro') {
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)()
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.connect(gain)
      gain.connect(ctx.destination)

      if (tipo === 'sucesso') {
        osc.frequency.setValueAtTime(880, ctx.currentTime)
        gain.gain.setValueAtTime(0.1, ctx.currentTime)
        osc.start()
        osc.stop(ctx.currentTime + 0.1)
      } else if (tipo === 'aviso') {
        osc.frequency.setValueAtTime(440, ctx.currentTime)
        gain.gain.setValueAtTime(0.1, ctx.currentTime)
        osc.start()
        osc.stop(ctx.currentTime + 0.2)
      } else {
        osc.frequency.setValueAtTime(150, ctx.currentTime)
        gain.gain.setValueAtTime(0.1, ctx.currentTime)
        osc.start()
        osc.stop(ctx.currentTime + 0.3)
      }
    } catch (e) {
      console.log('Áudio não suportado ou bloqueado pelo navegador', e)
    }
  }

  /* PASSO 2: CONTROLE DO COFRE OFFLINE (LocalStorage) */
  function obterFilaOffline(): any[] {
    if (typeof window === 'undefined') return []
    const dados = localStorage.getItem(`offline_event_${params.id}`)
    return dados ? JSON.parse(dados) : []
  }

  function atualizarContagemOffline() {
    setFilaOfflineContagem(obterFilaOffline().length)
  }

  // Fila deixada por versões antigas do app neste aparelho. O app não grava
  // mais presenças offline; isto só envia o que ficou guardado.
  async function sincronizarFilaOffline() {
    const eventoAtual = eventoRef.current
    if (!navigator.onLine || !eventoAtual) return

    const fila = obterFilaOffline()
    if (fila.length === 0) return

    const eventoAberto = await verificarEventoAberto(eventoAtual.id)
    if (!eventoAberto) {
      alert('Sincronização bloqueada: o evento não está aberto para registro de presença. Os registros continuam guardados neste dispositivo.')
      return
    }
    
    // Um por um: antes, um único registro repetido (erro 23505) fazia o
    // lote inteiro falhar em silêncio e a fila ficava presa para sempre.
    const restantes: typeof fila = []
    for (const item of fila) {
      const { error } = await supabase.from('presencas').insert([item])
      if (error && error.code !== '23505') restantes.push(item)
    }

    if (restantes.length > 0) {
      localStorage.setItem(`offline_event_${eventoAtual.id}`, JSON.stringify(restantes))
    } else {
      localStorage.removeItem(`offline_event_${eventoAtual.id}`)
    }

    atualizarContagemOffline()
    carregar()
    alert(
      restantes.length > 0
        ? `Sincronizadas ${fila.length - restantes.length} presenças. ${restantes.length} não puderam ser enviadas; tente de novo.`
        : 'Presenças offline sincronizadas com o servidor!'
    )
  }

  /* LÓGICA DO MODO SCANNER SUPORTANDO FUNCIONÁRIOS E TERCEIROS FIXOS */
  async function onScanCracha(texto: string) {
    if (travaScan.current) return

    // Ignora o mesmo crachá lido de novo nos próximos 3 segundos
    const agora = Date.now()
    if (
      texto === ultimaLeitura.current.texto &&
      agora - ultimaLeitura.current.quando < 3000
    ) {
      return
    }
    ultimaLeitura.current = { texto, quando: agora }

    travaScan.current = true

    // Libera o leitor depois de mostrar a mensagem
    const liberar = (ms: number) =>
      setTimeout(() => {
        travaScan.current = false
        setFeedbackScan('')
      }, ms)

    // Sem internet não dá para confirmar o evento nem gravar a presença.
    // Antes aparecia "evento não está aberto", o que confundia.
    if (!navigator.onLine) {
      emitirBip('erro')
      setFeedbackScan('📵 Sem internet. Conecte o aparelho e leia o crachá de novo.')
      liberar(3000)
      return
    }

    try {
      // 1. Confere se o evento está aberto
      const eventoAberto = await verificarEventoAberto()
      if (!eventoAberto) {
        emitirBip('erro')
        setFeedbackScan('❌ Presença bloqueada! O evento não está aberto para registro.')
        liberar(3000)
        return
      }

      // 2. Parse do QR Code
      const dados = JSON.parse(texto)

      if (!dados.nome || String(dados.nome).trim() === '') {
        throw new Error('Nome inválido no QR Code')
      }

      const nomeLimpo = String(dados.nome).trim()
      const matriculaLimpa = dados.matricula ? String(dados.matricula).trim() : null
      const empresaLimpa = dados.empresa ? String(dados.empresa).trim() : 'Outros'

      // 3. Verificação Inteligente de Duplicidade
      // Se tiver matrícula (Funcionário): checa por matrícula
      // Se não tiver matrícula (Terceiro): checa por Nome + Empresa
      const jaNaTela = presencas.find((p) => {
        if (matriculaLimpa && p.matricula) {
          return String(p.matricula) === matriculaLimpa
        }
        return p.nome?.trim().toLowerCase() === nomeLimpo.toLowerCase() && p.empresa === empresaLimpa
      })

      const jaNoOffline = obterFilaOffline().find((p) => {
        if (matriculaLimpa && p.matricula) {
          return String(p.matricula) === matriculaLimpa
        }
        return p.nome?.trim().toLowerCase() === nomeLimpo.toLowerCase() && p.empresa === empresaLimpa
      })

      if (jaNaTela || jaNoOffline) {
        emitirBip('aviso')
        setFeedbackScan(`⚠️ ${nomeLimpo} já foi registrado!`)
        liberar(2000)
        return
      }

      // 4. Monta objeto de presença flexível
      const novaPresenca = {
        evento_id: evento?.id,
        nome: nomeLimpo,
        matricula: matriculaLimpa,
        setor: dados.setor ? String(dados.setor).trim() : 'Terceiro',
        empresa: empresaLimpa,
        centro_custo: dados.centro_custo ? String(dados.centro_custo).trim() : '',
        // a hora é carimbada pelo banco, não pelo relógio do aparelho
        foto_url: null,
      }

      // .select(): devolve a linha gravada para acrescentar só ela à lista.
      // Antes cada crachá lido baixava a lista inteira de novo (numa
      // integração com 300 pessoas, 300 linhas a cada leitura).
      const { data: inserida, error } = await supabase
        .from('presencas')
        .insert([novaPresenca])
        .select()
        .single()

      // 23505 = o banco recusou por já existir presença dessa pessoa neste
      // evento (ex.: registrada por outro aparelho ou pelo check-in público)
      if (error?.code === '23505') {
        emitirBip('aviso')
        setFeedbackScan(`⚠️ ${nomeLimpo} já foi registrado!`)
        if (evento?.id) recarregarPresencas(evento.id)
        liberar(2000)
        return
      }

      if (error) throw error

      emitirBip('sucesso')
      setFeedbackScan(`✅ ${nomeLimpo} registrado!`)
      // A lista ao vivo pode ter trazido a mesma presença antes
      if (inserida) {
        chegadasNaTela.current.add(inserida.id)
        setPresencas((anteriores) =>
          anteriores.some((p) => p.id === inserida.id) ? anteriores : [inserida, ...anteriores]
        )
      }

    } catch (err) {
      emitirBip('erro')

      // Diferencia QR Code ruim de falha ao gravar no banco
      const qrInvalido =
        err instanceof SyntaxError ||
        (err instanceof Error && err.message === 'Nome inválido no QR Code')

      if (qrInvalido) {
        setFeedbackScan(`❌ Erro: QR Code inválido ou incorreto.`)
      } else {
        console.error('Erro ao registrar presença pelo scanner:', err)
        setFeedbackScan('❌ Não foi possível registrar. Tente novamente.')
      }
    }

    liberar(2000)
  }

  /* FILTRO */
  // O filtro de "tipo" foi removido: ele comparava o tipo do evento (que é
  // um só) e, com outro tipo escolhido, esvaziava a lista e as exportações.
  // "Outros" agora pega qualquer empresa que não seja BBA ou BEC (antes só
  // quem tinha digitado literalmente "Outros").
  const presencasFiltradas = presencas.filter((p) => {
    if (!filtroEmpresa) return true
    if (filtroEmpresa === 'Outros') return p.empresa !== 'BBA' && p.empresa !== 'BEC'
    return p.empresa === filtroEmpresa
  })

  function exportarCSV() {
    if (!evento) return
    try {
      let csvContent = "\uFEFF";
      csvContent += `NOME DO EVENTO:;${celulaCSV(evento.titulo)}\n`;
      csvContent += `TIPO DE EVENTO:;${celulaCSV(evento.tipo)}\n`;
      csvContent += `INSTRUTOR / RESPONSÁVEL:;${celulaCSV(nomesResponsaveis(evento))}\n`;
      csvContent += `DATA DO EVENTO:;${evento.data}\n`;
      csvContent += `TOTAL DE PARTICIPANTES:;${presencasFiltradas.length}\n\n`;
      
      const cabecalhoColunas = ['Nome', 'Matrícula', 'Setor', 'Centro de Custo', 'Empresa', 'Data/Hora'];
      csvContent += cabecalhoColunas.join(';') + '\n';
      
      presencasFiltradas.forEach((p) => {
        const linha = [
          p.nome || '', p.matricula || 'N/A', p.setor || '', p.centro_custo || '', p.empresa || '',
          p.data_hora ? formatarDataHora(p.data_hora) : '',
        ];
        csvContent += linha.map(celulaCSV).join(';') + '\n';
      });

      // Ausências justificadas, em bloco separado das presenças
      if (ausencias.length > 0) {
        csvContent += `\nAUSÊNCIAS JUSTIFICADAS:;${ausencias.length}\n`;
        csvContent += ['Nome', 'Matrícula', 'Setor', 'Empresa', 'Motivo', 'Observação'].join(';') + '\n';

        ausencias.forEach((a) => {
          const linha = [
            a.nome || '', a.matricula || 'N/A', a.setor || '', a.empresa || '',
            a.motivo || '', a.observacao || '',
          ];
          csvContent += linha.map(celulaCSV).join(';') + '\n';
        });
      }

      // Situação das assinaturas dos responsáveis
      csvContent += `\nASSINATURAS DOS RESPONSÁVEIS\n`;
      csvContent += ['Responsável', 'Situação'].join(';') + '\n';
      vagasDeAssinatura(evento, assinaturas).forEach((v) => {
        const situacao = v.assinatura
          ? `Assinado em ${formatarDataHora(v.assinatura.assinado_em)}` +
            (v.assinatura.assinado_por_nome
              ? ` (registrada por ${v.assinatura.assinado_por_nome})`
              : '')
          : 'Pendente';
        csvContent += [v.nome || 'Não informado', situacao]
          .map(celulaCSV).join(';') + '\n';
      });

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.setAttribute('download', `presencas-${evento.titulo.replace(/\s+/g, '_')}.csv`)
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
    } catch (err) {
      alert('Erro ao exportar CSV')
    }
  }

  async function exportarPDF() {
    if (!evento) return
    try {
      const autoTable = (await import('jspdf-autotable')).default
      const doc = new jsPDF()
      
      doc.setFont('Helvetica', 'bold')
      doc.setFontSize(18)
      doc.setTextColor(33, 43, 54)

      const linhasTitulo = doc.splitTextToSize(`Relatório - ${evento.titulo}`, 180)
      doc.text(linhasTitulo, 14, 20)

      let espacamentoY = 20 + (linhasTitulo.length * 7) + 5

      doc.setFont('Helvetica', 'normal')
      doc.setFontSize(11)
      doc.setTextColor(100, 116, 139)
      
      doc.text(`Tipo: ${evento.tipo}`, 14, espacamentoY)
      espacamentoY += 8
      doc.text(`Instrutor: ${nomesResponsaveis(evento)}`, 14, espacamentoY)
      espacamentoY += 8
      doc.text(`Data: ${evento.data}`, 14, espacamentoY)
      espacamentoY += 12

      autoTable(doc, {
        startY: espacamentoY,
        head: [['Nome', 'Matrícula', 'Setor', 'Empresa', 'Hora']],
        body: presencasFiltradas.map((p) => [
          p.nome || '', p.matricula || 'N/A', p.setor || '', p.empresa || '',
          p.data_hora ? formatarHora(p.data_hora) : '',
        ]),
        theme: 'grid',
        headStyles: { fillColor: [37, 99, 235] }
      })

      // Ausências justificadas, em tabela separada das presenças
      if (ausencias.length > 0) {
        const fimDaTabela =
          (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? espacamentoY

        doc.setFont('Helvetica', 'bold')
        doc.setFontSize(12)
        doc.setTextColor(33, 43, 54)
        doc.text(`Ausências justificadas (${ausencias.length})`, 14, fimDaTabela + 12)

        autoTable(doc, {
          startY: fimDaTabela + 16,
          head: [['Nome', 'Matrícula', 'Setor', 'Empresa', 'Motivo', 'Observação']],
          body: ausencias.map((a) => [
            a.nome || '', a.matricula || 'N/A', a.setor || '', a.empresa || '',
            a.motivo || '', a.observacao || '',
          ]),
          theme: 'grid',
          headStyles: { fillColor: [217, 119, 6] }
        })
      }

      // Assinaturas dos responsáveis, no fim da lista
      const vagas = vagasDeAssinatura(evento, assinaturas)
      const alturaPagina = doc.internal.pageSize.getHeight()
      let y =
        ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? espacamentoY) + 14

      // O bloco precisa de uns 50 mm; se não couber, vai para a próxima página
      if (y + 50 > alturaPagina - 10) {
        doc.addPage()
        y = 20
      }

      doc.setFont('Helvetica', 'bold')
      doc.setFontSize(12)
      doc.setTextColor(33, 43, 54)
      doc.text('Assinatura dos responsáveis', 14, y)
      y += 6

      const larguraBloco = 85
      vagas.forEach((v, indice) => {
        const x = 14 + indice * (larguraBloco + 12)
        const alturaImagem = (larguraBloco * 220) / 700

        if (v.assinatura) {
          try {
            doc.addImage(v.assinatura.imagem, 'PNG', x, y, larguraBloco, alturaImagem)
          } catch (erroImagem) {
            console.error('Erro ao colocar assinatura no PDF:', erroImagem)
          }
        }

        const linhaY = y + alturaImagem + 2
        doc.setDrawColor(100, 116, 139)
        doc.line(x, linhaY, x + larguraBloco, linhaY)

        doc.setFont('Helvetica', 'bold')
        doc.setFontSize(10)
        doc.setTextColor(33, 43, 54)
        doc.text(v.nome || 'Nome não informado', x, linhaY + 5, { maxWidth: larguraBloco })

        doc.setFont('Helvetica', 'normal')
        doc.setFontSize(9)
        doc.setTextColor(100, 116, 139)
        doc.text(
          v.assinatura
            ? `Assinado em ${formatarDataHora(v.assinatura.assinado_em)}`
            : 'Assinatura pendente',
          x,
          linhaY + 10
        )

        // Quem estava logado no aparelho na hora da assinatura (pode ser
        // diferente do responsável, se outra pessoa passou o celular)
        if (v.assinatura?.assinado_por_nome) {
          doc.setFontSize(8)
          doc.text(
            `Registrada no sistema por: ${v.assinatura.assinado_por_nome}`,
            x,
            linhaY + 14,
            { maxWidth: larguraBloco }
          )
        }
      })

      doc.save(`relatorio-${evento.titulo.replace(/\s+/g, '_')}.pdf`)
    } catch (err) {
      alert('Erro ao gerar PDF')
    }
  }

  function copiarLink() {
    if (!evento) return
    navigator.clipboard.writeText(linkPresenca)
    alert('Link copiado!')
  }

  // Dentro do Protegido: quem não está logado é levado para o login
  if (loading) {
    return (
      <Protegido>
        <div className="p-5 text-white">Carregando...</div>
      </Protegido>
    )
  }

  if (!evento) {
    return (
      <Protegido>
        <div className="p-5 text-white">Evento não encontrado</div>
      </Protegido>
    )
  }

  const linkPresenca = `https://treinacheck.vercel.app/presenca/${evento.codigo}`

  return (
    <Protegido>
      <LayoutAdmin>
        <div className="space-y-6 p-2 sm:p-0">
          
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-3xl sm:text-4xl font-bold text-white break-words">🎯 {evento.titulo}</h1>
              <p className="text-sm text-slate-400 mt-2">Central completa do evento</p>
            </div>
            
            {filaOfflineContagem > 0 && (
              <button 
                onClick={sincronizarFilaOffline}
                className="bg-amber-600 animate-pulse px-4 py-2 rounded-2xl font-bold text-sm text-white"
              >
                ⚠️ {filaOfflineContagem} registros offline. Clique para Sincronizar
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            <div className="xl:col-span-2 space-y-6">
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-8 shadow-2xl">
                <h2 className="text-xl font-bold mb-4 text-white">📋 Informações</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Info titulo="📚 Tipo" valor={evento.tipo} />
                  <Info titulo="📅 Data" valor={evento.data} />
                  <Info
                    titulo="⏰ Horário"
                    valor={`${(evento.hora_inicio || '').slice(0, 5)} às ${(evento.hora_fim || '').slice(0, 5)}`}
                  />
                  <Info titulo="👨‍🏫 Instrutor" valor={nomesResponsaveis(evento)} />
                  <Info titulo="👥 Participantes" valor={presencasFiltradas.length} />
                  <Info titulo="📸 Selfie" valor={evento.exigir_selfie ? 'Obrigatória' : 'Opcional'} />
                </div>

                {/* REABRIR EVENTO */}
                {!reabrindo ? (
                  <button
                    onClick={abrirReabertura}
                    className="mt-4 bg-amber-600 px-4 py-3 rounded-2xl font-bold text-sm text-white w-full sm:w-auto"
                  >
                    🔓 Reabrir / alterar data e horário
                  </button>
                ) : (
                  <div className="mt-4 bg-slate-800 border border-slate-700 rounded-2xl p-4 space-y-3">
                    <p className="text-sm text-slate-300">
                      Ajuste a data e o horário. O evento volta a aceitar presenças dentro do novo período.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <label className="text-xs text-slate-400">
                        Data
                        <input
                          type="date"
                          value={novaData}
                          onChange={(e) => setNovaData(e.target.value)}
                          className="mt-1 w-full bg-slate-900 border border-slate-700 rounded-xl p-3 text-white text-sm"
                        />
                      </label>
                      <label className="text-xs text-slate-400">
                        Início
                        <input
                          type="time"
                          value={novoInicio}
                          onChange={(e) => setNovoInicio(e.target.value)}
                          className="mt-1 w-full bg-slate-900 border border-slate-700 rounded-xl p-3 text-white text-sm"
                        />
                      </label>
                      <label className="text-xs text-slate-400">
                        Término
                        <input
                          type="time"
                          value={novoFim}
                          onChange={(e) => setNovoFim(e.target.value)}
                          className="mt-1 w-full bg-slate-900 border border-slate-700 rounded-xl p-3 text-white text-sm"
                        />
                      </label>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <button
                        onClick={salvarReabertura}
                        disabled={salvandoHorario}
                        className="bg-green-600 disabled:opacity-60 px-4 py-3 rounded-2xl font-bold text-sm text-white"
                      >
                        {salvandoHorario ? 'Salvando...' : 'Salvar'}
                      </button>
                      <button
                        onClick={() => setReabrindo(false)}
                        disabled={salvandoHorario}
                        className="bg-slate-700 px-4 py-3 rounded-2xl font-bold text-sm text-white"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* MODO SCANNER */}
              <div className="bg-slate-900 border border-blue-900/50 rounded-3xl p-5 sm:p-8 shadow-2xl">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">📸 Modo Scanner (Crachás)</h2>
                  <button
                    onClick={() => setModoScanner(!modoScanner)}
                    className={`px-4 py-3 rounded-2xl font-bold w-full sm:w-auto text-center ${
                      modoScanner ? 'bg-red-600 text-white' : 'bg-blue-600 text-white'
                    }`}
                  >
                    {modoScanner ? 'Fechar Câmera' : 'Abrir Câmera'}
                  </button>
                </div>

                {modoScanner ? (
                  <div className="space-y-4 flex flex-col items-center">
                    <div className="w-full max-w-[260px] sm:max-w-sm rounded-3xl overflow-hidden border-4 border-blue-600/50 relative">
                      <Scanner 
                        onScan={(result) => { if (result && result.length > 0) onScanCracha(result[0].rawValue) }} 
                        formats={['qr_code']}
                      />
                      {feedbackScan && (
                        <div className="absolute inset-0 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm z-10">
                          <div className={`p-4 rounded-xl font-bold text-center text-sm ${
                            feedbackScan.includes('✅') ? 'bg-green-500 text-white' : feedbackScan.includes('⚠️') ? 'bg-amber-500 text-black' : 'bg-red-500 text-white'
                          }`}>
                            {feedbackScan}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-slate-500 text-center sm:text-left">
                    Use a câmera para registrar presenças com bipe sonoro. Precisa de internet.
                  </p>
                )}
              </div>
            </div>

            {/* QR CODE EVENTO */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-8 shadow-2xl flex flex-col items-center">
              <h2 className="text-xl font-bold mb-2 text-white">📲 QR Code do Evento</h2>
              <div className="bg-white p-3 rounded-3xl my-4">
                <QRCodeSVG value={linkPresenca} size={180} />
              </div>
              <div className="w-full flex flex-col gap-2">
                <button onClick={copiarLink} className="bg-blue-600 py-3 rounded-2xl font-semibold w-full text-white text-sm">Copiar Link</button>
                <button onClick={exportarCSV} className="bg-green-600 py-3 rounded-2xl font-semibold w-full text-white text-sm">Exportar CSV</button>
                <button onClick={exportarPDF} className="bg-red-600 py-3 rounded-2xl font-semibold w-full text-white text-sm">Exportar PDF</button>
              </div>
            </div>
          </div>

          {/* AUSÊNCIAS JUSTIFICADAS */}
          <AusenciasJustificadas
            eventoId={evento.id}
            presencas={presencas}
            onChange={setAusencias}
          />

          {/* ASSINATURAS DOS RESPONSÁVEIS */}
          <AssinaturasResponsaveis evento={evento} onChange={setAssinaturas} />

          {/* FILTROS E LISTA DE PRESENÇA */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-2xl">
            <h2 className="text-xl font-bold mb-4 text-white">🔎 Filtros</h2>
            <div className="grid grid-cols-1 gap-3">
              <select value={filtroEmpresa} onChange={(e) => setFiltroEmpresa(e.target.value)} className="bg-slate-800 border border-slate-700 rounded-xl p-3 text-white text-sm">
                <option value="">Todas empresas</option>
                <option value="BBA">BBA</option>
                <option value="BEC">BEC</option>
                <option value="Outros">Outros</option>
              </select>
              {filtroEmpresa && (
                <p className="text-amber-400 text-sm">
                  ⚠️ Filtro ativo: a lista, o total e as exportações (PDF/CSV) mostram só {filtroEmpresa}.
                </p>
              )}
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-2xl">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-white">👥 Lista de Presença ({presencasFiltradas.length})</h2>
              <span
                className={`text-xs px-3 py-1 rounded-full ${aoVivo ? 'bg-green-900/60 text-green-300' : 'bg-slate-800 text-slate-400'}`}
                title={aoVivo ? 'Novos check-ins aparecem sozinhos' : 'Reconectando; recarregue se demorar'}
              >
                {aoVivo ? '● Ao vivo' : '○ Reconectando...'}
              </span>
            </div>
            <div className="space-y-3">
              {presencasFiltradas.map((p) => (
                <div
                  key={p.id}
                  className={`rounded-2xl p-4 flex flex-col gap-2 transition-colors duration-700 ${recentes.includes(p.id) ? 'bg-green-900/50 ring-1 ring-green-500' : 'bg-slate-800'}`}
                >
                  <h3 className="text-lg font-bold text-white">{p.nome}</h3>
                  <div className="grid grid-cols-3 gap-2">
                    <MiniInfo titulo="Setor" valor={p.setor} />
                    <MiniInfo titulo="Empresa" valor={p.empresa} />
                    <MiniInfo titulo="Hora" valor={formatarHora(p.data_hora)} />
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

function Info({ titulo, valor }: any) {
  return (
    <div className="bg-slate-800 p-4 rounded-2xl">
      <p className="text-slate-400 text-xs">{titulo}</p>
      <strong className="text-base text-white block truncate">{valor}</strong>
    </div>
  )
}

function MiniInfo({ titulo, valor }: any) {
  return (
    <div className="bg-slate-900 p-2 rounded-xl">
      <p className="text-slate-500 text-[10px] uppercase font-bold">{titulo}</p>
      <strong className="text-white text-xs block truncate">{valor}</strong>
    </div>
  )
}