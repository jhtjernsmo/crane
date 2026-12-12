// The example at the top: sending hides the two answers for a moment, then shows them again.
const trip = document.getElementById('trip')
document.getElementById('send').addEventListener('click', () => {
  trip.classList.add('wait')
  setTimeout(() => trip.classList.remove('wait'), 450)
})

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
