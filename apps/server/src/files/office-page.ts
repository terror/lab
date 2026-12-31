import { createYrsSession } from '@betteroffice/docx-native/yrs';
import * as powerpoint from '@betteroffice/pptx-native';
import * as excel from '@betteroffice/xlsx-native';
import { documentTypes } from '@lab/protocol/schemas';

const MAX_HEIGHT = 4_000;

const MAX_WIDTH = 2_000;

const [type = '', index] = process.argv.slice(2);

const page = Number(index);

async function draw(content: Uint8Array) {
  switch (type) {
    case documentTypes.docx: {
      const session = await createYrsSession();

      session.openDocx(content, true);

      return session.renderPng({ page }, { scale: 1.5 });
    }
    case documentTypes.pptx: {
      await powerpoint.initWasm();

      const presentation = powerpoint.openPresentation(content);

      return presentation.renderPng({ slide: page }, { scale: 1 });
    }
    case documentTypes.xlsx: {
      await excel.initWasm();

      const workbook = excel.openWorkbook(content);

      return workbook.renderPng(
        { range: 'used', sheet: page },
        { maxHeight: MAX_HEIGHT, maxWidth: MAX_WIDTH, scale: 1.5 }
      );
    }
    default:
      throw new Error(`Unable to draw ${type}`);
  }
}

await Bun.write(Bun.stdout, await draw(await Bun.stdin.bytes()));

process.exit();
