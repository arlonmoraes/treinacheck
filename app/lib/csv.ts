/*
 * Uma célula de CSV para abrir no Excel com segurança.
 *
 * Nome, setor e empresa vêm do check-in público, digitados por qualquer
 * pessoa. Um valor que comece com = + - @ (ou tab/enter) o Excel executa
 * como fórmula, mesmo entre aspas: alguém poderia se registrar com o nome
 * =HYPERLINK("http://...","Clique") e o link apareceria no relatório.
 * O apóstrofo na frente faz o Excel tratar o valor como texto.
 */
export function celulaCSV(valor: unknown): string {
  let texto = String(valor ?? '')

  if (/^[=+\-@\t\r]/.test(texto)) {
    texto = `'${texto}`
  }

  return `"${texto.replace(/"/g, '""')}"`
}
