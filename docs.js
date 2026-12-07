document.querySelectorAll('[data-copy]').forEach(button => {
  button.addEventListener('click',async () => {
    const code = document.getElementById('code-'+button.dataset.copy);
    const status = document.getElementById('copy-status');
    try {
      await navigator.clipboard.writeText(code.textContent);
      button.textContent = '已複製';
      status.textContent = '範例已複製';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      button.textContent = '已選取';
      status.textContent = '無法讀取剪貼簿權限，已選取範例';
    }
  });
});
