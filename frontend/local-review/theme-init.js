try { document.documentElement.dataset.theme = localStorage.getItem('local-review-theme') === 'light' ? 'light' : 'dark'; } catch { document.documentElement.dataset.theme = 'dark'; }
