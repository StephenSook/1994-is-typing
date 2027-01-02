// What runs in the practice copy, whose it is and where its source is. Shown wherever the practice copy is offered.
import engine from './js-dos/LICENSE.txt?url';
import sccv from './sccv/LICENSE.txt?url';
import { WHOSE } from './whose';

export const NOTICES = [{ ...WHOSE.sccv, text: sccv }, { ...WHOSE['js-dos'], text: engine }];
