'use client'

import { useEffect, useRef, useState } from 'react'
import { supabase } from '@/app/lib/supabase'
import { formatarDataHora } from '@/app/lib/data'
import {
  vagasDeAssinatura,
  type Assinatura,
  type VagaAssinatura,
} from '@/app/lib/responsaveis'

/* Tamanho interno do quadro de assinatura (a imagem salva tem este tamanho) */
const LARGURA = 700
const ALTURA = 220

/*
 * Bloco "Assinaturas dos responsáveis" da tela do evento.
 * Quem pode assinar é decidido pelo banco (admin, quem criou o evento ou
 * responsável do mesmo setor); apagar uma assinatura é só para admin.
 */
export default function AssinaturasResponsaveis({
  evento,
  onChange,
}: {
  evento: { id: string; instrutor?: string | null; instrutor_2?: string | null }
  onChange?: (lista: Assinatura[]) => void
}) {
  const [assinaturas, setAssinaturas] = useState<Assinatura[]>([])
  const [indisponivel, setIndisponivel] = useState(false)
  const [eAdmin, setEAdmin] = useState(false)

  // Qual posição está sendo assinada agora (1 ou 2)
  const [assinando, setAssinando] = useState<1 | 2 | null>(null)
  const [nomeSegundo, setNomeSegundo] = useState('')
  const [incluindoSegundo, setIncluindoSegundo] = useState(false)

  const [versao, setVersao] = useState(0)
  const recarregar = () => setVersao((v) => v + 1)

  useEffect(() => {
    let cancelado = false

    async function carregar() {
      const { data, error } = await supabase
        .from('assinaturas_evento')
        .select('*')
        .eq('evento_id', evento.id)
        .order('ordem')

      if (cancelado) return

      if (error) {
        // Tabela ainda não criada no banco: o resto da tela segue normal
        console.error('Erro ao buscar assinaturas:', error)
        setIndisponivel(true)
        onChange?.([])
        return
      }

      setIndisponivel(false)
      setAssinaturas(data || [])
      onChange?.(data || [])
    }

    carregar()

    return () => {
      cancelado = true
    }
  }, [evento.id, versao, onChange])

  useEffect(() => {
    async function verificarAdmin() {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) return

      const { data } = await supabase
        .from('perfis')
        .select('role')
        .eq('id', user.id)
        .single()

      setEAdmin(String(data?.role || '').toLowerCase().includes('admin'))
    }

    verificarAdmin()
  }, [])

  const vagas = vagasDeAssinatura(evento, assinaturas)
  const temSegunda = vagas.some((v) => v.ordem === 2)

  async function apagar(vaga: VagaAssinatura) {
    if (!vaga.assinatura) return

    if (!confirm(`Apagar a assinatura de ${vaga.nome}? Será preciso assinar de novo.`)) {
      return
    }

    const { data, error } = await supabase
      .from('assinaturas_evento')
      .delete()
      .eq('id', vaga.assinatura.id)
      .select('id')

    if (error || !data || data.length === 0) {
      if (error) console.error('Erro ao apagar assinatura:', error)
      alert('Só administradores podem apagar uma assinatura.')
      return
    }

    recarregar()
  }

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-8 shadow-2xl">
      <h2 className="text-xl font-bold mb-1 text-white">✍️ Assinaturas dos responsáveis</h2>
      <p className="text-sm text-slate-400 mb-4">
        O responsável assina para comprovar que conduziu o evento. A assinatura
        sai no PDF da lista.
      </p>

      {indisponivel ? (
        <p className="text-sm text-amber-400">
          As assinaturas ainda não estão disponíveis (falta atualizar o banco de dados).
        </p>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {vagas.map((vaga) => (
              <div key={vaga.ordem} className="bg-slate-800 rounded-2xl p-4 space-y-3">
                <div>
                  <p className="text-slate-400 text-xs">
                    {vaga.ordem === 1 ? 'Responsável' : 'Segundo responsável'}
                  </p>
                  <strong className="text-white block truncate">
                    {vaga.nome || 'Nome não informado'}
                  </strong>
                </div>

                {vaga.assinatura ? (
                  <>
                    <div className="bg-white rounded-xl p-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={vaga.assinatura.imagem}
                        alt={`Assinatura de ${vaga.nome}`}
                        className="w-full h-24 object-contain"
                      />
                    </div>
                    <p className="text-xs text-green-400">
                      ✅ Assinado em {formatarDataHora(vaga.assinatura.assinado_em)}
                      {vaga.assinatura.assinado_por_nome && (
                        <span className="block text-slate-400">
                          Registrada por {vaga.assinatura.assinado_por_nome}
                        </span>
                      )}
                    </p>
                    {eAdmin && (
                      <button
                        onClick={() => apagar(vaga)}
                        className="text-xs text-red-400 underline"
                      >
                        Apagar assinatura (admin)
                      </button>
                    )}
                  </>
                ) : assinando === vaga.ordem ? null : (
                  <button
                    onClick={() => setAssinando(vaga.ordem)}
                    disabled={!vaga.nome}
                    className="bg-blue-600 disabled:opacity-50 px-4 py-3 rounded-2xl font-bold text-sm text-white w-full"
                  >
                    ✍️ Assinar
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Evento antigo ou criado sem o segundo responsável */}
          {!temSegunda && assinando === null && (
            incluindoSegundo ? (
              <div className="bg-slate-800 rounded-2xl p-4 space-y-3">
                <label className="text-xs text-slate-400 block">
                  Nome do segundo responsável
                  <input
                    value={nomeSegundo}
                    onChange={(e) => setNomeSegundo(e.target.value)}
                    className="mt-1 w-full bg-slate-900 border border-slate-700 rounded-xl p-3 text-white text-sm"
                  />
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    onClick={() => {
                      if (!nomeSegundo.trim()) {
                        alert('Informe o nome do segundo responsável.')
                        return
                      }
                      setAssinando(2)
                    }}
                    className="bg-blue-600 px-4 py-3 rounded-2xl font-bold text-sm text-white"
                  >
                    Continuar para a assinatura
                  </button>
                  <button
                    onClick={() => {
                      setIncluindoSegundo(false)
                      setNomeSegundo('')
                    }}
                    className="bg-slate-700 px-4 py-3 rounded-2xl font-bold text-sm text-white"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setIncluindoSegundo(true)}
                className="text-sm text-blue-400 underline"
              >
                + Adicionar segundo responsável
              </button>
            )
          )}

          {assinando !== null && (
            <QuadroAssinatura
              eventoId={evento.id}
              ordem={assinando}
              nome={
                vagas.find((v) => v.ordem === assinando)?.nome ||
                nomeSegundo.trim()
              }
              onCancelar={() => setAssinando(null)}
              onSalvo={() => {
                setAssinando(null)
                setIncluindoSegundo(false)
                setNomeSegundo('')
                recarregar()
              }}
            />
          )}
        </div>
      )}
    </div>
  )
}

/* Quadro onde a pessoa desenha a assinatura com o dedo ou o mouse */
function QuadroAssinatura({
  eventoId,
  ordem,
  nome,
  onCancelar,
  onSalvo,
}: {
  eventoId: string
  ordem: 1 | 2
  nome: string
  onCancelar: () => void
  onSalvo: () => void
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const desenhando = useRef(false)
  const ultimoPonto = useRef<{ x: number; y: number } | null>(null)
  const [vazio, setVazio] = useState(true)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    limpar()
  }, [])

  function contexto() {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return null
    ctx.lineWidth = 3
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#0f172a'
    return ctx
  }

  function limpar() {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    setVazio(true)
  }

  // Converte a posição do dedo/mouse para o tamanho interno do quadro
  function ponto(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = e.currentTarget
    const area = canvas.getBoundingClientRect()
    return {
      x: ((e.clientX - area.left) / area.width) * canvas.width,
      y: ((e.clientY - area.top) / area.height) * canvas.height,
    }
  }

  function iniciar(e: React.PointerEvent<HTMLCanvasElement>) {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    desenhando.current = true
    const p = ponto(e)
    ultimoPonto.current = p

    // Um toque simples já deixa um ponto
    const ctx = contexto()
    if (ctx) {
      ctx.beginPath()
      ctx.arc(p.x, p.y, 1.5, 0, Math.PI * 2)
      ctx.fillStyle = '#0f172a'
      ctx.fill()
    }
  }

  function mover(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!desenhando.current || !ultimoPonto.current) return
    e.preventDefault()
    const ctx = contexto()
    if (!ctx) return
    const p = ponto(e)
    ctx.beginPath()
    ctx.moveTo(ultimoPonto.current.x, ultimoPonto.current.y)
    ctx.lineTo(p.x, p.y)
    ctx.stroke()
    ultimoPonto.current = p
    setVazio(false)
  }

  function terminar() {
    desenhando.current = false
    ultimoPonto.current = null
  }

  async function confirmar() {
    if (salvando) return

    const canvas = canvasRef.current
    if (!canvas || vazio) {
      alert('Faça a assinatura no quadro antes de confirmar.')
      return
    }

    setSalvando(true)

    const {
      data: { user },
    } = await supabase.auth.getUser()

    const { error } = await supabase.from('assinaturas_evento').insert([
      {
        evento_id: eventoId,
        ordem,
        nome,
        imagem: canvas.toDataURL('image/png'),
        assinado_por: user?.id,
      },
    ])

    setSalvando(false)

    if (error) {
      console.error('Erro ao salvar assinatura:', error)
      if (error.code === '23505') {
        alert('Este responsável já assinou o evento.')
        onSalvo()
        return
      }
      alert('Não foi possível salvar a assinatura. Verifique se você tem permissão neste evento.')
      return
    }

    onSalvo()
  }

  return (
    <div className="bg-slate-800 border border-blue-900/50 rounded-2xl p-4 space-y-3">
      <p className="text-sm text-slate-300">
        Eu, <strong className="text-white">{nome}</strong>, confirmo que fui
        responsável por este evento. Assine no quadro abaixo:
      </p>

      <canvas
        ref={canvasRef}
        width={LARGURA}
        height={ALTURA}
        onPointerDown={iniciar}
        onPointerMove={mover}
        onPointerUp={terminar}
        onPointerCancel={terminar}
        onPointerLeave={terminar}
        className="w-full bg-white rounded-xl cursor-crosshair"
        style={{ touchAction: 'none', aspectRatio: `${LARGURA} / ${ALTURA}` }}
      />

      <div className="flex flex-col sm:flex-row gap-2">
        <button
          onClick={confirmar}
          disabled={salvando}
          className="bg-green-600 disabled:opacity-60 px-4 py-3 rounded-2xl font-bold text-sm text-white"
        >
          {salvando ? 'Salvando...' : 'Confirmar assinatura'}
        </button>
        <button
          onClick={limpar}
          disabled={salvando}
          className="bg-slate-700 px-4 py-3 rounded-2xl font-bold text-sm text-white"
        >
          Limpar
        </button>
        <button
          onClick={onCancelar}
          disabled={salvando}
          className="bg-slate-700 px-4 py-3 rounded-2xl font-bold text-sm text-white"
        >
          Cancelar
        </button>
      </div>
    </div>
  )
}
