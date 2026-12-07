import { supabase } from '@/app/lib/supabase'

const BUCKET = 'selfies'

/* Tempo de validade do link temporário da selfie (em segundos) */
const VALIDADE_LINK = 60 * 60

/*
 * Reduz a foto antes de enviar: fotos de celular costumam ter vários MB.
 * Se o navegador não conseguir processar a imagem, devolve o arquivo
 * original — o envio nunca é bloqueado por causa da compressão.
 */
export async function comprimirImagem(
  arquivo: File,
  ladoMaximo = 1280,
  qualidade = 0.8
): Promise<Blob> {
  try {
    const imagem = await createImageBitmap(arquivo)

    const escala = Math.min(
      1,
      ladoMaximo / Math.max(imagem.width, imagem.height)
    )

    const largura = Math.round(imagem.width * escala)
    const altura = Math.round(imagem.height * escala)

    const canvas = document.createElement('canvas')
    canvas.width = largura
    canvas.height = altura

    const contexto = canvas.getContext('2d')
    if (!contexto) return arquivo

    contexto.drawImage(imagem, 0, 0, largura, altura)
    imagem.close()

    const comprimida = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', qualidade)
    )

    // Só usa a versão comprimida se ela realmente ficou menor
    if (!comprimida || comprimida.size >= arquivo.size) return arquivo

    return comprimida
  } catch {
    return arquivo
  }
}

/*
 * Envia a selfie e devolve o CAMINHO do arquivo dentro do bucket
 * (ex.: "<id do evento>/<uuid>.jpg"). O caminho é o que fica gravado em
 * presencas.foto_url; a imagem só é exibida por link temporário.
 */
export async function enviarSelfie(
  eventoId: string,
  foto: File
): Promise<{ caminho: string | null; erro: unknown }> {
  const imagem = await comprimirImagem(foto)

  const extensao =
    imagem.type === 'image/jpeg'
      ? 'jpg'
      : (foto.name.split('.').pop() || 'img').toLowerCase()

  const caminho = `${eventoId}/${crypto.randomUUID()}.${extensao}`

  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(caminho, imagem, {
      contentType: imagem.type || 'image/jpeg',
    })

  if (error) return { caminho: null, erro: error }

  return { caminho, erro: null }
}

/*
 * presencas.foto_url pode ter dois formatos:
 *   - registros antigos: URL pública completa do bucket
 *   - registros novos: só o caminho do arquivo
 * Esta função devolve sempre o caminho.
 */
export function caminhoDaSelfie(fotoUrl?: string | null): string | null {
  if (!fotoUrl) return null

  if (!fotoUrl.startsWith('http')) return fotoUrl

  const marcador = `/${BUCKET}/`
  const posicao = fotoUrl.indexOf(marcador)
  if (posicao === -1) return null

  const caminho = fotoUrl.slice(posicao + marcador.length).split('?')[0]

  try {
    return decodeURIComponent(caminho)
  } catch {
    return caminho
  }
}

/*
 * Acrescenta em cada presença o campo foto_assinada: um link temporário
 * para a selfie (ou null). Só funciona para usuário logado.
 */
export async function assinarSelfies<T extends { foto_url?: string | null }>(
  presencas: T[]
): Promise<(T & { foto_assinada: string | null })[]> {
  const caminhos = presencas.map((p) => caminhoDaSelfie(p.foto_url))
  const unicos = [...new Set(caminhos.filter((c): c is string => !!c))]

  const links = new Map<string, string>()

  if (unicos.length > 0) {
    const { data, error } = await supabase.storage
      .from(BUCKET)
      .createSignedUrls(unicos, VALIDADE_LINK)

    if (error) console.error('Erro ao gerar links das selfies:', error)

    data?.forEach((item) => {
      if (item.path && item.signedUrl) links.set(item.path, item.signedUrl)
    })
  }

  return presencas.map((p, indice) => {
    const caminho = caminhos[indice]

    return {
      ...p,
      foto_assinada: caminho ? links.get(caminho) ?? null : null,
    }
  })
}
