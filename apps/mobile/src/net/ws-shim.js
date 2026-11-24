// Stand-in for Node's `ws` package in the app bundle: React Native's own WebSocket.
// Wired up in metro.config.js.
module.exports = globalThis.WebSocket;
module.exports.default = globalThis.WebSocket;
