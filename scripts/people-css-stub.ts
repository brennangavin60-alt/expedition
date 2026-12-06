// Lets headless scripts import feature modules that pull in .css files (Node ignores them).
import { registerHooks } from 'node:module';

registerHooks({
  load(url, context, next) {
    if (url.endsWith('.css')) return { format: 'module', source: 'export {}', shortCircuit: true };
    return next(url, context);
  },
});
