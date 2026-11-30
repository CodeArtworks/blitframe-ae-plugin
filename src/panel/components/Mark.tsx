import mark from './codeartworks-mark.png?inline';

export function Mark({ large = false }: { large?: boolean }) {
  return <img className={'mark' + (large ? ' large' : '')} src={mark} alt="Code Artworks" title="Code Artworks" />;
}
