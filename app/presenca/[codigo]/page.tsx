'use client'

import { useEffect, useState } from 'react'
import { supabase } from '@/app/lib/supabase'
import { enviarSelfie } from '@/app/lib/selfies'
import { useParams } from 'next/navigation'

function calcularDistancia(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
) {
  const R = 6371

  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2)

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))

  return R * c
}

// Distância máxima (em km) entre o aparelho e o local do evento
const RAIO_KM = 0.15

// Valor da opção "não sou nenhum destes" na confirmação de nome
const NAO_SOU_NENHUM = '__nenhum__'

function formatarDataBr(data: string) {
  if (!data) return ''
  const [ano, mes, dia] = data.split('-')
  return `${dia}/${mes}/${ano}`
}

function formatarHora(hora: string) {
  return (hora || '--:--').slice(0, 5)
}

type Evento = {
  id: string
  titulo: string
  tipo: string
  data: string
  instrutor: string
  codigo: string
  status: string
  hora_inicio: string
  hora_fim: string
  latitude: number | null
  longitude: number | null
  exigir_selfie: boolean
}

export default function RegistrarPresenca() {
  const params = useParams()
  const codigo = params?.codigo?.toString()

  const [evento, setEvento] = useState<Evento | null>(null)
  const [naoEncontrado, setNaoEncontrado] = useState(false)
  const [nome, setNome] = useState('')
  const [setor, setSetor] = useState('')
  const [empresa, setEmpresa] = useState('')
  const [empresaOutra, setEmpresaOutra] = useState('')
  const [foto, setFoto] = useState<File | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [mensagem, setMensagem] = useState('')

  const [homonimos, setHomonimos] = useState<any[]>([])
  const [funcionarioIdCorreto, setFuncionarioIdCorreto] = useState('')

  useEffect(() => {
    if (!codigo) return
    buscarEvento()
  }, [codigo])

  async function buscarEvento() {
    // Função do banco que devolve só o evento deste código
    // (a página pública não lê mais a tabela de eventos inteira)
    const { data, error } = await supabase.rpc('buscar_evento_checkin', {
      p_codigo: String(codigo).trim(),
    })

    const encontrado = (data as Evento[] | null)?.[0]

    if (error || !encontrado) {
      if (error) console.log(error)
      setNaoEncontrado(true)
      return
    }

    setEvento(encontrado)
  }

  async function buscarEventoAtual(): Promise<Evento | null> {
    if (!evento?.codigo || !navigator.onLine) return null

    const { data, error } = await supabase.rpc('buscar_evento_checkin', {
      p_codigo: evento.codigo,
    })

    const atual = (data as Evento[] | null)?.[0]

    if (error || !atual) {
      console.error('Não foi possível consultar o evento atualizado:', error)
      return null
    }

    setEvento(atual)
    return atual
  }

  function eventoEstaNoPeriodo(ev: Evento): boolean {
    const agora = new Date()
    const inicio = new Date(`${ev.data}T${ev.hora_inicio}`)
    const fim = new Date(`${ev.data}T${ev.hora_fim}`)
    return !Number.isNaN(inicio.getTime()) &&
      !Number.isNaN(fim.getTime()) &&
      agora >= inicio &&
      agora <= fim
  }

  function mostrarBloqueioEvento(ev: Evento | null) {
    const status = ev?.status || 'indisponível'
    setSalvando(false)
    setMensagem('')
    alert(
      `Presença bloqueada. O evento precisa estar ABERTO e dentro do horário permitido. Status atual: ${status}.`
    )
  }

  async function registrarPresenca() {
    if (!evento || salvando) return

    if (!nome.trim() || !setor.trim() || !empresa) {
      alert('Preencha todos os campos')
      return
    }

    if (empresa === 'Outros' && !empresaOutra.trim()) {
      alert('Digite a empresa')
      return
    }

    if (evento.exigir_selfie && !foto) {
      alert('Selfie obrigatória')
      return
    }

    // Nunca confia no status guardado no estado da página: consulta o banco.
    setSalvando(true)
    setMensagem('Verificando se o evento está aberto...')

    try {
      const eventoAtual = await buscarEventoAtual()

      if (
        !eventoAtual ||
        String(eventoAtual.status || '').trim().toUpperCase() !== 'ABERTO' ||
        !eventoEstaNoPeriodo(eventoAtual)
      ) {
        mostrarBloqueioEvento(eventoAtual)
        return
      }

      setMensagem('Verificando funcionário...')

      const nomeDigitado = nome.trim()

      // Função do banco: devolve só quem bate com o nome digitado, e só
      // com o código de um evento aberto agora. Não devolve matrícula (antes
      // qualquer pessoa sem login conseguia listar nome e matrícula).
      const { data: correspondentes, error: erroFuncionarios } =
        await supabase.rpc('buscar_funcionarios_checkin_evento', {
          p_codigo: eventoAtual.codigo,
          p_nome: nomeDigitado,
        })

      if (erroFuncionarios) {
        console.error('Erro ao consultar funcionário:', erroFuncionarios)
        setSalvando(false)
        setMensagem('')
        alert('Não foi possível consultar o funcionário. Tente novamente.')
        return
      }

      let idParaSalvar: string | null = null
      let nomeParaSalvar = nomeDigitado

      // Sempre pede confirmação quando o nome bate com algum funcionário,
      // mesmo que seja um só. Antes, com um único resultado, a presença ia
      // direto para essa pessoa: um "Ana" digitado virava "Ana Paula Souza"
      // e a Ana Paula verdadeira não conseguia mais registrar a dela.
      if (correspondentes && correspondentes.length > 0) {
        if (!funcionarioIdCorreto) {
          setHomonimos(correspondentes)
          setSalvando(false)
          setMensagem('')
          return
        }

        if (funcionarioIdCorreto !== NAO_SOU_NENHUM) {
          const escolhido = correspondentes.find(
            (f: any) => f.id === funcionarioIdCorreto
          )

          if (!escolhido) {
            setSalvando(false)
            setMensagem('')
            alert('Selecione um funcionário válido.')
            return
          }

          idParaSalvar = escolhido.id
          nomeParaSalvar = escolhido.nome
        }
        // NAO_SOU_NENHUM: registra só com o nome digitado (ex.: terceiro)
      }

      // Conclui o registro. "pos" é a localização do aparelho, ou null
      // quando o evento não exige local.
      const concluirRegistro = async (pos: GeolocationPosition | null) => {
          try {

            // O evento pode ter sido fechado enquanto o GPS era consultado.
            const eventoAntesDoUpload = await buscarEventoAtual()

            if (
              !eventoAntesDoUpload ||
              String(eventoAntesDoUpload.status || '').trim().toUpperCase() !== 'ABERTO' ||
              !eventoEstaNoPeriodo(eventoAntesDoUpload)
            ) {
              mostrarBloqueioEvento(eventoAntesDoUpload)
              return
            }

            if (
              eventoAntesDoUpload.latitude != null &&
              eventoAntesDoUpload.longitude != null
            ) {
              // O local foi cadastrado no evento depois que a tela abriu
              if (!pos) {
                setSalvando(false)
                setMensagem('')
                alert('Este evento exige localização. Tente registrar novamente.')
                return
              }

              const distancia = calcularDistancia(
                pos.coords.latitude,
                pos.coords.longitude,
                eventoAntesDoUpload.latitude,
                eventoAntesDoUpload.longitude
              )

              // O GPS do celular costuma errar de 20 a 50 m em ambiente
              // fechado; antes o limite era 10 m e recusava quem estava no
              // local. Aceita até RAIO_KM, com uma folga pela precisão
              // informada pelo próprio aparelho (no máximo 100 m).
              const folgaKm = Math.min((pos.coords.accuracy || 0) / 1000, 0.1)

              if (distancia - folgaKm > RAIO_KM) {
                setSalvando(false)
                setMensagem('')
                alert('Você não está no local do evento')
                return
              }
            }

            let fotoUrl = ''

            if (foto) {
              setMensagem('Enviando selfie...')

              // Comprime, envia e guarda só o caminho do arquivo
              // (a selfie não fica mais em link público)
              const { caminho, erro: erroUpload } = await enviarSelfie(
                eventoAntesDoUpload.id,
                foto
              )

              if (erroUpload || !caminho) {
                console.error(erroUpload)
                setSalvando(false)
                setMensagem('')
                alert('Erro ao enviar selfie')
                return
              }

              fotoUrl = caminho
            }

            setMensagem('Confirmando status e registrando presença...')

            // Última consulta imediatamente antes do INSERT.
            const eventoFinal = await buscarEventoAtual()

            if (
              !eventoFinal ||
              String(eventoFinal.status || '').trim().toUpperCase() !== 'ABERTO' ||
              !eventoEstaNoPeriodo(eventoFinal)
            ) {
              mostrarBloqueioEvento(eventoFinal)
              return
            }

            // O registro passa por uma função do banco, que confere de novo
            // evento aberto, horário, distância até o local e selfie (antes
            // isso era conferido só aqui no celular, e dava para gravar
            // direto na tabela sem passar por nada disso). Nome e matrícula
            // do funcionário escolhido vêm do cadastro. A hora é carimbada
            // pelo banco.
            const { data: nomeRegistrado, error } = await supabase.rpc(
              'registrar_presenca_checkin',
              {
                p_codigo: eventoFinal.codigo,
                p_nome: nomeParaSalvar,
                p_funcionario_id: idParaSalvar,
                p_setor: setor.trim(),
                p_empresa: empresa === 'Outros' ? empresaOutra.trim() : empresa,
                p_foto: fotoUrl || null,
                p_latitude: pos?.coords.latitude ?? null,
                p_longitude: pos?.coords.longitude ?? null,
                p_precisao: pos?.coords.accuracy ?? null,
              }
            )

            if (error) {
              console.error('Erro ao registrar presença:', error)
              setSalvando(false)
              setMensagem('')

              // 23505 = o banco recusou por já existir presença dessa
              // pessoa neste evento. P0001 = recusa explicada pela função
              // do banco (fora do local, sem selfie, evento fechado...).
              if (error.code === '23505') {
                alert(
                  `A presença de ${nomeParaSalvar} já estava registrada neste evento.`
                )
              } else if (error.code === 'P0001' && error.message) {
                alert(error.message)
              } else {
                alert('Erro ao registrar presença')
              }
              return
            }

            setSalvando(false)
            alert(
              `Presença registrada com sucesso para ${nomeRegistrado || nomeParaSalvar}!`
            )

            setNome('')
            setSetor('')
            setEmpresa('')
            setEmpresaOutra('')
            setFoto(null)
            setMensagem('')
            setHomonimos([])
            setFuncionarioIdCorreto('')
          } catch (erro) {
            console.error('Erro durante o registro:', erro)
            setSalvando(false)
            setMensagem('')
            alert('Não foi possível validar o evento e registrar a presença. Tente novamente.')
          }
      }

      // Só pede a localização do aparelho se o evento tiver local cadastrado
      const exigeLocal =
        eventoAtual.latitude != null && eventoAtual.longitude != null

      if (!exigeLocal) {
        await concluirRegistro(null)
        return
      }

      setMensagem('Validando localização...')

      navigator.geolocation.getCurrentPosition(
        concluirRegistro,
        (erroGps) => {
          setSalvando(false)
          setMensagem('')
          alert(
            erroGps.code === erroGps.TIMEOUT
              ? 'Não foi possível obter a localização a tempo. Vá para perto de uma janela ou área aberta e tente novamente.'
              : 'Este evento exige localização. Permita o acesso à localização e tente novamente.'
          )
        },
        // Sem tempo limite, alguns aparelhos ficavam presos em
        // "Validando localização..." para sempre.
        { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 }
      )
    } catch (erro) {
      console.error('Erro ao validar evento:', erro)
      setSalvando(false)
      setMensagem('')
      alert('Não foi possível confirmar o status do evento. A presença não foi registrada.')
    }
  }

  if (naoEncontrado) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-5">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-[32px] shadow-2xl p-8 text-center">
          <div className="text-5xl mb-4">🔎</div>
          <h1 className="text-2xl font-bold">Evento não encontrado</h1>
          <p className="text-slate-400 mt-3">
            Este link ou QR Code não corresponde a nenhum evento. Confira com
            o responsável e escaneie novamente.
          </p>
        </div>
      </div>
    )
  }

  if (!evento) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center">
        Carregando evento...
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white flex justify-center items-center p-5">
      <div className="w-full max-w-xl bg-slate-900 border border-slate-800 rounded-[32px] shadow-2xl p-8">
        {/* LOGO */}
        <div className="flex justify-center mb-6">
          <img src="/logo.png" alt="Logo" className="h-20 object-contain" />
        </div>

        {/* HEADER */}
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold">📲 Check-in</h1>
          <p className="text-slate-400 mt-2">Registro de presença</p>
        </div>

        {/* EVENTO */}
        <div className="bg-slate-800 rounded-3xl p-6 space-y-4 mb-8">
          <div>
            <h2 className="text-2xl font-bold">{evento.titulo}</h2>
            <p className="text-slate-400">{evento.tipo}</p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Info titulo="📅 Data" valor={formatarDataBr(evento.data)} />
            <Info titulo="👨‍🏫 Responsável" valor={evento.instrutor} />
            <Info
              titulo="🕒 Horário"
              valor={`${formatarHora(evento.hora_inicio)} - ${formatarHora(evento.hora_fim)}`}
            />
            <Info
              titulo="📸 Selfie"
              valor={evento.exigir_selfie ? 'Obrigatória' : 'Opcional'}
            />
          </div>
        </div>

        {/* FORM */}
        <div className="space-y-5">
          <Campo
            placeholder="Nome completo (ou parte dele)"
            value={nome}
            onChange={(e: any) => {
              setNome(e.target.value)
              setHomonimos([])
              setFuncionarioIdCorreto('')
            }}
          />

          {/* CAIXA DE SELEÇÃO DE HOMÔNIMOS */}
          {homonimos.length > 0 && (
            <div className="bg-orange-500/10 border border-orange-500/50 rounded-2xl p-5 shadow-inner">
              <label className="block mb-3 font-semibold text-orange-400">
                {homonimos.length === 1
                  ? '🔍 Confirme quem é você e toque em "Confirmar presença" de novo:'
                  : '🔍 Encontramos mais de um resultado para sua busca. Selecione quem é você:'}
              </label>
              <select
                value={funcionarioIdCorreto}
                onChange={(e) => setFuncionarioIdCorreto(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl p-4 outline-none focus:border-orange-500 transition-all text-white"
              >
                <option value="">Selecione seu nome correto...</option>
                {homonimos.map((h: any) => (
                  <option key={h.id} value={h.id}>
                    {h.nome}{h.setor ? ` - ${h.setor}` : ''}
                  </option>
                ))}
                <option value={NAO_SOU_NENHUM}>
                  Não sou nenhum destes (registrar como digitei)
                </option>
              </select>
            </div>
          )}

          <Campo
            placeholder="Setor"
            value={setor}
            onChange={(e: any) => setSetor(e.target.value)}
          />

          {/* EMPRESA */}
          <select
            value={empresa}
            onChange={(e) => setEmpresa(e.target.value)}
            className="w-full bg-slate-800 border border-slate-700 rounded-2xl p-4 text-white outline-none"
          >
            <option value="">Selecione a empresa</option>
            <option>BBA</option>
            <option>BEC</option>
            <option>Outros</option>
          </select>

          {/* OUTROS */}
          {empresa === 'Outros' && (
            <Campo
              placeholder="Digite a empresa"
              value={empresaOutra}
              onChange={(e: any) => setEmpresaOutra(e.target.value)}
            />
          )}

          {/* SELFIE */}
          <div className="bg-slate-800 border border-slate-700 rounded-2xl p-5">
            <label className="block mb-3 font-semibold">📸 Selfie</label>
            <input
              type="file"
              accept="image/*"
              capture="user"
              onChange={(e: any) => setFoto(e.target.files[0])}
            />
            {foto && (
              <p className="text-green-400 mt-3 text-sm">✅ Foto selecionada</p>
            )}
          </div>

          {/* LOADING */}
          {mensagem && (
            <div className="bg-blue-500/20 text-blue-300 p-4 rounded-2xl text-center">
              {mensagem}
            </div>
          )}

          {/* BOTÃO */}
          <button
            onClick={registrarPresenca}
            disabled={salvando}
            className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 transition-all py-4 rounded-2xl text-lg font-bold shadow-2xl cursor-pointer"
          >
            {salvando ? 'Processando...' : 'Confirmar presença'}
          </button>
        </div>
      </div>
    </div>
  )
}

/* INFO */
function Info({ titulo, valor }: any) {
  return (
    <div className="bg-slate-900 p-4 rounded-2xl">
      <p className="text-slate-400 text-sm">{titulo}</p>
      <strong>{valor}</strong>
    </div>
  )
}

/* CAMPO */
function Campo(props: any) {
  return (
    <input
      {...props}
      className="w-full bg-slate-800 border border-slate-700 rounded-2xl p-4 outline-none focus:border-blue-500 transition-all text-white"
    />
  )
}