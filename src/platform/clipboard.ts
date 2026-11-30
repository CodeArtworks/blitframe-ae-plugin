// CEP's Chromium may refuse the asynchronous clipboard, so the panel copies through a hidden text area.
export function copyText(text: string): void {
  const area = document.createElement('textarea');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  area.value = text;
  document.body.appendChild(area);
  area.select();
  document.execCommand('copy');
  area.remove();
}
