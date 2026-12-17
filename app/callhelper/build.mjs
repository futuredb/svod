import {build} from 'esbuild';
import {resolve} from 'node:path';

await build({
  entryPoints:['entry.tsx'],
  bundle:true, minify:true, jsx:'automatic',
  alias:{'@':resolve('.')},
  define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_DEMO_MODE':'"false"'},
  outfile:'../public/callhelper/app.js',
});
