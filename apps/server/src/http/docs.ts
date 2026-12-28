import { fillTemplate } from '@lab/app-kit/template';

import page from './docs.html' with { type: 'text' };
import { docsScript } from './security';

export const docsPage = fillTemplate(page, docsScript);
