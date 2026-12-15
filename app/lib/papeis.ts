/*
 * Regra "admin ou RH", a mesma do banco (pode_editar_funcionarios):
 * admin, ou responsável do setor RH. Vale para cadastrar funcionários e
 * gerar crachás.
 */
export function eAdminOuRH(role?: string | null, setor?: string | null) {
  const papel = (role || '').toLowerCase().trim()
  const setorNormalizado = (setor || '').toUpperCase().trim()

  return (
    papel === 'admin' ||
    (papel === 'responsavel' && ['RH', 'RECURSOS HUMANOS'].includes(setorNormalizado))
  )
}
