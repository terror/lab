import { strToU8, zipSync } from 'fflate';

const office = 'http://schemas.openxmlformats.org/officeDocument/2006';
const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const packages = 'http://schemas.openxmlformats.org/package/2006';
const types = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

function relationship(type: string, target: string) {
  return `<Relationships xmlns="${packages}/relationships"><Relationship Id="rId1" Type="${office}/relationships/${type}" Target="${target}"/></Relationships>`;
}

const files = {
  '[Content_Types].xml': `<Types xmlns="${packages}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${types}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${types}.worksheet+xml"/><Override PartName="/xl/tables/table1.xml" ContentType="${types}.table+xml"/></Types>`,
  '_rels/.rels': relationship('officeDocument', 'xl/workbook.xml'),
  'xl/_rels/workbook.xml.rels': relationship(
    'worksheet',
    'worksheets/sheet1.xml'
  ),
  'xl/tables/table1.xml': `<table xmlns="${main}" id="1" name="foo" displayName="foo" ref="A1:A2"><autoFilter ref="A1:A2"/><tableColumns count="1"><tableColumn id="1" name="foo"/></tableColumns></table>`,
  'xl/workbook.xml': `<workbook xmlns="${main}" xmlns:r="${office}/relationships"><sheets><sheet name="foo" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  'xl/worksheets/_rels/sheet1.xml.rels': relationship(
    'table',
    '../tables/table1.xml'
  ),
  'xl/worksheets/sheet1.xml': `<worksheet xmlns="${main}" xmlns:r="${office}/relationships"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>foo</t></is></c></row><row r="2"><c r="A2"><v>1</v></c></row></sheetData><tableParts count="1"><tablePart r:id="rId1"/></tableParts></worksheet>`,
};

export const workbookWithTable = new Blob([
  zipSync(
    Object.fromEntries(
      Object.entries(files).map(([path, xml]) => [path, strToU8(xml)])
    )
  ),
]);
