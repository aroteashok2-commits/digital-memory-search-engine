/* ==========================================================================
   RETRIEVA // ARCHITECTURE & RRF ENGINE SIMULATOR
   Interactive tools for architecture.html
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  // RRF Interactive Calculator
  const denseSlider = document.getElementById('dense-rank-slider');
  const bm25Slider = document.getElementById('bm25-rank-slider');
  const kConstSlider = document.getElementById('k-const-slider');

  const denseValDisplay = document.getElementById('dense-rank-val');
  const bm25ValDisplay = document.getElementById('bm25-rank-val');
  const kConstValDisplay = document.getElementById('k-const-val');

  const rrfResultScore = document.getElementById('rrf-result-score');
  const rrfDenseTerm = document.getElementById('rrf-dense-term');
  const rrfBm25Term = document.getElementById('rrf-bm25-term');

  function calculateRRF() {
    if (!denseSlider || !bm25Slider || !kConstSlider) return;

    const rDense = parseInt(denseSlider.value, 10);
    const rBm25 = parseInt(bm25Slider.value, 10);
    const k = parseInt(kConstSlider.value, 10);

    denseValDisplay.textContent = `#${rDense}`;
    bm25ValDisplay.textContent = `#${rBm25}`;
    kConstValDisplay.textContent = k;

    const term1 = 1 / (k + rDense);
    const term2 = 1 / (k + rBm25);
    const totalScore = term1 + term2;

    rrfDenseTerm.textContent = term1.toFixed(5);
    rrfBm25Term.textContent = term2.toFixed(5);
    rrfResultScore.textContent = totalScore.toFixed(5);
  }

  if (denseSlider && bm25Slider && kConstSlider) {
    denseSlider.addEventListener('input', calculateRRF);
    bm25Slider.addEventListener('input', calculateRRF);
    kConstSlider.addEventListener('input', calculateRRF);
    calculateRRF();
  }

  // Interactive Stage Stepper
  const stageBtns = document.querySelectorAll('.stage-nav-btn');
  const stagePanels = document.querySelectorAll('.stage-detail-panel');

  stageBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      stageBtns.forEach(b => b.classList.remove('active'));
      stagePanels.forEach(p => p.classList.remove('active'));

      btn.classList.add('active');
      const targetId = btn.getAttribute('data-stage');
      const panel = document.getElementById(targetId);
      if (panel) panel.classList.add('active');
    });
  });
});

