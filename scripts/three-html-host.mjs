// In the standalone HTML page the Three.js worker is a script of the page itself.
export const createThreeWorker = () => new Worker(URL.createObjectURL(
  new Blob([document.getElementById('three-worker').textContent], { type: 'text/javascript' })));
