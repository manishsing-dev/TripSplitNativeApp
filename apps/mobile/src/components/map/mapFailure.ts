export const MAP_READY_TIMEOUT_MS = 15000;

export function parseMapCoordinates(latitude: string, longitude: string) {
  const numeric = /^[-+]?\d+(?:\.\d+)?$/;
  if (!numeric.test(latitude.trim()) || !numeric.test(longitude.trim()))
    return null;
  const lat = Number(latitude);
  const lng = Number(longitude);
  return Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
    ? { latitude: lat, longitude: lng }
    : null;
}

// Leaflet fires "load" after all currently requested tiles settle, including
// failed tiles. Readiness requires at least one successful tile plus completed
// script setup. Fall back once from Esri satellite to the existing OSM street
// layer; no credential, invented tile host, or endless retry.
export const TILE_LIFECYCLE_SCRIPT = `
var currentLayer = null;
var successfulTiles = 0;
var tileTimer = null;
var setupDone = false;
var readySent = false;
var fatalTileError = false;
function clearTileTimer() {
  if (tileTimer !== null) { clearTimeout(tileTimer); tileTimer = null; }
}
function finishTileBatch(layer) {
  if (layer !== currentLayer || fatalTileError) return;
  clearTileTimer();
  if (successfulTiles > 0) {
    if (setupDone && !readySent) {
      readySent = true;
      postToHost({ type: 'ready' });
    }
  } else if (layer === satelliteLayer) {
    activateLayer('streets');
  } else {
    fatalTileError = true;
    postToHost({ type: 'error', reason: 'tiles' });
  }
}
function startTileTimer(layer) {
  clearTileTimer();
  tileTimer = setTimeout(function() { finishTileBatch(layer); }, 10000);
}
function activateLayer(name) {
  clearTileTimer();
  if (currentLayer) map.removeLayer(currentLayer);
  currentLayer = name === 'satellite' ? satelliteLayer : name === 'dark' ? darkLayer : streetLayer;
  successfulTiles = 0;
  document.querySelectorAll('.layer-btn').forEach(function(b) { b.classList.remove('active'); });
  var btn = document.getElementById('btn-' + (name === 'satellite' ? 'satellite' : name === 'dark' ? 'dark' : 'streets'));
  if (btn) btn.classList.add('active');
  startTileTimer(currentLayer);
  currentLayer.addTo(map);
}
[streetLayer, darkLayer, satelliteLayer].forEach(function(layer) {
  layer.on('loading', function() {
    if (currentLayer !== layer || fatalTileError) return;
    successfulTiles = 0;
    startTileTimer(layer);
  });
  layer.on('tileload', function() {
    if (currentLayer === layer && !fatalTileError) successfulTiles++;
  });
  layer.on('load', function() { finishTileBatch(layer); });
});
window.switchLayer = function(name) {
  if (!fatalTileError) activateLayer(name);
};
activateLayer(isDark ? 'dark' : 'streets');
function markMapSetupDone() {
  setupDone = true;
  if (successfulTiles > 0 && tileTimer === null) finishTileBatch(currentLayer);
}
`;
