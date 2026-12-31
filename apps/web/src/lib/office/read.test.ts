import { officeFile, wordFile } from '@/test/files';
import { expect, test } from 'vitest';

import { readers } from './read';

function run(text: string) {
  return `<w:r><w:t>${text}</w:t></w:r>`;
}

function paragraph(content: string, properties = '') {
  return `<w:p><w:pPr>${properties}</w:pPr>${content}</w:p>`;
}

function cell(content: string) {
  return `<w:tc>${content}</w:tc>`;
}

test('a Word document is read as markdown', async () => {
  const listed = '<w:numPr><w:numId w:val="1"/></w:numPr>';

  const document = await wordFile(
    [
      paragraph(run('foo'), '<w:pStyle w:val="Child"/>'),
      paragraph(run('foo'), '<w:outlineLvl w:val="1"/>'),
      '<!-- <w:p> --><w:p/>',
      paragraph(run('foo'), listed),
      paragraph(run('bar'), '<w:pStyle w:val="List"/>'),
      paragraph(
        `<w:del><w:r><w:delText>foo</w:delText></w:r></w:del><w:ins>${run('bar')}</w:ins><w:r><w:tab/><w:t>&lt;baz&gt;</w:t><w:br/><w:t>foo</w:t></w:r>`
      ),
      paragraph(
        `${run('foo')}<w:r><w:txbxContent>${paragraph(run('bar'))}</w:txbxContent></w:r>`
      ),
      '<w:tbl>',
      `<w:tr>${cell(paragraph(run('foo')) + paragraph(run('bar')))}${cell('<w:p/>')}${cell(paragraph(run('baz')))}</w:tr>`,
      `<w:tr>${cell(paragraph(run('foo')))}${cell(paragraph(run('bar')))}</w:tr>`,
      `<w:tr><w:trPr><w:del/></w:trPr>${cell(paragraph(run('foo')))}</w:tr>`,
      '</w:tbl>',
    ].join(''),
    {
      'styles.xml': {
        type: 'styles',
        xml: `<w:styles xmlns:w="w"><w:style w:styleId="Parent"><w:name w:val="heading 1"/><w:basedOn w:val="Child"/></w:style><w:style w:styleId="Child"><w:basedOn w:val="Parent"/></w:style><w:style w:styleId="List"><w:pPr>${listed}</w:pPr></w:style></w:styles>`,
      },
    }
  );

  expect(await readers.docx(document, 1_000)).toBe(
    [
      '# foo',
      '## foo',
      '- foo\n- bar',
      'bar\t<baz>\nfoo',
      'foo\nbar\n',
      'foo bar |  | baz\nfoo | bar',
    ].join('\n\n')
  );
});

function workbook({ date1904 = 0, rows }: { date1904?: number; rows: string }) {
  const formats = [0, 14, 20, 22, 46, 164, 165, 166].map(
    (id) => `<xf numFmtId="${id}"/>`
  );

  return officeFile(
    `<workbook xmlns:r="r"><workbookPr date1904="${date1904}"/><sheets><sheet name="Foo" r:id="foo.xml"/><sheet name="Bar" r:id="bar.xml" state="hidden"/><sheet name="Baz" r:id="baz.xml"/></sheets></workbook>`,
    {
      'bar.xml': {
        type: 'worksheet',
        xml: '<worksheet><sheetData><row><c><v>1</v></c></row></sheetData></worksheet>',
      },
      'baz.xml': {
        type: 'worksheet',
        xml: '<worksheet><sheetData/></worksheet>',
      },
      'foo.xml': {
        type: 'worksheet',
        xml: `<x:worksheet xmlns:x="x"><x:sheetData>${rows}</x:sheetData></x:worksheet>`,
      },
      'strings.xml': {
        type: 'sharedStrings',
        xml: '<sst><si><t>foo</t></si><si><r><t>foo, </t></r><r><t>"bar"</t></r><rPh><t>baz</t></rPh></si></sst>',
      },
      'styles.xml': {
        type: 'styles',
        xml: `<styleSheet><numFmts><numFmt numFmtId="164" formatCode="[$-409]d\\-mmm;@"/><numFmt numFmtId="165" formatCode="[Red]0.0&quot;days&quot;"/><numFmt numFmtId="166" formatCode="yyyy-mm-dd h:mm AM/PM"/></numFmts><cellXfs>${formats.join('')}</cellXfs></styleSheet>`,
      },
    }
  );
}

async function reads(cells: string, expected: string, date1904?: number) {
  const file = await workbook({
    date1904,
    rows: `<x:row/><x:row>${cells.replaceAll(/<(\/?)/g, '<$1x:')}</x:row>`,
  });

  expect(await readers.xlsx(file, 1_000)).toBe(`# Foo\n${expected}\n\n# Baz`);
}

test('visible Excel sheets are read as CSV', async () => {
  await reads(
    '<c r="B2" t="s"><v>0</v></c><c t="s"><v>1</v></c><c r="AA2" t="inlineStr"><is><t>foo\nbar</t></is></c>',
    `,foo,"foo, ""bar""",${','.repeat(23)}"foo\nbar"`
  );
  await reads(
    '<c t="b"><v>1</v></c><c t="b"><v>0</v></c><c t="str"><f>foo</f><v>bar</v></c><c><f>foo</f><v>1.1000000000000001</v></c><c t="e"><v>#N/A</v></c>',
    'TRUE,FALSE,bar,1.1,#N/A'
  );
  await reads(
    '<c s="1"><v>1</v></c><c s="1"><v>60</v></c><c s="1"><v>61</v></c><c s="2"><v>0.5</v></c><c s="3"><v>45292.75</v></c><c s="4"><v>1.25</v></c>',
    '1900-01-01,1900-02-29,1900-03-01,12:00:00,2024-01-01T18:00:00,30:00:00'
  );
  await reads(
    '<c s="5"><v>45292</v></c><c s="6"><v>45292</v></c><c s="7"><v>45292.5</v></c>',
    '2024-01-01,45292,2024-01-01T12:00:00'
  );
  await reads('<c s="1"><v>0</v></c>', '1904-01-01', 1);
});

test('Excel formulas without a saved result are read as formulas', async () => {
  await reads(
    '<c><f>SUM(A1:A2)</f><v/></c><c><f>foo</f></c><c><f t="shared" si="0"/></c><c t="str"><f>bar</f><v/></c><c><v>1</v></c>',
    '=SUM(A1:A2),=foo,,,1'
  );
});

function shape(text: string, type = 'body') {
  return `<p:sp><p:nvSpPr><p:nvPr><p:ph type="${type}"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>${text}</a:t></a:r></a:p></p:txBody></p:sp>`;
}

function slide(shapes: string, attributes = '') {
  return {
    type: 'slide',
    xml: `<p:sld xmlns:a="a" xmlns:mc="mc" xmlns:p="p" ${attributes}><p:cSld><p:spTree>${shapes}</p:spTree></p:cSld></p:sld>`,
  };
}

function presentation(slides: Record<string, ReturnType<typeof slide>>) {
  const entries = Object.keys(slides).map(
    (path, index) => `<p:sldId id="${index}" r:id="${path}"/>`
  );

  return officeFile(
    `<p:presentation xmlns:p="p" xmlns:r="r"><p:sldIdLst>${entries.join('')}</p:sldIdLst></p:presentation>`,
    {
      '_rels/foo.xml.rels': {
        type: 'foo',
        xml: '<Relationships><Relationship Id="foo" Target="notes.xml" Type="http://foo/notesSlide"/><Relationship Id="bar" Target="diagram.xml" Type="http://foo/diagramData"/></Relationships>',
      },
      'diagram.xml': {
        type: 'foo',
        xml: '<d:dataModel xmlns:a="a" xmlns:d="d"><d:ptLst><d:pt/><d:pt><d:t><a:p><a:r><a:t>bob</a:t></a:r></a:p></d:t></d:pt></d:ptLst></d:dataModel>',
      },
      'notes.xml': {
        ...slide(shape('1', 'sldNum') + shape('foo')),
        type: 'foo',
      },
      ...slides,
    }
  );
}

test('visible PowerPoint slides are read with their notes', async () => {
  const table = `<p:graphicFrame><a:tbl><a:tr>${['foo', 'bar']
    .map(
      (text) =>
        `<a:tc><a:txBody><a:p><a:r><a:t>${text}</a:t></a:r></a:p></a:txBody></a:tc>`
    )
    .join('')}</a:tr></a:tbl></p:graphicFrame>`;

  const deck = await presentation({
    'foo.xml': slide(
      [
        shape('foo</a:t></a:r><a:br/><a:r><a:t>bar', 'title'),
        shape('foo', 'ftr'),
        `<p:grpSp>${shape('baz')}</p:grpSp>`,
        `<mc:AlternateContent><mc:Choice>${shape('qux')}</mc:Choice><mc:Fallback>${shape('foo')}</mc:Fallback></mc:AlternateContent>`,
        table,
      ].join('')
    ),
    'bar.xml': slide(shape('foo'), 'show="0"'),
    'baz.xml': slide(shape('foo')),
  });

  expect(await readers.pptx(deck, 1_000)).toBe(
    '# Slide 1\nfoo\nbar\nbaz\nqux\nfoo | bar\nbob\nNotes: foo\n\n# Slide 3\nfoo'
  );
  expect(await readers.pptx(deck, 1)).toBe(
    '# Slide 1\nfoo\nbar\nbaz\nqux\nfoo | bar\nbob\nNotes: foo'
  );
  expect(
    await readers.pptx(await presentation({ 'bar.xml': slide('') }), 1_000)
  ).toBe('');
});

test('large sheets are read in batches until the limit', async () => {
  const count = 20_000;

  const file = await workbook({
    rows: Array.from(
      { length: count },
      (_, index) => `<x:row><x:c><x:v>${index}</x:v></x:c></x:row>`
    ).join(''),
  });

  const lines = Array.from({ length: count }, (_, index) => index).join('\n');

  const cut = await readers.xlsx(file, 1);

  expect({
    cut: [cut.length > 1, cut.length < lines.length],
    text: await readers.xlsx(file, 1_000_000),
  }).toEqual({ cut: [true, true], text: `# Foo\n${lines}\n\n# Baz` });
});
