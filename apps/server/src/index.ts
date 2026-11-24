import { listen } from '@colyseus/tools';

import app from './app.config';

await listen(app);
