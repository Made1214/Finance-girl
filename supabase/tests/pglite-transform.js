/**
 * Transformador de Jest solo para @electric-sql/pglite/dist: su build CommonJS usa `import()`
 * dinámico de módulos de Node (fs, zlib…), que Jest no admite sin --experimental-vm-modules.
 * Se sustituye por `require`, equivalente para esos módulos integrados.
 */
module.exports = {
  process(source) {
    return {
      // El código de Emscripten declara su propio `var require`: se usa una copia del require
      // del módulo tomada antes.
      code:
        'var __pgliteRequire = require;\n' +
        source.replace(/\bimport\((["'][^"']+["'])\)/g, 'Promise.resolve(__pgliteRequire($1))'),
    };
  },
  getCacheKey(source, filename) {
    return `pglite-transform-v2:${filename}:${source.length}`;
  },
};
