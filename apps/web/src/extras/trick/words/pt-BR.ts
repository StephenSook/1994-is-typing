// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  open: "Tente enganar",
  lead: "{name} é digitado como sempre. Você se mete no meio.",
  byte: "Mudar uma letra do nome novo",
  gone: "Tirar o registro novo do arquivo",
  old: "Mudar o registro de outro cliente",
  power: "Cortar a energia durante a digitação",
  back: "Voltar",
  soon: "Primeiro a entrada é digitada.",
  at: "Byte {at} de {file}",
  out: "Bytes tirados de {file}: {n}",
  cut: "A energia caiu na caixa {label}.",
  field: "Esta verificação achou. O arquivo diz {found}. Você pediu {asked}.",
  missing: "Esta verificação achou. O registro novo não está no arquivo.",
  row: "Esta verificação achou. O registro do cliente {row} não está como antes.",
  check: "Esta verificação achou.",
  program: "O programa antigo não conseguiu continuar com este arquivo.",
  nothing: "Nada dessa tentativa foi guardado.",
  again: "Essa tentativa não foi salva. A entrada fica e é digitada de novo a partir do livro limpo.",
  through: "Isto passou. O telefone diz que salvou, e está errado. A falha é nossa.",
  before: "Antes",
  after: "Depois",
} satisfies Record<Key, string>;
