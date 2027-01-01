import { withoutCitations } from '@lab/sdk/citations';

export function plain(markdown: string) {
  return withoutCitations(markdown)
    .replace(/^[ \t]*```.*\n?/gm, '')
    .replace(/!?\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, '$1')
    .replace(/^[ \t]*(?:[*_-][ \t]*){3,}$/gm, '')
    .replace(/^[ \t]*\|[ \t|:-]+$/gm, '')
    .replace(/^[ \t]*\|.*\|[ \t]*$/gm, (row) => row.replaceAll('|', ''))
    .replace(/^[ \t]*(?:>[ \t]*|(?:#{1,6}|[*+-])[ \t]+)+/gm, '')
    .replace(/(`+)(.+?)\1/g, '$2')
    .replace(/(\*\*|~~)(?=\S)(.+?)(?<=\S)\1/g, '$2')
    .replace(/\*(?=\S)(.+?)(?<=\S)\*/g, '$1')
    .replace(/(?<!\w)(_{1,2})(?=\S)(.+?)(?<=\S)\1(?!\w)/g, '$2');
}
