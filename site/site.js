import { start } from './harbour.js?v=2'

// The harbour behind the opening. Without WebGL the text and the examples stand on their own.
const trip = document.getElementById('trip')
start(trip).then((harbour) => {
  if (!harbour) return
  trip.classList.add('on')
  document.getElementById('send').addEventListener('click', harbour.send)
  if (scrollY < 80) setTimeout(harbour.send, 900)
}).catch((error) => console.warn('Harbour not shown:', error.message))

// Mark the visitor's own system, and point the links at the files in the latest release.
const ua = navigator.userAgent
const os = /Windows/i.test(ua) ? 'windows' : /Macintosh/i.test(ua) && navigator.maxTouchPoints < 2 ? 'mac' : /Linux|X11/i.test(ua) && !/Android/i.test(ua) ? 'linux' : null
if (os) document.querySelector(`[data-os="${os}"]`).classList.add('mine')
fetch('https://api.github.com/repos/jhtjernsmo/crane/releases/latest')
  .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
  .then((release) => {
    for (const a of document.querySelectorAll('a[data-asset]')) {
      const file = release.assets.find((f) => f.name.endsWith(a.dataset.asset))
      if (file) a.href = file.browser_download_url
    }
  })
  .catch(() => {}) // the links already go to the releases page
