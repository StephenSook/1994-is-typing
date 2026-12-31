const LIST = [
  ['It draws pictures, not letters.', 'A button made of a picture has no letters to read.'],
  ['It needs a hardware key.', 'There is no plug for it here.'],
  ['Several computers write to the same files.', 'Two hands on one file can lose a sale.'],
  ['You only rent it.', 'Then you may not copy it here.'],
  ['It uses letters that are not proven yet.', 'They are refused before Save. Nothing is guessed.'],
] as const;

export function WontWindow() {
  return <dl className="wont">{LIST.map(([what, why]) => <div key={what}><dt>{what}</dt><dd>{why}</dd></div>)}</dl>;
}
