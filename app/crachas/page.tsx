'use client'

import LayoutAdmin from '@/app/components/LayoutAdmin'
import Protegido from '@/app/components/Protegido'
import { useState, useRef, useEffect, useMemo } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { supabase } from '@/app/lib/supabase'
import { buscarTodos } from '@/app/lib/paginacao'

type DadosCracha = {
  nome: string
  matricula: string
  setor: string
  empresa: string
}

export default function GeradorCrachas() {
  const [modo, setModo] = useState<'individual' | 'lote' | 'cadastro'>('individual')

  // Estados - Do cadastro (todos os funcionários já no sistema)
  const [cadastro, setCadastro] = useState<DadosCracha[] | null>(null)
  const [carregandoCadastro, setCarregandoCadastro] = useState(false)
  const [setorFiltro, setSetorFiltro] = useState('')
  const [empresaFiltro, setEmpresaFiltro] = useState('')
  const [buscaCadastro, setBuscaCadastro] = useState('')

  useEffect(() => {
    if (modo !== 'cadastro' || cadastro || carregandoCadastro) return

    async function carregarCadastro() {
      setCarregandoCadastro(true)
      const { data, error } = await buscarTodos<DadosCracha>((de, ate) =>
        supabase
          .from('funcionarios')
          .select('nome, matricula, setor, empresa')
          .order('nome')
          .range(de, ate)
      )
      setCarregandoCadastro(false)

      if (error) {
        alert('Não foi possível carregar o cadastro de funcionários.')
        return
      }

      setCadastro(
        (data ?? []).map(f => ({
          nome: f.nome || '',
          matricula: f.matricula || '',
          setor: f.setor || '',
          empresa: f.empresa || 'BBA'
        }))
      )
    }

    carregarCadastro()
  }, [modo, cadastro, carregandoCadastro])

  const setoresCadastro = useMemo(
    () => Array.from(new Set((cadastro ?? []).map(f => f.setor).filter(Boolean))).sort(),
    [cadastro]
  )

  // Quantos por empresa, para o controle (ex.: BBA 250, BEC 40)
  const empresasCadastro = useMemo(() => {
    const contagem = new Map<string, number>()
    for (const f of cadastro ?? []) {
      contagem.set(f.empresa, (contagem.get(f.empresa) ?? 0) + 1)
    }
    return Array.from(contagem.entries()).sort((a, b) => a[0].localeCompare(b[0]))
  }, [cadastro])

  // Ordenado por empresa e depois por nome: a impressão sai separada
  const cadastroFiltrado = useMemo(() => {
    const termo = semAcento(buscaCadastro.trim())
    return (cadastro ?? []).filter(f =>
      (!empresaFiltro || f.empresa === empresaFiltro) &&
      (!setorFiltro || f.setor === setorFiltro) &&
      (!termo || semAcento(f.nome).includes(termo) || f.matricula.includes(termo))
    ).sort((a, b) => a.empresa.localeCompare(b.empresa) || a.nome.localeCompare(b.nome))
  }, [cadastro, empresaFiltro, setorFiltro, buscaCadastro])
  
  // Estados - Individual
  const [nome, setNome] = useState('')
  const [matricula, setMatricula] = useState('')
  const [setor, setSetor] = useState('')
  const [empresa, setEmpresa] = useState('BBA')

  // Estados - Lote
  const [listaLote, setListaLote] = useState<DadosCracha[]>([])
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Gera o JSON para o modo individual
  const stringJsonIndividual = JSON.stringify({
    nome: nome.toUpperCase().trim(),
    matricula: matricula.trim(),
    setor: setor.toUpperCase().trim(),
    empresa: empresa
  })

  function limparFormulario() {
    setNome('')
    setMatricula('')
    setSetor('')
  }

  function imprimir() {
    window.print()
  }

  // --- LÓGICA DE IMPORTAÇÃO DE PLANILHA (CSV) ---
  function processarArquivoCSV(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = (evento) => {
      const bytes = evento.target?.result as ArrayBuffer

      // O Excel no Windows salva "CSV (separado por vírgulas)" em
      // Windows-1252, não em UTF-8. Antes "JOÃO" virava "JO�O" (no papel e
      // dentro do QR). Tenta UTF-8 e, se não for, lê como Windows-1252.
      let texto: string
      try {
        texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      } catch {
        texto = new TextDecoder('windows-1252').decode(bytes)
      }
      texto = texto.replace(/^\uFEFF/, '')

      const linhas = texto.split(/\r?\n/)
      const separador = linhas[0].includes(';') ? ';' : ','
      const cabecalho = dividirLinhaCSV(linhas[0], separador).map(c => c.toLowerCase())

      const idxNome = cabecalho.findIndex(c => c.includes('nome'))
      const idxMatricula = cabecalho.findIndex(c => c.includes('matr'))
      const idxSetor = cabecalho.findIndex(c => c.includes('setor') || c.includes('area'))
      const idxEmpresa = cabecalho.findIndex(c => c.includes('empresa'))

      if (idxNome === -1 || idxMatricula === -1) {
        alert('A planilha precisa ter pelo menos as colunas "Nome" e "Matricula".')
        return
      }

      const crachasLidos: DadosCracha[] = []

      for (let i = 1; i < linhas.length; i++) {
        if (!linhas[i].trim()) continue

        const colunas = dividirLinhaCSV(linhas[i], separador)

        // "?? ''": uma linha com menos colunas derrubava a tela inteira
        const nome = colunas[idxNome] ?? ''
        if (!nome) continue

        crachasLidos.push({
          nome,
          matricula: colunas[idxMatricula] ?? '',
          setor: idxSetor !== -1 ? (colunas[idxSetor] ?? '') : '',
          empresa: idxEmpresa !== -1 ? (colunas[idxEmpresa] || 'BBA') : 'BBA'
        })
      }

      setListaLote(crachasLidos)
      alert(`✅ ${crachasLidos.length} funcionários importados com sucesso!`)
    }

    reader.readAsArrayBuffer(file)
    // Permite escolher o mesmo arquivo de novo depois de corrigi-lo
    e.target.value = ''
  }

  return (
    <Protegido papeis={['admin']} permitirRH>
      <LayoutAdmin>
        <div className="space-y-8 p-2 sm:p-0 print:hidden">
          <div>
            <h1 className="text-4xl font-bold text-white">🏷️ Gerador de Crachás</h1>
            <p className="text-slate-400 mt-2">Crie e imprima os QR Codes de identificação</p>
          </div>

          <div className="flex flex-col sm:flex-row bg-slate-900 rounded-2xl p-2 w-fit border border-slate-800 gap-2">
            <button 
              onClick={() => setModo('individual')}
              className={`px-6 py-2 rounded-xl font-bold transition-all ${modo === 'individual' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-400 hover:text-white hover:bg-slate-800'}`}
            >
              👤 Um por um
            </button>
            <button 
              onClick={() => setModo('lote')}
              className={`px-6 py-2 rounded-xl font-bold transition-all ${modo === 'lote' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-400 hover:text-white hover:bg-slate-800'}`}
            >
              📄 Em Lote (Planilha)
            </button>
            <button 
              onClick={() => setModo('cadastro')}
              className={`px-6 py-2 rounded-xl font-bold transition-all ${modo === 'cadastro' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-400 hover:text-white hover:bg-slate-800'}`}
            >
              👷 Todos do cadastro
            </button>
          </div>

          {modo === 'individual' ? (
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
              <div className="xl:col-span-2 bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6">
                <h2 className="text-xl font-bold text-white mb-2">📋 Dados do Funcionário</h2>
                
                <div>
                  <label className="text-sm text-slate-400 block mb-2 font-medium">Nome Completo</label>
                  <input type="text" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex: CARLOS HENRIQUE" className="w-full bg-slate-800 border border-slate-700 rounded-2xl p-4 outline-none text-white focus:border-blue-500 transition-all"/>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="text-sm text-slate-400 block mb-2 font-medium">Matrícula</label>
                    <input type="text" value={matricula} onChange={(e) => setMatricula(e.target.value)} placeholder="Ex: 765" className="w-full bg-slate-800 border border-slate-700 rounded-2xl p-4 outline-none text-white focus:border-blue-500 transition-all"/>
                  </div>
                  <div>
                    <label className="text-sm text-slate-400 block mb-2 font-medium">Empresa</label>
                    <select value={empresa} onChange={(e) => setEmpresa(e.target.value)} className="w-full bg-slate-800 border border-slate-700 rounded-2xl p-4 outline-none text-white focus:border-blue-500 transition-all">
                      <option value="BBA">BBA</option>
                      <option value="BEC">BEC</option>
                      <option value="Outros">Outros</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-sm text-slate-400 block mb-2 font-medium">Setor/Área</label>
                  <input type="text" value={setor} onChange={(e) => setSetor(e.target.value)} placeholder="Ex: PRODUÇÃO DE BILIS" className="w-full bg-slate-800 border border-slate-700 rounded-2xl p-4 outline-none text-white focus:border-blue-500 transition-all"/>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 pt-4">
                  <button onClick={imprimir} disabled={!nome || !matricula} className="flex-1 bg-blue-600 disabled:bg-slate-800 text-white font-bold py-4 rounded-2xl transition-all shadow-lg hover:bg-blue-700">🖨️ Imprimir Crachá</button>
                  <button onClick={limparFormulario} className="bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold px-8 py-4 rounded-2xl transition-all">Limpar</button>
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl flex flex-col items-center justify-center">
                <h2 className="text-xl font-bold text-white mb-8">👁️ Pré-visualização</h2>
                <CartaoCracha dados={{ nome, matricula, setor, empresa }} />
              </div>
            </div>
          ) : modo === 'cadastro' ? (
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6">
              <div>
                <h2 className="text-xl font-bold text-white">👷 QR Codes de todos os funcionários cadastrados</h2>
                <p className="text-slate-400 mt-1">
                  Os QR Codes são gerados a partir do cadastro de funcionários. Filtre por setor se quiser imprimir por partes; para salvar em PDF, escolha &quot;Salvar como PDF&quot; na janela de impressão.
                </p>
              </div>

              {cadastro && (
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => setEmpresaFiltro('')} className={`px-4 py-2 rounded-xl font-bold text-sm transition-all ${empresaFiltro === '' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>
                    Todas · {cadastro.length}
                  </button>
                  {empresasCadastro.map(([emp, qtd]) => (
                    <button key={emp} onClick={() => setEmpresaFiltro(emp)} className={`px-4 py-2 rounded-xl font-bold text-sm transition-all ${empresaFiltro === emp ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>
                      {emp} · {qtd}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <select value={setorFiltro} onChange={(e) => setSetorFiltro(e.target.value)} className="w-full bg-slate-800 border border-slate-700 rounded-2xl p-4 outline-none text-white focus:border-blue-500 transition-all">
                  <option value="">Todos os setores</option>
                  {setoresCadastro.map(s => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <input type="text" value={buscaCadastro} onChange={(e) => setBuscaCadastro(e.target.value)} placeholder="Buscar por nome ou matrícula" className="w-full bg-slate-800 border border-slate-700 rounded-2xl p-4 outline-none text-white focus:border-blue-500 transition-all"/>
              </div>

              {carregandoCadastro || !cadastro ? (
                <p className="text-slate-400">Carregando cadastro...</p>
              ) : (
                <>
                  <div className="bg-slate-800 rounded-2xl p-6 flex flex-col sm:flex-row items-center justify-between gap-4 border border-slate-700">
                    <div className="text-center sm:text-left">
                      <h4 className="text-xl font-bold text-white">{cadastroFiltrado.length} de {cadastro.length} funcionários</h4>
                      <p className="text-slate-400 mt-1">
                        {cadastroFiltrado.filter(f => !f.matricula).length > 0
                          ? `${cadastroFiltrado.filter(f => !f.matricula).length} sem matrícula: o QR funciona pelo nome.`
                          : 'Todos com matrícula.'}
                      </p>
                    </div>
                    <button onClick={imprimir} disabled={cadastroFiltrado.length === 0} className="w-full sm:w-auto bg-blue-600 disabled:bg-slate-700 hover:bg-blue-700 text-white font-bold py-4 px-8 rounded-2xl transition-all shadow-lg">
                      🖨️ Imprimir / PDF
                    </button>
                  </div>

                  <div className="overflow-x-auto rounded-2xl border border-slate-800">
                    <table className="w-full text-sm text-left text-slate-300">
                      <thead className="bg-slate-800 text-slate-400">
                        <tr>
                          <th className="p-3">Nome</th>
                          <th className="p-3">Matrícula</th>
                          <th className="p-3">Setor</th>
                          <th className="p-3">Empresa</th>
                        </tr>
                      </thead>
                      <tbody>
                        {cadastroFiltrado.slice(0, 100).map((f, i) => (
                          <tr key={i} className="border-t border-slate-800">
                            <td className="p-3 text-white">{f.nome}</td>
                            <td className="p-3">{f.matricula || '—'}</td>
                            <td className="p-3">{f.setor}</td>
                            <td className="p-3">{f.empresa}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {cadastroFiltrado.length > 100 && (
                      <p className="p-3 text-slate-500 text-sm">Mostrando 100 na tela; a impressão inclui todos os {cadastroFiltrado.length}.</p>
                    )}
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6">
              <div className="border-2 border-dashed border-slate-700 rounded-3xl p-8 sm:p-12 flex flex-col items-center justify-center text-center">
                <div className="text-5xl mb-6">📁</div>
                <h3 className="text-2xl font-bold text-white mb-3">Importar planilha (CSV)</h3>
                <p className="text-slate-400 max-w-lg mb-8 leading-relaxed">
                  Salve sua planilha do Excel no formato <strong>"CSV (separado por vírgulas)"</strong>. Certifique-se de que ela tenha as colunas: <strong className="text-slate-300">Nome, Matricula, Empresa e Setor</strong>.
                </p>
                <input 
                  type="file" accept=".csv" ref={fileInputRef} onChange={processarArquivoCSV} className="hidden"
                />
                <button 
                  onClick={() => fileInputRef.current?.click()}
                  className="bg-slate-800 hover:bg-slate-700 text-white font-bold py-4 px-10 rounded-2xl transition-all shadow-lg"
                >
                  Procurar Arquivo
                </button>
              </div>

              {listaLote.length > 0 && (
                <div className="bg-slate-800 rounded-2xl p-6 flex flex-col sm:flex-row items-center justify-between gap-4 border border-slate-700">
                  <div className="text-center sm:text-left">
                    <h4 className="text-xl font-bold text-white">{listaLote.length} crachás prontos</h4>
                    <p className="text-slate-400 mt-1">Clique em imprimir para gerar as páginas A4 cortadas.</p>
                  </div>
                  <button onClick={imprimir} className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-white font-bold py-4 px-8 rounded-2xl transition-all shadow-lg">
                    🖨️ Imprimir Todos
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* --- ÁREA DE IMPRESSÃO --- */}
        {/* Usando flex wrap para que os cartõezinhos 5x6cm caibam na folha ocupando todo o espaço */}
        <div className="hidden print:block bg-white text-black min-h-screen">
          <div className="flex flex-wrap gap-4 p-4 justify-center">
            {modo === 'individual' ? (
              <CartaoImpressao dados={{ nome, matricula, setor, empresa }} />
            ) : modo === 'cadastro' ? (
              cadastroFiltrado.map((func, index) => (
                <div key={index} className="contents">
                  {(index === 0 || cadastroFiltrado[index - 1].empresa !== func.empresa) && (
                    <h2 className={`w-full text-lg font-bold border-b border-black pb-1 ${index > 0 ? 'break-before-page' : ''}`}>
                      {func.empresa} · {cadastroFiltrado.filter(f => f.empresa === func.empresa).length} funcionários
                    </h2>
                  )}
                  <CartaoImpressao dados={func} />
                </div>
              ))
            ) : (
              listaLote.map((func, index) => (
                <CartaoImpressao key={index} dados={func} />
              ))
            )}
          </div>
        </div>
      </LayoutAdmin>
    </Protegido>
  )
}

/* COMPONENTES SECUNDÁRIOS PARA MANTER O CÓDIGO LIMPO */

function semAcento(texto: string) {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
}

// O cartão visual da tela escura (Pré-visualização)
function CartaoCracha({ dados }: { dados: DadosCracha }) {
  // VOLTAMOS PARA O JSON PARA O LEITOR ANTIGO FUNCIONAR
  const jsonStr = JSON.stringify({
    nome: (dados.nome || '').toUpperCase().trim(),
    matricula: (dados.matricula || '').trim(),
    setor: (dados.setor || '').toUpperCase().trim(),
    empresa: dados.empresa
  })

  return (
    <div className="w-64 bg-white text-black p-6 rounded-2xl shadow-2xl flex flex-col items-center justify-center border border-slate-200 h-[8.5cm]">
      
      {/* NOME EM DESTAQUE - MAIOR E CENTRALIZADO */}
      <div className="mb-6 text-center w-full flex items-center justify-center">
        <h3 className="font-black text-xl uppercase leading-tight text-slate-900 line-clamp-2">
          {dados.nome || 'NOME DO FUNCIONÁRIO'}
        </h3>
      </div>

      {/* QR CODE GIGANTE (COM O JSON ESCONDIDO) */}
      <div className="p-3 bg-slate-50 border border-slate-100 rounded-xl">
        <QRCodeSVG value={jsonStr} size={150} />
      </div>
      
    </div>
  )
}

// Divide uma linha de CSV respeitando aspas: "Silva; João" fica numa coluna
// só (antes o separador dentro das aspas quebrava as colunas)
function dividirLinhaCSV(linha: string, separador: string): string[] {
  const colunas: string[] = []
  let atual = ''
  let entreAspas = false

  for (let i = 0; i < linha.length; i++) {
    const c = linha[i]

    if (c === '"') {
      if (entreAspas && linha[i + 1] === '"') {
        atual += '"'
        i++
      } else {
        entreAspas = !entreAspas
      }
    } else if (c === separador && !entreAspas) {
      colunas.push(atual.trim())
      atual = ''
    } else {
      atual += c
    }
  }

  colunas.push(atual.trim())
  return colunas
}

// O cartão oficial que vai pro papel na impressora (Versão Etiqueta Compacta 5x6cm)
function CartaoImpressao({ dados }: { dados: DadosCracha }) {
  // VOLTAMOS PARA O JSON PARA O LEITOR ANTIGO FUNCIONAR
  const jsonStr = JSON.stringify({
    nome: (dados.nome || '').toUpperCase().trim(),
    matricula: (dados.matricula || '').trim(),
    setor: (dados.setor || '').toUpperCase().trim(),
    empresa: dados.empresa
  })

  return (
    <div className="w-[5cm] h-[6cm] bg-white text-black p-2 rounded-lg border border-dashed border-slate-400 flex flex-col items-center justify-center break-inside-avoid">
      
      {/* NOME COMPACTO NO TOPO */}
      <div className="text-center w-full mb-2">
        <h3 className="font-bold text-xs uppercase leading-tight text-slate-900 line-clamp-2">
          {dados.nome}
        </h3>
      </div>

      {/* QR CODE REDUZIDO E CENTRALIZADO (COM O JSON ESCONDIDO) */}
      <div className="flex justify-center w-full">
        {/* Tamanho 110 para encaixar no quadrado da etiqueta */}
        <QRCodeSVG value={jsonStr} size={110} />
      </div>
      
    </div>
  )
}