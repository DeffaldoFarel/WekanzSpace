// Alamat yang gagal dibuka, dititipkan window.rs atau PageClient.kt
// setelah tanda #.
const page = location.hash.slice(1)
const open = () => location.replace(page)

document.querySelector("button").addEventListener("click", open)

setInterval(async () => {
  try {
    await fetch(new URL("/version.json", page), {
      mode: "no-cors",
      cache: "no-store",
    })
    open()
  } catch {
    // Masih terputus.
  }
}, 5000)
