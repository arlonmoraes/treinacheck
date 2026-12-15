'use client'

import { useEffect, useState } from 'react'
import { supabase } from '@/app/lib/supabase'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { eAdminOuRH } from '@/app/lib/papeis'

type Props = {
  children: React.ReactNode
  // Papéis que podem abrir a tela (ex.: ['admin', 'responsavel']).
  // Sem isto, basta estar logado.
  papeis?: string[]
  // Libera também o responsável do setor RH (ex.: crachás)
  permitirRH?: boolean
}

export default function Protegido({ children, papeis, permitirRH }: Props) {
  const router = useRouter()
  const [carregando, setCarregando] = useState(true)
  const [semPermissao, setSemPermissao] = useState(false)

  useEffect(() => {
    verificarLogin()
  }, [])

  async function verificarLogin() {
    const { data } = await supabase.auth.getSession()

    if (!data.session) {
      router.push('/login')
      return
    }

    if (papeis && papeis.length > 0) {
      const { data: perfil } = await supabase
        .from('perfis')
        .select('role, setor')
        .eq('id', data.session.user.id)
        .single()

      const role = (perfil?.role || '').toLowerCase().trim()
      const liberadoRH = permitirRH && eAdminOuRH(perfil?.role, perfil?.setor)

      if (!papeis.includes(role) && !liberadoRH) {
        setSemPermissao(true)
      }
    }

    setCarregando(false)
  }

  if (carregando) {
    return <div style={{ padding: 20 }}>Verificando acesso...</div>
  }

  if (semPermissao) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-5">
        <div className="max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-8 text-center">
          <div className="text-5xl mb-4">🔒</div>
          <h1 className="text-2xl font-bold">Acesso restrito</h1>
          <p className="text-slate-400 mt-3">
            Seu perfil não tem permissão para abrir esta tela. Se precisar,
            fale com o administrador.
          </p>
          <Link
            href="/"
            className="inline-block mt-6 bg-blue-600 hover:bg-blue-700 px-5 py-3 rounded-2xl font-semibold"
          >
            Voltar ao início
          </Link>
        </div>
      </div>
    )
  }

  return <>{children}</>
}
