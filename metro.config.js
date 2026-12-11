// Configuración de Metro. expo-sqlite en web trae un módulo .wasm (wa-sqlite): sin registrar la
// extensión, el build web falla. La web solo se usa con datos de ejemplo (composition.tsx), pero el
// bundle incluye igualmente el wiring del teléfono.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('wasm');

module.exports = config;
