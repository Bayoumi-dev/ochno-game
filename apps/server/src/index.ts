// Error reporting starts first so it sees everything after it.
import './monitoring';

import { listen } from '@colyseus/tools';

import app from './app.config';

await listen(app);
