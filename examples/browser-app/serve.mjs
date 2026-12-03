// Serve dist/ on http://localhost:8080 (or PORT) so that you can pick a folder by hand: `npm run build && npm start`.

import { createStaticServer } from './static-server.mjs';

const port = Number(process.env.PORT ?? 8080);
createStaticServer().listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/  (Ctrl+C stops)`));
