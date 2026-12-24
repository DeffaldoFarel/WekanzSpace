/** Emoji yang sering dipakai, dengan kata kunci bahasa Indonesia. */
const COMMON = `
📓 catatan buku jurnal harian
📔 buku harian diari
📒 buku kas catatan
📕 buku
📗 buku
📘 buku
📙 buku
📚 buku belajar pustaka
📖 baca buku
📝 tulis catatan memo
✏️ pensil tulis
📌 sematan penting
📍 lokasi tempat
📎 lampiran klip
🔖 penanda
🗂️ arsip berkas map
📁 folder map
📂 folder map
🗃️ arsip kotak
📅 kalender tanggal jadwal
🗓️ kalender jadwal mingguan
📊 grafik laporan data
📈 naik grafik untung
📉 turun grafik rugi
📋 daftar tugas
✅ selesai centang beres
☑️ centang tugas
❌ batal salah
⚠️ peringatan awas
❗ penting
❓ tanya
💡 ide lampu saran
🔥 api semangat
⭐ bintang favorit
🌟 bintang
✨ kilau baru
🎯 target sasaran tujuan
🚀 roket luncur proyek
🏆 juara piala menang
🎉 pesta rayakan
🎁 hadiah kado
🔔 lonceng pengingat
⏰ alarm jam waktu
⏳ waktu tunggu
🕐 jam waktu
🔒 kunci rahasia aman
🔑 kunci sandi
🔗 tautan
🔍 cari
⚙️ pengaturan setelan
🛠️ alat perbaikan
🔧 alat kunci inggris
🧰 alat perkakas
💻 laptop komputer kerja
🖥️ komputer layar
📱 ponsel hp telepon
📞 telepon
✉️ surat email
💬 obrolan pesan rapat
🤝 rapat sepakat kerja sama
👥 orang tim
👤 orang profil
👪 keluarga
👶 bayi anak
🏠 rumah beranda
🏢 kantor gedung
🏫 sekolah kampus
🏥 rumah sakit kesehatan
🏦 bank uang
🛒 belanja keranjang
🛍️ belanja
💰 uang keuangan
💵 uang
💳 kartu kredit bayar
🧾 struk nota tagihan
💼 kerja kantor bisnis
🎓 wisuda kuliah belajar
🧠 otak pikiran belajar
🧪 percobaan sains
🎨 seni desain warna
📷 kamera foto
🎬 film video
🎵 musik lagu
🎮 permainan game
⚽ bola olahraga
🏃 lari olahraga
🚴 sepeda
💪 kuat olahraga latihan
🧘 meditasi yoga
❤️ hati cinta kesehatan
💊 obat
🍽️ makan resep
🍳 masak resep
🍜 mi makan
🍚 nasi makan
☕ kopi
🍎 apel buah
🌱 tanaman tumbuh kebun
🌳 pohon
🌸 bunga
🌊 laut ombak
⛰️ gunung
🏖️ pantai liburan
☀️ matahari cerah
🌙 bulan malam
🌧️ hujan
🌈 pelangi
🌍 dunia bumi
✈️ pesawat perjalanan liburan
🚗 mobil
🏍️ motor
🚆 kereta
🧳 koper perjalanan
🗺️ peta
🕌 masjid ibadah
🕋 kabah haji umrah
🙏 doa terima kasih
🐱 kucing
🐶 anjing
😀 senyum senang
😂 tertawa
😊 senyum
😍 suka cinta
🤔 pikir
😴 tidur
😢 sedih
😡 marah
👍 bagus jempol
👋 halo lambaian
`

export type Emoji = { emoji: string; words: string }
export type EmojiGroup = { label: string; emojis: Emoji[] }

const common: Emoji[] = COMMON.trim()
  .split("\n")
  .map((line) => {
    const [emoji, ...words] = line.split(" ")
    return { emoji, words: words.join(" ") }
  })

const labels: Record<number, string> = {
  0: "Wajah dan perasaan",
  1: "Orang",
  3: "Hewan dan alam",
  4: "Makanan dan minuman",
  5: "Perjalanan dan tempat",
  6: "Kegiatan",
  7: "Benda",
  8: "Simbol",
  9: "Bendera",
}

let groups: Promise<EmojiGroup[]> | undefined

/** Semua emoji. Datanya sudah ada di aplikasi, jadi tidak diambil dari luar. */
export const loadEmojis = () =>
  (groups ??= import("@blocknote/core/emoji-data")
    .then(async ({ loadFrimousseData }) => {
      const { categories, emojis } = await loadFrimousseData("en")
      return [
        { label: "Sering dipakai", emojis: common },
        ...categories.map(({ index, label }) => ({
          label: labels[index] ?? label,
          emojis: emojis
            .filter((e) => e.category === index)
            .map((e) => ({
              emoji: e.emoji,
              words: `${e.label} ${e.tags.join(" ")}`.toLowerCase(),
            })),
        })),
      ]
    })
    .catch((error) => {
      groups = undefined
      throw error
    }))

/** Emoji yang semua kata pencariannya cocok, masing-masing sekali. */
export function searchEmojis(groups: EmojiGroup[], query: string): Emoji[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  const seen = new Set<string>()
  return groups
    .flatMap((group) => group.emojis)
    .filter(({ emoji, words }) => {
      const key = emoji.replaceAll("\ufe0f", "")
      const match =
        emoji === query.trim() ||
        terms.every((term) =>
          words.split(" ").some((word) => word.startsWith(term))
        )
      if (!match || seen.has(key)) return false
      seen.add(key)
      return true
    })
}
